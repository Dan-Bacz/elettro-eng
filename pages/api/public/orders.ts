import { Prisma, PrismaClient } from '@prisma/client'
import { getSalesStock } from '../../../lib/sales-stock'
import { sendOrderSubmittedNotification } from '../../../lib/email'
import { requireVerifiedClient } from '../../../lib/client-auth'
import { calculateShipping } from '../../../lib/shipping'
import { canStartSikatPayLive, canStartSikatPayTest, isSikatPayLiveMode, isSikatPayTestMode, orderAmountCentavos, startSikatPayCheckout, startSikatPayTest, validSikatPayAmount } from '../../../lib/sikatpay-test'
import type { CheckoutPayload } from '../../../lib/sikatpay-checkout'
import { SIKATPAY_TEST_PENDING } from '../../../lib/sikatpay-test-status'

const prisma = new PrismaClient()

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}?/
const PHONE_RE = /^(\+?\d{1,3}[\s-]?)?(\(?\d{2,4}\)?[\s-]?)?[\d\s-]{7,14}?/
const MAX_LINE_QTY = 999

// Normalize the friendly payment method labels used on the storefront into a
// canonical stored value.
const PAYMENT_METHOD_ALIASES: Record<string, string> = {
  GCASH: 'GCASH',
  GCASH_TEST: 'GCASH',
  G_CASH: 'GCASH',
  CASH_ON_DELIVERY: 'CASH_ON_DELIVERY',
  COD: 'CASH_ON_DELIVERY',
  CASH_ON_PICKUP: 'CASH_ON_PICKUP',
}

function isValidEmail(email: string) {
  return EMAIL_RE.test(String(email || '').trim())
}

function isValidPhone(phone: string) {
  if (!phone || !String(phone).trim()) return false
  const digits = String(phone).replace(/\D/g, '')
  return digits.length >= 8 && digits.length <= 15 && PHONE_RE.test(String(phone).trim())
}

function cleanText(value: unknown, maxLen: number): string {
  const s = String(value || '').trim().replace(/\s+/g, ' ')
  return s.slice(0, maxLen)
}

function round2(n: number) {
  return Math.round(n * 100) / 100
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const body = req.body || {}
  let client

  try {
    client = await requireVerifiedClient(req, res)
  } catch (error) {
    console.error('Public order authentication failed:', error)
    return res.status(500).json({ error: 'Could not verify your client account.' })
  }

  if (!client) return

  const clientName = client.name
  const email = client.email
  const phone = client.phone || ''
  const { items } = body

  if (!clientName || !String(clientName).trim()) {
    return res.status(400).json({ error: 'Full name is required' })
  }

  if (!email || !isValidEmail(email)) {
    return res.status(400).json({ error: 'A valid email address is required' })
  }

  if (!isValidPhone(phone)) {
    return res.status(400).json({ error: 'A valid phone number is required' })
  }

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Please select at least one product to order' })
  }

  const fulfillmentMethod = String(body.fulfillmentMethod || 'DELIVERY').trim().toUpperCase()
  if (!['DELIVERY', 'PICKUP'].includes(fulfillmentMethod)) {
    return res.status(400).json({ error: 'Choose delivery or pickup' })
  }

  // ---- delivery information ----
  const address = cleanText(body.address, 300)
  const barangay = cleanText(body.barangay, 120)
  const city = cleanText(body.city, 120)
  const province = cleanText(body.province, 120)
  const postalCode = cleanText(body.postalCode, 20).replace(/[^0-9]/g, '')
  const deliveryNotes = cleanText(body.deliveryNotes || body.notes, 500)

  if (fulfillmentMethod === 'DELIVERY' && !address) return res.status(400).json({ error: 'Complete delivery address is required' })
  if (fulfillmentMethod === 'DELIVERY' && !city) return res.status(400).json({ error: 'Municipality / City is required' })
  if (fulfillmentMethod === 'DELIVERY' && !province) return res.status(400).json({ error: 'Province is required' })

  if (postalCode && !/^\d{4}?/.test(postalCode)) {
    return res.status(400).json({ error: 'Postal code must be a 4-digit number' })
  }

  // ---- payment method ----
  const rawMethod = String(body.paymentMethod || 'CASH_ON_DELIVERY').trim().toUpperCase().replace(/[\s-]+/g, '_')
  const paymentMethod = PAYMENT_METHOD_ALIASES[rawMethod]

  if (!paymentMethod) return res.status(400).json({ error: 'Choose a supported payment method' })

  if (paymentMethod === 'CASH_ON_DELIVERY' && fulfillmentMethod !== 'DELIVERY') {
    return res.status(400).json({ error: 'Cash on delivery is only available for delivery orders' })
  }

  if (paymentMethod === 'CASH_ON_PICKUP' && fulfillmentMethod !== 'PICKUP') {
    return res.status(400).json({ error: 'Cash on pickup is only available for pickup orders' })
  }

  const testPayment = paymentMethod === 'GCASH' && (rawMethod === 'GCASH_TEST' || isSikatPayTestMode())
  const livePayment = paymentMethod === 'GCASH' && !testPayment && isSikatPayLiveMode()
  if (paymentMethod === 'GCASH' && (testPayment
    ? !canStartSikatPayTest()
    : livePayment ? !canStartSikatPayLive() : !process.env.NEXT_PUBLIC_GCASH_ACCOUNT_NAME || !process.env.NEXT_PUBLIC_GCASH_ACCOUNT_NUMBER)) {
    return res.status(503).json({ error: 'GCash payment is not configured yet. Please choose cash or try again later.' })
  }

  const paymentStatus = testPayment ? SIKATPAY_TEST_PENDING : paymentMethod === 'GCASH' ? 'UNPAID' : 'CASH_DUE'

  try {
    const cleanEmail = String(email).trim().toLowerCase()
    const cleanName = String(clientName).trim()
    const cleanPhone = String(phone).trim()

    // Shipping is confirmed by the team after review - never trusted from the
    // browser. Everything below is recomputed from database values.
    const shippingEstimate = fulfillmentMethod === 'DELIVERY'
      ? await calculateShipping({ address, barangay, city, province, postalCode })
      : { distanceKm: 0, shippingFee: 0 }
    const shipping = shippingEstimate.shippingFee

    // Deduplicate items by inventory id.
    const grouped = new Map<string, { inventoryItemId: string; quantity: number }>()
    for (const it of items) {
      const id = String(it?.inventoryItemId || '').trim()
      const qty = it?.quantity
      // Reject negative / zero / non-integer quantities instead of silently fixing them.
      const num = Number(qty)
      if (!id || !Number.isInteger(num) || num < 1 || num > MAX_LINE_QTY) {
        return res.status(400).json({ error: 'Quantity must be a whole number between 1 and 999' })
      }
      const quantity = (grouped.get(id)?.quantity || 0) + num
      if (quantity > MAX_LINE_QTY) {
        return res.status(400).json({ error: 'Quantity must be a whole number between 1 and 999 per product' })
      }
      grouped.set(id, { inventoryItemId: id, quantity })
    }

    const result = await prisma.$transaction(async (tx) => {
      const stock = await getSalesStock(tx)
      const stockById = new Map(stock.map((item) => [item.id, item]))
      let total = 0
      const orderItems: CheckoutPayload['items'] = []
      for (const { inventoryItemId, quantity } of grouped.values()) {
        const item = stockById.get(inventoryItemId)
        if (!item || item.availableQuantity <= 0 || Number(item.sellPrice) <= 0) {
          return { error: 'A selected product is no longer available in Sales Stock.' }
        }
        if (quantity > item.availableQuantity) {
          return { error: `Only ${item.availableQuantity} ${item.unit || 'pcs'} of ${item.name} are available in Sales Stock.` }
        }
        const price = Number(item.sellPrice)
        total += price * quantity
        orderItems.push({
          inventoryItemId,
          name: item.name,
          quantity,
          unit: item.unit || 'pcs',
          unitPrice: round2(price),
        })
      }

      if ((testPayment || livePayment) && !validSikatPayAmount(orderAmountCentavos({ total: round2(total), shipping }))) {
        return { error: 'SikatPay supports totals from PHP 20 to PHP 50,000.' }
      }

      const orderData: CheckoutPayload['order'] = {
          clientId: client.id,
          clientName: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          address: address || null,
          barangay: barangay || null,
          city: city || null,
          province: province || null,
          postalCode: postalCode || null,
          deliveryNotes: deliveryNotes || null,
          notes: deliveryNotes || null,
          paymentMethod,
          paymentStatus,
          fulfillmentMethod,
          shippingConfirmed: true,
          usesSalesStock: !testPayment,
          shipping,
          status: 'PENDING',
          total: round2(total),
      }
      if (livePayment) {
        const draft = await tx.sikatPayCheckout.create({
          data: {
            clientId: client.id, expiresAt: new Date(Date.now() + 60 * 60 * 1000),
            amount: orderAmountCentavos({ total: round2(total), shipping }),
            payload: { order: orderData, items: orderItems } as unknown as Prisma.InputJsonValue,
          },
          select: { id: true },
        })
        return { draft, total }
      }
      const created = await tx.order.create({
        data: { ...orderData, items: { create: orderItems } },
      })

      const reference = `ORD-${created.id.replace(/-/g, '').slice(0, 8).toUpperCase()}`

      if (!testPayment) await tx.notification.create({
        data: {
          userId: client.id,
          type: 'ORDER',
          title: 'Order Placed',
          message: `Your order ${reference} was received. Track payment and fulfillment updates in your dashboard.`,
          link: '/client/dashboard#orders',
        },
      })

      return { order: created, total, orderItems }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })

    if ('error' in result) return res.status(409).json({ error: result.error })

    if (result.draft) {
      const { draft, total } = result
      const payment = await startSikatPayCheckout({ id: draft.id, clientId: client.id, total: round2(total), shipping, sikatPayPaymentId: null })
        .catch(() => null)
      if (!payment?.checkoutUrl) {
        await prisma.sikatPayCheckout.updateMany({
          where: { id: draft.id, state: 'PENDING', paymentId: null }, data: { state: 'CANCELLED' },
        })
        return res.status(502).json({ error: 'Could not open GCash checkout. Your cart is intact. Try again.' })
      }
      return res.status(201).json({
        ok: true, id: draft.id, reference: `ORD-${draft.id.replaceAll('-', '').slice(0, 8).toUpperCase()}`,
        paymentMethod, paymentStatus: payment.paymentStatus, fulfillmentMethod, status: 'PENDING',
        total: round2(total + shipping), subtotal: round2(total), shipping,
        distanceKm: shippingEstimate.distanceKm, livePayment: true, checkoutUrl: payment.checkoutUrl,
      })
    }

    const { order, total, orderItems } = result
    const reference = `ORD-${order.id.replace(/-/g, '').slice(0, 8).toUpperCase()}`

    if (testPayment) {
      let checkoutUrl: string | null = null
      try {
        checkoutUrl = (await startSikatPayTest(order)).checkoutUrl
      } catch {
        console.error('Could not start SikatPay test checkout for a saved order.')
      }
      return res.status(201).json({
        ok: true, id: order.id, reference, paymentMethod, paymentStatus, fulfillmentMethod,
        status: order.status, total: round2(total + shipping), subtotal: round2(total), shipping,
        distanceKm: shippingEstimate.distanceKm, testPayment: true, checkoutUrl,
      })
    }

    // Notify the staff who handle Sales Stock orders.
    try {
      const staff = await prisma.user.findMany({ where: { role: { in: ['ADMIN', 'SALES'] }, status: 'ACTIVE' }, select: { id: true, role: true } })
      if (staff.length) {
        await prisma.notification.createMany({
          data: staff.map((recipient) => ({
            userId: recipient.id,
            type: 'ORDER',
            title: 'New Product Order',
            message: `${cleanName} (${cleanEmail}) placed a ${fulfillmentMethod.toLowerCase()} order for ${orderItems.length} item(s) worth ₱${round2(total).toLocaleString()} via ${paymentMethod}.`,
            link: recipient.role === 'SALES' ? '/sales/orders' : '/admin/orders',
          })),
        })
      }
    } catch (error) {
      console.error('Failed to notify staff about a new product order:', error)
    }

    // Notify the client by email (non-blocking failure)
    void sendOrderSubmittedNotification({
      name: cleanName,
      email: cleanEmail,
      reference,
      items: orderItems.map((it) => ({ name: it.name, quantity: it.quantity, unit: it.unit || 'pcs', unitPrice: it.unitPrice })),
      total: total + shipping,
    })

    return res.status(201).json({
      ok: true,
      id: order.id,
      reference,
      paymentMethod,
      paymentStatus,
      fulfillmentMethod,
      status: 'PENDING',
      total: round2(total + shipping),
      subtotal: round2(total),
      shipping,
      distanceKm: shippingEstimate.distanceKm,
      message: `Order submitted successfully. Your reference number is ${reference}.`,
    })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      return res.status(409).json({ error: 'Sales Stock changed during checkout. Review your cart and try again.' })
    }
    console.error('Public order API error', error)
    return res.status(500).json({ error: 'Failed to submit order' })
  }
}
