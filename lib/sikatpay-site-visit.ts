import type { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { canStartSikatPayLive, hasSikatPayLiveReadAccess, SIKATPAY_PAYMENT_API } from './sikatpay-test'
import { LEGACY_SITE_VISIT_FEE_PHP, SITE_VISIT_FEE_PHP } from './site-visit-fee'

const prefix = 'ELETTRO-VISIT-'
const draftPrefix = 'ELETTRO-VISIT-CHECKOUT-'
export const SITE_VISIT_FEE_CENTAVOS = SITE_VISIT_FEE_PHP * 100
export const LEGACY_SITE_VISIT_FEE_CENTAVOS = LEGACY_SITE_VISIT_FEE_PHP * 100

export function siteVisitPaymentReferences(bookingId: string, attempt: number) {
  return [draftPrefix + bookingId, prefix + bookingId + '-' + attempt]
}

type SiteVisitDraft = { title: string; description: string; requestedAt: string; preferredProjectStartDate?: string }

export async function verifyPaidSiteVisit(paymentId: string, reference: string, amount: number) {
  if (amount !== SITE_VISIT_FEE_CENTAVOS && amount !== LEGACY_SITE_VISIT_FEE_CENTAVOS) return false
  if (!hasSikatPayLiveReadAccess()) throw new Error('SikatPay live verification is unavailable.')
  const response = await fetch(SIKATPAY_PAYMENT_API + '/' + encodeURIComponent(paymentId), {
    headers: { Authorization: 'Bearer ' + process.env.SIKATPAY_API_KEY?.trim() },
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000),
  })
  if (!response.ok) throw new Error('Could not verify the SikatPay transaction.')
  const payment = await response.json()
  if (payment?.id !== paymentId || payment.order_id !== reference || payment.livemode !== true ||
      payment.amount !== amount || payment.currency !== 'PHP') return false
  if (payment.status === 'pending') throw new Error('SikatPay has not confirmed the transaction yet.')
  return hasPaidSettlement(payment)
}

function hasPaidSettlement(payment: any) {
  return payment.status === 'paid' && typeof payment.paid_at === 'string' &&
    Number.isFinite(Date.parse(payment.paid_at))
}

export async function reconcileSiteVisitCheckouts(clientId: string, checkoutId?: string) {
  const drafts = await prisma.sikatPayCheckout.findMany({
    where: { clientId, state: 'VISIT_PENDING', paymentId: { not: null }, ...(checkoutId ? { id: checkoutId } : {}) },
    orderBy: { createdAt: 'desc' },
    take: checkoutId ? 1 : 5,
    select: { id: true, paymentId: true, amount: true },
  })
  const results = await Promise.allSettled(drafts.map(async ({ id, paymentId, amount }) => {
    if (!paymentId || !await verifyPaidSiteVisit(paymentId, draftPrefix + id, amount)) return
    await prisma.$transaction(
      tx => completeSiteVisitCheckout(tx, id, paymentId, amount),
      { isolationLevel: 'Serializable' },
    )
  }))
  return results.some(result => result.status === 'rejected')
}

export function siteVisitCheckoutId(reference: string | null | undefined) {
  return /^ELETTRO-VISIT-CHECKOUT-([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i.exec(reference ?? '')?.[1] ?? null
}

export async function createSiteVisitCheckout(clientId: string, payload: SiteVisitDraft) {
  if (!canStartSikatPayLive()) throw new Error('Site visit checkout is unavailable.')
  const amount = SITE_VISIT_FEE_CENTAVOS
  const draft = await prisma.sikatPayCheckout.create({
    data: { clientId, payload, amount, state: 'VISIT_PENDING', expiresAt: new Date(Date.now() + 30 * 60_000) },
  })
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://elettro-eng-one.vercel.app'
  const reference = draftPrefix + draft.id
  const response = await fetch(SIKATPAY_PAYMENT_API, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.SIKATPAY_API_KEY?.trim(), 'Content-Type': 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    body: JSON.stringify({
      amount, order_id: reference, description: 'Elettro site visit fee',
      success_url: new URL('/client/bookings?visitPayment=' + draft.id, appUrl).href,
      cancel_url: new URL('/client/bookings?visitCheckoutCanceled=1', appUrl).href,
    }),
  })
  if (!response.ok) throw new Error('Could not open SikatPay checkout.')
  const payment = await response.json()
  if (payment?.order_id !== reference || payment.amount !== amount || payment.currency !== 'PHP' ||
      payment.status !== 'pending' || payment.livemode === false || typeof payment.id !== 'string' ||
      !/^[a-z0-9_-]{1,128}$/i.test(payment.id) || typeof payment.checkout_url !== 'string') {
    throw new Error('SikatPay returned an invalid payment.')
  }
  const checkout = new URL(payment.checkout_url)
  if (checkout.origin !== merchantOrigin || checkout.pathname !== '/pay' || checkout.searchParams.get('id') !== payment.id) {
    throw new Error('SikatPay returned an invalid checkout address.')
  }
  await prisma.sikatPayCheckout.update({ where: { id: draft.id }, data: { paymentId: payment.id } })
  return checkout.href
}

export async function completeSiteVisitCheckout(tx: Prisma.TransactionClient, id: string, paymentId: string, amount: number) {
  const draft = await tx.sikatPayCheckout.findUnique({ where: { id } })
  if (!draft || draft.state !== 'VISIT_PENDING' || draft.amount !== amount) return
  if (draft.paymentId !== paymentId) throw new Error('Payment has not been linked to this site visit checkout.')
  const payload = draft.payload as unknown as SiteVisitDraft
  const updated = await tx.sikatPayCheckout.updateMany({
    where: { id, state: 'VISIT_PENDING', paymentId },
    data: { state: 'VISIT_COMPLETED', payload: {} },
  })
  if (!updated.count) throw new Error('Site visit checkout changed during confirmation.')
  await tx.booking.create({
    data: {
      id, clientId: draft.clientId, title: payload.title, description: payload.description, status: 'PENDING',
      preferredProjectStartDate: payload.preferredProjectStartDate ? new Date(payload.preferredProjectStartDate + 'T00:00:00Z') : null,
      siteVisit: { create: { requestedAt: new Date(payload.requestedAt), feeSikatPayRequired: true,
        feeSikatPayPaymentId: paymentId, feeVerifiedAt: new Date() } },
    },
  })
  await tx.notification.create({ data: {
    userId: draft.clientId, type: 'BOOKING', title: 'Site visit booked and paid',
    message: `SikatPay confirmed your ₱${amount / 100} fee. Elettro will review your site visit request.`,
    link: '/client/bookings#booking-' + id,
  } })
}

export function siteVisitPaymentTarget(reference: string | null | undefined) {
  const match = /^ELETTRO-VISIT-([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})-(\d{1,9})$/i.exec(reference ?? '')
  return match ? { bookingId: match[1], attempt: Number(match[2]) } : null
}

export async function confirmSiteVisitPayment(tx: Prisma.TransactionClient, target: { bookingId: string; attempt: number }, paymentId: string, amount: number) {
  if (amount !== LEGACY_SITE_VISIT_FEE_CENTAVOS) return
  const visit = await tx.siteVisit.findUnique({
    where: { bookingId: target.bookingId },
    include: { booking: { select: { status: true, clientId: true, title: true } } },
  })
  if (!visit?.feeSikatPayRequired) return

  const needsReview = visit.feeCheckoutAttempt !== target.attempt ||
    Boolean(visit.feeSikatPayPaymentId && visit.feeSikatPayPaymentId !== paymentId)
  if (!needsReview) {
    const { count } = await tx.siteVisit.updateMany({
      where: { bookingId: target.bookingId, feeCheckoutAttempt: target.attempt, feeVerifiedAt: null,
        OR: [{ feeSikatPayPaymentId: null }, { feeSikatPayPaymentId: paymentId }] },
      data: { feeVerifiedAt: new Date(), feeSikatPayPaymentId: paymentId },
    })
    if (!count) return
  }
  if (needsReview || visit.booking.status !== 'PENDING') {
    const admins = await tx.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true } })
    if (admins.length) await tx.notification.createMany({ data: admins.map(({ id }) => ({
      userId: id, type: 'BOOKING', title: 'Site visit payment needs review',
      message: `SikatPay received payment ${paymentId} for "${visit.booking.title}". Check the booking and payment before taking further action.`,
      link: '/admin/bookings/' + target.bookingId,
    })) })
    return
  }
  await tx.notification.create({ data: {
    userId: visit.booking.clientId, type: 'BOOKING', title: 'Site visit fee paid',
    message: `SikatPay confirmed your ₱${amount / 100} site visit fee.`,
    link: '/client/bookings#booking-' + target.bookingId,
  } })
}

const merchantOrigin = new URL(SIKATPAY_PAYMENT_API).origin

function checkoutLink(paymentId: string) {
  const url = new URL('/pay', merchantOrigin)
  url.searchParams.set('id', paymentId)
  return url.href
}

export async function startSiteVisitPayment(bookingId: string, clientId: string) {
  if (!canStartSikatPayLive()) return { error: 'SikatPay checkout for site visits is unavailable.', status: 503 }
  const visit = await prisma.siteVisit.findFirst({
    where: { bookingId, feeSikatPayRequired: true, booking: { clientId } },
    select: { requestedAt: true, feeVerifiedAt: true, feeSikatPayPaymentId: true, feeCheckoutAttempt: true,
      booking: { select: { status: true } } },
  })
  if (!visit) return { error: 'Site visit not found.', status: 404 }
  if (visit.feeVerifiedAt) return { checkoutUrl: null }
  if (visit.booking.status !== 'PENDING') {
    return { error: 'This visit is no longer open for payment. Contact Elettro for a new schedule.', status: 409 }
  }
  let attempt = visit.feeCheckoutAttempt
  const paymentId = visit.feeSikatPayPaymentId
  const headers = { Authorization: 'Bearer ' + process.env.SIKATPAY_API_KEY?.trim(), 'Content-Type': 'application/json' }
  const reference = () => prefix + bookingId + '-' + attempt
  const matches = (payment: any) => payment?.order_id === reference() && payment.amount === LEGACY_SITE_VISIT_FEE_CENTAVOS && payment.currency === 'PHP'

  if (paymentId) {
    const lookup = await fetch(SIKATPAY_PAYMENT_API + '/' + encodeURIComponent(paymentId), {
      headers, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000),
    })
    const payment = lookup.ok ? await lookup.json() : null
    if (!matches(payment) || payment.id !== paymentId || payment.livemode !== true) {
      throw new Error('Could not verify the existing SikatPay payment.')
    }
    if (payment.status === 'paid') {
      if (!hasPaidSettlement(payment)) throw new Error('SikatPay has not confirmed settlement.')
      await prisma.$transaction(tx => confirmSiteVisitPayment(tx, { bookingId, attempt }, paymentId, payment.amount), { isolationLevel: 'Serializable' })
      return { checkoutUrl: null }
    }
    if (payment.status === 'pending' && visit.requestedAt.getTime() > Date.now()) return { checkoutUrl: checkoutLink(paymentId) }
    if (payment.status !== 'expired') return { error: 'This payment needs review. Contact Elettro for help.', status: 409 }
    const advanced = await prisma.siteVisit.updateMany({
      where: { bookingId, feeCheckoutAttempt: attempt, feeSikatPayPaymentId: paymentId, feeVerifiedAt: null, booking: { clientId, status: 'PENDING' } },
      data: { feeCheckoutAttempt: { increment: 1 }, feeSikatPayPaymentId: null },
    })
    if (!advanced.count) return { error: 'The payment changed. Refresh My Bookings and try again.', status: 409 }
    attempt += 1
  }

  if (visit.requestedAt.getTime() <= Date.now()) {
    return { error: 'The requested visit time has passed. Contact Elettro for a new schedule.', status: 409 }
  }

  const returnUrl = new URL('/client/bookings#booking-' + bookingId, process.env.NEXT_PUBLIC_APP_URL || 'https://elettro-eng-one.vercel.app')
  const cancelUrl = new URL('/client/bookings', process.env.NEXT_PUBLIC_APP_URL || 'https://elettro-eng-one.vercel.app')
  const response = await fetch(SIKATPAY_PAYMENT_API, {
    method: 'POST', headers, redirect: 'error', signal: AbortSignal.timeout(8000),
    body: JSON.stringify({
      amount: LEGACY_SITE_VISIT_FEE_CENTAVOS,
      order_id: reference(),
      description: 'Elettro site visit fee',
      success_url: returnUrl.href,
      cancel_url: cancelUrl.href,
    }),
  })
  if (!response.ok) {
    const current = await prisma.siteVisit.findUnique({ where: { bookingId }, select: { feeVerifiedAt: true, feeSikatPayPaymentId: true, feeCheckoutAttempt: true } })
    if (current?.feeVerifiedAt) return { checkoutUrl: null }
    if (response.status === 409 && current?.feeCheckoutAttempt === attempt && current.feeSikatPayPaymentId) {
      return { checkoutUrl: checkoutLink(current.feeSikatPayPaymentId) }
    }
    throw new Error('Could not open SikatPay checkout.')
  }
  const payment = await response.json()
  if (!matches(payment) || typeof payment.id !== 'string' || !/^[a-z0-9_-]{1,128}$/i.test(payment.id) ||
      (payment.livemode !== undefined && payment.livemode !== true) || payment.status !== 'pending' || typeof payment.checkout_url !== 'string') {
    throw new Error('SikatPay returned an invalid payment.')
  }
  const checkout = new URL(payment.checkout_url)
  if (checkout.origin !== merchantOrigin || checkout.pathname !== '/pay' || checkout.searchParams.get('id') !== payment.id) {
    throw new Error('SikatPay returned an invalid checkout address.')
  }
  const linked = await prisma.siteVisit.updateMany({
    where: { bookingId, feeCheckoutAttempt: attempt, feeSikatPayPaymentId: null, feeVerifiedAt: null, booking: { clientId, status: 'PENDING' } },
    data: { feeSikatPayPaymentId: payment.id },
  })
  if (!linked.count) {
    const current = await prisma.siteVisit.findUnique({
      where: { bookingId }, select: { feeVerifiedAt: true, feeSikatPayPaymentId: true, booking: { select: { status: true } } },
    })
    if (current?.feeVerifiedAt) return { checkoutUrl: null }
    if (!current || current.feeSikatPayPaymentId !== payment.id || current.booking.status !== 'PENDING') {
      return { error: 'This visit is no longer open for payment.', status: 409 }
    }
  }
  return { checkoutUrl: checkout.href }
}
