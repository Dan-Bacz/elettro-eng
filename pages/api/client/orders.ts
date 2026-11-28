import type { NextApiRequest, NextApiResponse } from 'next'
import { requireVerifiedClient } from '../../../lib/client-auth'
import { prisma } from '../../../lib/prisma'
import { cancelSikatPayLive, canStartSikatPayLive, isSikatPayLiveMode, orderAmountCentavos, startSikatPayLive, startSikatPayTest, validSikatPayAmount } from '../../../lib/sikatpay-test'
import { isSikatPayTestOrder, SIKATPAY_CANCELLED, SIKATPAY_CANCELLED_PAID, SIKATPAY_CANCEL_REQUESTED, SIKATPAY_LIVE_ORDER_STATUSES, SIKATPAY_LIVE_PENDING, SIKATPAY_TEST_PAID } from '../../../lib/sikatpay-test-status'
import type { CheckoutPayload } from '../../../lib/sikatpay-checkout'

function orderReference(id: string) {
  return `ORD-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PATCH') return res.status(405).json({ error: 'Method not allowed' })

  try {
    const client = await requireVerifiedClient(req, res)
    if (!client) return

    const orderId = String(req.body?.orderId ?? '').trim()
    const action = String(req.body?.action ?? '')

    if (!orderId) return res.status(400).json({ error: 'Order id is required' })

    if (action === 'cancel-live-payment') {
      const draft = await prisma.sikatPayCheckout.findFirst({ where: { id: orderId, clientId: client.id } })
      if (draft) {
        const cancelled = draft.state === 'PENDING' ? await prisma.sikatPayCheckout.updateMany({
          where: { id: draft.id, clientId: client.id, state: 'PENDING' }, data: { state: 'CANCELLED' },
        }) : null
        const state = cancelled?.count ? 'CANCELLED' : await prisma.sikatPayCheckout.findUnique({
          where: { id: draft.id }, select: { state: true },
        }).then(current => current?.state)
        if (state === 'COMPLETED') return res.json({ cancellation: 'paid', cartItems: [] })
        if (state !== 'CANCELLED' && state !== 'REVIEW') return res.status(409).json({ error: 'The checkout changed. Try again.' })
        const payload = draft.payload as unknown as CheckoutPayload
        return res.json({
          cancellation: state === 'REVIEW' ? 'refund-review' : 'cancelled',
          cartItems: payload.items.map(({ inventoryItemId, ...item }) => ({ id: inventoryItemId, ...item })),
        })
      }
    }

    const order = await prisma.order.findFirst({
      where: { id: orderId, clientId: client.id },
      select: {
        id: true,
        clientId: true,
        status: true,
        paymentMethod: true,
        paymentStatus: true,
        shippingConfirmed: true,
        total: true,
        shipping: true,
        sikatPayPaymentId: true,
        usesSalesStock: true,
        items: { select: { inventoryItemId: true, name: true, unit: true, unitPrice: true, quantity: true } },
      },
    })

    if (!order) return res.status(404).json({ error: 'Order not found' })

    if (action === 'cancel-live-payment') {
      if (order.paymentMethod !== 'GCASH' || !order.usesSalesStock) {
        return res.status(409).json({ error: 'This order does not have a cancellable GCash checkout.' })
      }
      const reply = (cancellation: string) => res.json({
        cancellation,
        cartItems: cancellation === 'paid' ? [] : order.items.flatMap(item => item.inventoryItemId ? [{
          id: item.inventoryItemId, name: item.name, unit: item.unit, unitPrice: item.unitPrice, quantity: item.quantity,
        }] : []),
      })
      if (order.paymentStatus === SIKATPAY_CANCELLED) return reply('cancelled')
      if (order.paymentStatus === SIKATPAY_CANCELLED_PAID) return reply('refund-review')
      if (order.paymentStatus === 'PAID') return reply('paid')
      if (order.paymentStatus === 'UNPAID' && !order.sikatPayPaymentId && isSikatPayLiveMode()) {
        const cancelled = await prisma.order.updateMany({
          where: { id: order.id, clientId: client.id, status: { in: [...SIKATPAY_LIVE_ORDER_STATUSES] }, paymentStatus: 'UNPAID', sikatPayPaymentId: null },
          data: { status: 'CANCELLED', paymentStatus: SIKATPAY_CANCELLED },
        })
        if (cancelled.count) return reply('cancelled')
        return res.status(409).json({ error: 'The order changed. Refresh and try again.' })
      }
      if (![SIKATPAY_LIVE_PENDING, SIKATPAY_CANCEL_REQUESTED].includes(order.paymentStatus)) {
        return res.status(409).json({ error: 'This order does not have a cancellable GCash checkout.' })
      }
      try {
        return reply(await cancelSikatPayLive(order))
      } catch {
        return res.status(502).json({ error: 'SikatPay payment status could not be verified. Check cancellation again from My Orders.' })
      }
    }

    if (isSikatPayTestOrder(order.paymentStatus)) {
      if (action !== 'start-test-payment') return res.status(409).json({ error: 'Use SikatPay test checkout for this order.' })
      if (order.paymentStatus === SIKATPAY_TEST_PAID) return res.status(200).json({ paymentStatus: SIKATPAY_TEST_PAID })
      if (order.status !== 'PENDING') return res.status(409).json({ error: 'This test order is closed.' })
      try {
        return res.status(200).json(await startSikatPayTest(order))
      } catch {
        return res.status(502).json({ error: 'Could not open the GCash test checkout. Please try again.' })
      }
    }

    if (action === 'start-live-payment') {
      if (order.paymentMethod !== 'GCASH' || !SIKATPAY_LIVE_ORDER_STATUSES.some(status => status === order.status) || !order.shippingConfirmed ||
          !['UNPAID', SIKATPAY_LIVE_PENDING].includes(order.paymentStatus)) {
        return res.status(409).json({ error: 'Live checkout is available for unpaid GCash orders with a confirmed total.' })
      }
      if (!canStartSikatPayLive()) return res.status(503).json({ error: 'Live GCash checkout is unavailable.' })
      if (!validSikatPayAmount(orderAmountCentavos(order))) {
        return res.status(400).json({ error: 'SikatPay supports totals from PHP 20 to PHP 50,000.' })
      }
      try {
        return res.status(200).json(await startSikatPayLive(order))
      } catch {
        return res.status(502).json({ error: 'Could not open live GCash checkout. Please try again.' })
      }
    }

    if (action === 'submit-payment') {
      if (isSikatPayLiveMode() && order.paymentStatus !== 'SUBMITTED') {
        return res.status(409).json({ error: 'Use SikatPay checkout for this order.' })
      }
      if (!process.env.NEXT_PUBLIC_GCASH_ACCOUNT_NAME || !process.env.NEXT_PUBLIC_GCASH_ACCOUNT_NUMBER) {
        return res.status(503).json({ error: 'GCash payment is not configured yet. Please contact ELETTRO.' })
      }

      const paymentReference = String(req.body?.paymentReference ?? '').trim()

      if (
        order.paymentMethod !== 'GCASH' ||
        order.status !== 'APPROVED' ||
        !order.shippingConfirmed ||
        !['UNPAID', 'SUBMITTED'].includes(order.paymentStatus)
      ) {
        return res.status(409).json({ error: 'GCash payment becomes available after the order and delivery fee are confirmed.' })
      }

      if (paymentReference.length < 6 || paymentReference.length > 80) {
        return res.status(400).json({ error: 'Enter a valid GCash transfer reference (6–80 characters).' })
      }

      const updated = await prisma.order.updateMany({
        where: {
          id: order.id,
          clientId: client.id,
          status: 'APPROVED',
          shippingConfirmed: true,
          paymentStatus: order.paymentStatus,
        },
        data: { paymentReference, paymentStatus: 'SUBMITTED' },
      })

      if (updated.count !== 1) return res.status(409).json({ error: 'The order changed. Refresh and try again.' })

      try {
        const admins = await prisma.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true } })
        if (admins.length) {
          await prisma.notification.createMany({
            data: admins.map((admin) => ({
              userId: admin.id,
              type: 'ORDER',
              title: 'GCash Payment Submitted',
              message: `${client.name} submitted a GCash payment reference for ${orderReference(order.id)}. Verify the transfer before marking it paid.`,
              link: '/admin/orders',
            })),
          })
        }
      } catch (error) {
        console.error('Could not notify admins about GCash payment:', error)
      }

      try {
        await prisma.notification.create({
          data: {
            userId: client.id,
            type: 'ORDER',
            title: 'Payment Reference Submitted',
            message: `Your GCash reference for ${orderReference(order.id)} was submitted for verification. The order remains unpaid until our team confirms receipt.`,
            link: '/client/dashboard#orders',
          },
        })
      } catch (error) {
        console.error('Could not notify client about submitted payment:', error)
      }

      return res.status(200).json({ ok: true, paymentStatus: 'SUBMITTED' })
    }

    if (action === 'confirm-received') {
      if (!['DELIVERED', 'READY_FOR_PICKUP'].includes(order.status)) {
        return res.status(409).json({ error: 'This order is not ready to be confirmed as received.' })
      }

      const updated = await prisma.order.updateMany({
        where: { id: order.id, clientId: client.id, status: order.status },
        data: { status: 'COMPLETED' },
      })

      if (updated.count !== 1) return res.status(409).json({ error: 'The order changed. Refresh and try again.' })

      try {
        await prisma.notification.create({
          data: {
            userId: client.id,
            type: 'ORDER',
            title: order.status === 'READY_FOR_PICKUP' ? 'Pickup Confirmed' : 'Delivery Confirmed',
            message: `You confirmed receipt of ${orderReference(order.id)}.`,
            link: '/client/dashboard#orders',
          },
        })
      } catch (error) {
        console.error('Could not notify client about order receipt:', error)
      }

      return res.status(200).json({ ok: true, status: 'COMPLETED' })
    }

    return res.status(400).json({ error: 'Unsupported order action' })
  } catch (error) {
    console.error('Client order update failed:', error)
    return res.status(500).json({ error: 'Could not update your order. Please try again later.' })
  }
}
