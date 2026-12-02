import { prisma } from './prisma'
import type { Prisma } from '@prisma/client'
import { SIKATPAY_CANCEL_REQUESTED, SIKATPAY_CANCELLED, SIKATPAY_CANCELLED_PAID, SIKATPAY_LIVE_ORDER_STATUSES, SIKATPAY_LIVE_PENDING, SIKATPAY_TEST_PAID, SIKATPAY_TEST_PENDING } from './sikatpay-test-status'

export const SIKATPAY_PAYMENT_API = 'https://payment.sikatpinoy.net/api/v1/payments'
const apiUrl = SIKATPAY_PAYMENT_API
const merchantOrderPrefix = 'ELETTRO-TEST-'
const liveOrderPrefix = 'ELETTRO-LIVE-'
const checkoutPrefix = 'ELETTRO-CHECKOUT-'
const minAmount = 2_000
const maxAmount = 5_000_000
const liveOrderGuard = { status: { in: [...SIKATPAY_LIVE_ORDER_STATUSES] }, paymentMethod: 'GCASH', shippingConfirmed: true }

export function isSikatPayTestMode() {
  return process.env.SIKATPAY_MODE?.trim().toLowerCase() === 'test'
}

export function canStartSikatPayTest() {
  return isSikatPayTestMode() &&
    /^mk_test_[a-z0-9]+$/i.test(process.env.SIKATPAY_API_KEY?.trim() ?? '') &&
    process.env.SIKATPAY_API_URL?.trim() === apiUrl &&
    Boolean(process.env.SIKATPAY_WEBHOOK_SECRET?.trim())
}

export function isSikatPayLiveMode() {
  return process.env.SIKATPAY_MODE?.trim().toLowerCase() === 'live'
}

export function canStartSikatPayLive() {
  const key = process.env.SIKATPAY_API_KEY?.trim() ?? ''
  return isSikatPayLiveMode() && /^mk_[a-f0-9]{48}$/i.test(key) &&
    process.env.SIKATPAY_API_URL?.trim() === apiUrl && Boolean(process.env.SIKATPAY_WEBHOOK_SECRET?.trim())
}

export function orderAmountCentavos(order: { total: number; shipping: number }) {
  return Math.round((order.total + order.shipping) * 100)
}

export function hasSikatPayLiveReadAccess() {
  return /^mk_[a-f0-9]{48}$/i.test(process.env.SIKATPAY_API_KEY?.trim() ?? '') &&
    process.env.SIKATPAY_API_URL?.trim() === apiUrl
}

export async function readSikatPayLiveCredit(record: {
  id: string
  amount: number
  paymentId: string
  checkoutOnly?: boolean
  siteVisitReferences?: readonly string[]
}) {
  const key = process.env.SIKATPAY_API_KEY?.trim()
  if (!hasSikatPayLiveReadAccess() || !key) throw new Error('SikatPay live reads are not configured.')

  const response = await fetch(`${apiUrl}/${encodeURIComponent(record.paymentId)}`, {
    headers: { Authorization: `Bearer ${key}` },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  })
  if (!response.ok) throw new Error('Could not read the SikatPay payment.')

  const payment = await response.json()
  if (payment?.status !== 'paid' || payment.livemode !== true) return null
  const reference = typeof payment.order_id === 'string' ? payment.order_id : null
  const checkoutId = sikatPayOrderId(reference, true, true)
  const orderId = record.checkoutOnly ? checkoutId : checkoutId ?? sikatPayOrderId(reference, true)
  if (
    payment.id !== record.paymentId ||
    (record.siteVisitReferences ? !reference || !record.siteVisitReferences.includes(reference) : orderId !== record.id) ||
    payment.currency !== 'PHP' ||
    payment.amount !== record.amount ||
    !Number.isSafeInteger(payment.net_amount) ||
    payment.net_amount <= 0 ||
    payment.net_amount > payment.amount ||
    typeof payment.paid_at !== 'string' ||
    !Number.isFinite(Date.parse(payment.paid_at))
  ) throw new Error('SikatPay payment details could not be verified.')

  return {
    id: record.id,
    paidAt: new Date(payment.paid_at),
    netAmount: Number(payment.net_amount),
    awaitingOrder: record.checkoutOnly === true,
    siteVisit: record.siteVisitReferences !== undefined,
  }
}

export function validSikatPayAmount(amount: number) {
  return Number.isSafeInteger(amount) && amount >= minAmount && amount <= maxAmount
}

export function sikatPayOrderId(reference: string | null | undefined, live = false, checkout = false) {
  const prefix = checkout ? checkoutPrefix : live ? liveOrderPrefix : merchantOrderPrefix
  if (!reference?.startsWith(prefix)) return null
  const id = reference.slice(prefix.length)
  return /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id) ? id : null
}

type PaymentOrder = {
  id: string
  clientId: string
  total: number
  shipping: number
  sikatPayPaymentId: string | null
}

export function startSikatPayTest(order: PaymentOrder) {
  return startPayment(order, false)
}

export function startSikatPayCheckout(order: PaymentOrder) {
  return startPayment(order, true, true)
}

export async function startSikatPayLive(order: PaymentOrder & { paymentStatus: string }) {
  if (!canStartSikatPayLive() || !['UNPAID', SIKATPAY_LIVE_PENDING].includes(order.paymentStatus)) {
    throw new Error('Live GCash checkout is unavailable.')
  }
  if (!validSikatPayAmount(orderAmountCentavos(order))) throw new Error('SikatPay supports totals from PHP 20 to PHP 50,000.')
  // Claim the order before creating a payable link so cancellation and manual payment cannot race it.
  const claim = await prisma.order.updateMany({
    where: {
      id: order.id, clientId: order.clientId, ...liveOrderGuard,
      paymentStatus: order.paymentStatus, total: order.total, shipping: order.shipping,
    },
    data: { paymentStatus: SIKATPAY_LIVE_PENDING },
  })
  if (claim.count !== 1) throw new Error('The order changed. Refresh and try again.')
  return startPayment(order, true)
}

async function startPayment(order: PaymentOrder, live: boolean, draft = false) {
  const key = process.env.SIKATPAY_API_KEY?.trim()
  if (!key || !(live ? canStartSikatPayLive() : canStartSikatPayTest())) throw new Error('SikatPay checkout is unavailable.')
  const pendingStatus = live ? SIKATPAY_LIVE_PENDING : SIKATPAY_TEST_PENDING
  const paidStatus = live ? 'PAID' : SIKATPAY_TEST_PAID

  const amount = orderAmountCentavos(order)
  if (!validSikatPayAmount(amount)) throw new Error('SikatPay supports totals from PHP 20 to PHP 50,000.')

  const reference = (draft ? checkoutPrefix : live ? liveOrderPrefix : merchantOrderPrefix) + order.id
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://elettro-eng-one.vercel.app'
  const successUrl = new URL('/client/dashboard#orders', appUrl)
  successUrl.searchParams.set('sikatpay', order.id)
  const cancelUrl = new URL(live ? '/client/products' : '/client/dashboard#orders', appUrl)
  if (live) cancelUrl.searchParams.set('sikatpayCancelled', order.id)
  const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
  const response = await fetch(apiUrl, {
    method: 'POST',
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(8_000),
    body: JSON.stringify({
      amount,
      order_id: reference,
      description: `Elettro ${live ? '' : 'test '}order ${order.id.slice(0, 8).toUpperCase()}`,
      success_url: successUrl.href,
      cancel_url: cancelUrl.href,
    }),
  })

  if (!draft && response.status === 409 && order.sikatPayPaymentId) {
    // Reconcile an existing payment with the gateway if its webhook was delayed.
    const id = order.sikatPayPaymentId
    const lookup = await fetch(`${apiUrl}/${encodeURIComponent(id)}`, { headers, redirect: 'error', signal: AbortSignal.timeout(5_000) })
    const payment = lookup.ok ? await lookup.json() : null
    if (
      payment?.id === id && payment.livemode === live && payment.status === 'paid' &&
      payment.order_id === reference && payment.amount === amount && payment.currency === 'PHP'
    ) {
      const matched = await prisma.order.updateMany({
        where: { id: order.id, clientId: order.clientId, paymentStatus: pendingStatus, sikatPayPaymentId: id, total: order.total, shipping: order.shipping, ...(live ? liveOrderGuard : {}) },
        data: { paymentStatus: paidStatus, ...(live ? { paymentReference: id } : {}) },
      })
      if (matched.count) return { checkoutUrl: null, paymentStatus: paidStatus }
      const current = await prisma.order.findFirst({ where: { id: order.id, clientId: order.clientId }, select: { paymentStatus: true } })
      if (current?.paymentStatus === paidStatus) return { checkoutUrl: null, paymentStatus: paidStatus }
    }
  }

  if (!response.ok) {
    const error = await response.json().catch(() => null)
    const code: unknown = error?.error?.code
    console.error('SikatPay checkout rejected', { live, status: response.status, code: typeof code === 'string' && /^[a-z_]{1,50}$/.test(code) ? code : undefined })
    throw new Error('Could not open SikatPay checkout. Try again from your orders.')
  }
  const payment = await response.json()
  if (
    typeof payment.id !== 'string' || !/^[a-z0-9_-]{1,128}$/i.test(payment.id) ||
    (payment.livemode !== undefined && payment.livemode !== live) || payment.status !== 'pending' || payment.amount !== amount ||
    payment.currency !== 'PHP' || payment.order_id !== reference || typeof payment.checkout_url !== 'string'
  ) throw new Error('SikatPay returned an invalid payment.')

  const checkout = new URL(payment.checkout_url)
  if (checkout.origin !== new URL(apiUrl).origin || checkout.pathname !== '/pay' || checkout.searchParams.get('id') !== payment.id) {
    throw new Error('SikatPay returned an invalid checkout address.')
  }

  if (draft) {
    const expiresAt = typeof payment.expires_at === 'string' ? new Date(payment.expires_at) : null
    const linked = await prisma.sikatPayCheckout.updateMany({
      where: { id: order.id, clientId: order.clientId, state: 'PENDING', amount },
      data: { paymentId: payment.id, ...(expiresAt && Number.isFinite(expiresAt.getTime()) ? { expiresAt } : {}) },
    })
    if (linked.count !== 1) throw new Error('This checkout is no longer active.')
    return { checkoutUrl: checkout.href, paymentStatus: pendingStatus }
  }

  const updated = await prisma.order.updateMany({
    where: { id: order.id, clientId: order.clientId, paymentStatus: pendingStatus, total: order.total, shipping: order.shipping, ...(live ? liveOrderGuard : {}) },
    data: { sikatPayPaymentId: payment.id },
  })
  if (!updated.count) {
    const current = await prisma.order.findFirst({ where: { id: order.id, clientId: order.clientId }, select: { paymentStatus: true } })
    if (current?.paymentStatus === paidStatus) return { checkoutUrl: null, paymentStatus: paidStatus }
    throw new Error('The order changed. Refresh and try again.')
  }
  return { checkoutUrl: checkout.href, paymentStatus: pendingStatus }
}

export async function recordCancelledSikatPayPayment(tx: Prisma.TransactionClient, orderId: string, paymentId: string) {
  const updated = await tx.order.updateMany({
    where: { id: orderId, status: 'CANCELLED', paymentStatus: { in: [SIKATPAY_CANCEL_REQUESTED, SIKATPAY_CANCELLED] }, sikatPayPaymentId: paymentId },
    data: { paymentStatus: SIKATPAY_CANCELLED_PAID, paymentReference: paymentId },
  })
  if (!updated.count) return
  const staff = await tx.user.findMany({ where: { role: { in: ['ADMIN', 'SALES'] }, status: 'ACTIVE' }, select: { id: true, role: true } })
  if (staff.length) await tx.notification.createMany({
    data: staff.map(user => ({
      userId: user.id, type: 'ORDER', title: 'Cancelled GCash payment needs review',
      message: `SikatPay received payment for cancelled order ORD-${orderId.replaceAll('-', '').slice(0, 8).toUpperCase()}. Review it for a refund.`,
      link: user.role === 'SALES' ? '/sales/orders' : '/admin/sales/orders',
    })),
  })
}

export async function cancelSikatPayLive(order: PaymentOrder) {
  const id = order.sikatPayPaymentId
  const key = process.env.SIKATPAY_API_KEY?.trim()
  const where = {
    id: order.id, clientId: order.clientId, ...liveOrderGuard, usesSalesStock: true,
    status: { in: [...SIKATPAY_LIVE_ORDER_STATUSES, 'CANCELLED' as const] },
    paymentStatus: { in: [SIKATPAY_LIVE_PENDING, SIKATPAY_CANCEL_REQUESTED] },
    sikatPayPaymentId: id, total: order.total, shipping: order.shipping,
  }
  const claimed = await prisma.order.updateMany({ where, data: { status: 'CANCELLED', paymentStatus: SIKATPAY_CANCEL_REQUESTED } })
  if (!claimed.count) {
    const current = await prisma.order.findFirst({ where: { id: order.id, clientId: order.clientId }, select: { paymentStatus: true } })
    if (current?.paymentStatus === 'PAID') return 'paid'
    if (current?.paymentStatus === SIKATPAY_CANCELLED) return 'cancelled'
    if (current?.paymentStatus === SIKATPAY_CANCELLED_PAID) return 'refund-review'
    throw new Error('The order changed. Refresh and try again.')
  }
  if (!id || !key || !canStartSikatPayLive()) return 'cancelled'
  const payment = await fetch(`${apiUrl}/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${key}` }, redirect: 'error', signal: AbortSignal.timeout(5_000),
  }).then(response => response.ok ? response.json() : null).catch(() => null)
  if (payment?.id !== id || payment.livemode !== true || payment.order_id !== liveOrderPrefix + order.id ||
      payment.amount !== orderAmountCentavos(order) || payment.currency !== 'PHP') {
    return 'cancelled'
  }
  if (payment.status === 'paid') {
    await prisma.$transaction(tx => recordCancelledSikatPayPayment(tx, order.id, id))
    return 'refund-review'
  }
  if (payment.status !== 'expired') return 'cancelled'

  const updated = await prisma.order.updateMany({
    where: { ...where, paymentStatus: SIKATPAY_CANCEL_REQUESTED },
    data: { paymentStatus: SIKATPAY_CANCELLED },
  })
  if (updated.count) return 'cancelled'
  const current = await prisma.order.findFirst({ where: { id: order.id, clientId: order.clientId }, select: { paymentStatus: true } })
  if (current?.paymentStatus === 'PAID') return 'paid'
  if (current?.paymentStatus === SIKATPAY_CANCELLED) return 'cancelled'
  if (current?.paymentStatus === SIKATPAY_CANCELLED_PAID) return 'refund-review'
  throw new Error('The order changed. Refresh and try again.')
}
