import { createHmac, timingSafeEqual } from 'node:crypto'
import { prisma } from '../../../lib/prisma'
import { completeSikatPayCheckout } from '../../../lib/sikatpay-checkout'
import { confirmSiteVisitPayment, siteVisitPaymentTarget } from '../../../lib/sikatpay-site-visit'
import { orderAmountCentavos, recordCancelledSikatPayPayment, sikatPayOrderId } from '../../../lib/sikatpay-test'
import { SIKATPAY_CANCEL_REQUESTED, SIKATPAY_CANCELLED, SIKATPAY_LIVE_ORDER_STATUSES, SIKATPAY_LIVE_PENDING, SIKATPAY_TEST_PAID, SIKATPAY_TEST_PENDING } from '../../../lib/sikatpay-test-status'

export const runtime = 'nodejs'

const MAX_BODY_BYTES = 64 * 1024
const SIGNATURE_WINDOW_SECONDS = 300

function validSignature(header: string | null, body: Buffer, secret: string) {
  const signature = /^t=(\d{1,12}),\s*v1=([a-f0-9]{64})$/i.exec(header?.trim() ?? '')
  if (!signature) return false

  const [, timestamp, digest] = signature
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > SIGNATURE_WINDOW_SECONDS) return false

  const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(body).digest()
  return timingSafeEqual(expected, Buffer.from(digest, 'hex'))
}

function eventId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9_-]{1,128}$/i.test(value)
}

export async function POST(request: Request) {
  const secret = process.env.SIKATPAY_WEBHOOK_SECRET?.trim()
  if (!secret) return Response.json({ error: 'Webhook is unavailable.' }, { status: 503 })

  if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) {
    return Response.json({ error: 'Webhook body is too large.' }, { status: 413 })
  }

  let body: Buffer
  try {
    body = Buffer.from(await request.arrayBuffer())
  } catch {
    return Response.json({ error: 'Could not read webhook body.' }, { status: 400 })
  }
  if (body.length > MAX_BODY_BYTES) {
    return Response.json({ error: 'Webhook body is too large.' }, { status: 413 })
  }
  if (!validSignature(request.headers.get('x-signature'), body, secret)) {
    return Response.json({ error: 'Invalid webhook signature.' }, { status: 401 })
  }

  let event
  try {
    event = JSON.parse(body.toString('utf8'))
  } catch {
    return Response.json({ error: 'Invalid webhook JSON.' }, { status: 400 })
  }

  if (typeof event?.type !== 'string') {
    return Response.json({ error: 'Invalid webhook event.' }, { status: 400 })
  }

  if (event.type === 'ping') return Response.json({ ok: true })
  if (event.type !== 'payment.paid' && event.type !== 'payment.cancelled') return Response.json({ ok: true, ignored: true })

  const eventHeader = request.headers.get('x-event-id')
  const payment = event.data
  if (event.type === 'payment.cancelled') {
    if (
      !eventId(event.id) || (eventHeader !== null && eventHeader !== event.id) ||
      typeof event.livemode !== 'boolean' ||
      !eventId(payment?.id) || payment.currency !== 'PHP' ||
      (payment.livemode !== undefined && payment.livemode !== event.livemode) ||
      (payment.order_id != null && (typeof payment.order_id !== 'string' || payment.order_id.length > 100))
    ) {
      return Response.json({ error: 'Invalid payment event.' }, { status: 400 })
    }

    const mode = process.env.SIKATPAY_MODE?.trim().toLowerCase()
    if (mode !== 'test' && mode !== 'live') {
      return Response.json({ error: 'Webhook mode is unavailable.' }, { status: 503 })
    }
    if (event.livemode !== (mode === 'live')) {
      return Response.json({ ok: true, ignored: true })
    }

    try {
      const duplicate = await prisma.$transaction(async (tx) => {
        const { count } = await tx.sikatPayWebhookEvent.createMany({
          data: {
            id: event.id,
            paymentId: payment.id,
            orderReference: payment.order_id ?? null,
            amountCentavos: BigInt(payment.amount),
            livemode: event.livemode,
          },
          skipDuplicates: true,
        })

        if (count === 0) return true
        const live = event.livemode === true

        // Handle site visit payment cancellation
        const visit = live && event.sample !== true ? siteVisitPaymentTarget(payment.order_id) : null
        if (visit) {
          const siteVisit = await tx.siteVisit.findUnique({
            where: { bookingId: visit.bookingId },
            include: { booking: { select: { clientId: true, title: true, status: true } } },
          })
          if (siteVisit && siteVisit.feeSikatPayRequired && siteVisit.feeSikatPayPaymentId === payment.id) {
            // Delete the booking entirely instead of just cancelling it
            await tx.siteVisit.delete({ where: { bookingId: visit.bookingId } })
            await tx.booking.delete({ where: { id: visit.bookingId } })
            // Notify the client
            await tx.notification.create({
              data: {
                userId: siteVisit.booking.clientId,
                type: 'BOOKING',
                title: 'Site visit booking removed',
                message: `Your site visit booking for "${siteVisit.booking.title}" has been removed because the SikatPay payment was not completed. You can submit a new booking.`,
                link: '/client/bookings',
              },
            })
          }
          return false
        }

        return false
      }, { isolationLevel: 'Serializable' })
      return Response.json({ ok: true, duplicate })
    } catch {
      console.error('Could not record SikatPay cancellation webhook.')
      return Response.json({ error: 'Could not record cancellation event.' }, { status: 503 })
    }
  }

  if (
    !eventId(event.id) || (eventHeader !== null && eventHeader !== event.id) ||
    typeof event.livemode !== 'boolean' ||
    !eventId(payment?.id) || payment.status !== 'paid' || payment.currency !== 'PHP' ||
    (payment.livemode !== undefined && payment.livemode !== event.livemode) ||
    !Number.isSafeInteger(payment.amount) || payment.amount <= 0 ||
    (payment.order_id != null && (typeof payment.order_id !== 'string' || payment.order_id.length > 100))
  ) {
    return Response.json({ error: 'Invalid payment event.' }, { status: 400 })
  }

  const mode = process.env.SIKATPAY_MODE?.trim().toLowerCase()
  if (mode !== 'test' && mode !== 'live') {
    return Response.json({ error: 'Webhook mode is unavailable.' }, { status: 503 })
  }
  if (event.livemode !== (mode === 'live')) {
    return Response.json({ ok: true, ignored: true })
  }

  try {
    const duplicate = await prisma.$transaction(async (tx) => {
      const { count } = await tx.sikatPayWebhookEvent.createMany({
        data: {
          id: event.id,
          paymentId: payment.id,
          orderReference: payment.order_id ?? null,
          amountCentavos: BigInt(payment.amount),
          livemode: event.livemode,
        },
        skipDuplicates: true,
      })

      if (count === 0) return true
      const live = event.livemode === true
      const visit = live && event.sample !== true ? siteVisitPaymentTarget(payment.order_id) : null
      if (visit) {
        await confirmSiteVisitPayment(tx, visit, payment.id, payment.amount)
        return false
      }
      const checkoutId = live && event.sample !== true ? sikatPayOrderId(payment.order_id, true, true) : null
      if (checkoutId) {
        await completeSikatPayCheckout(tx, checkoutId, payment.id, payment.amount)
        return false
      }
      const orderId = event.sample !== true ? sikatPayOrderId(payment.order_id, live) : null
      if (orderId) {
        const pending = live ? { in: [SIKATPAY_LIVE_PENDING, SIKATPAY_CANCEL_REQUESTED] } : SIKATPAY_TEST_PENDING
        const eligibility = { paymentStatus: pending, ...(live ? { status: { in: [...SIKATPAY_LIVE_ORDER_STATUSES] }, paymentMethod: 'GCASH', shippingConfirmed: true } : {}) }
        const order = await tx.order.findFirst({
          where: live ? { id: orderId, OR: [eligibility, { status: 'CANCELLED', paymentMethod: 'GCASH', paymentStatus: { in: [SIKATPAY_CANCEL_REQUESTED, SIKATPAY_CANCELLED] } }] } : { id: orderId, ...eligibility },
          select: { id: true, status: true, total: true, shipping: true, sikatPayPaymentId: true },
        })
        if (order && orderAmountCentavos(order) === payment.amount) {
          if (order.sikatPayPaymentId !== payment.id) {
            // Roll back the event log so a webhook arriving before checkout is saved can be retried.
            throw new Error('Payment ID has not been linked to this order.')
          }
          if (live && order.status === 'CANCELLED') {
            await recordCancelledSikatPayPayment(tx, order.id, payment.id)
            return false
          }
          const updated = await tx.order.updateMany({
            where: { id: order.id, ...eligibility, sikatPayPaymentId: payment.id, total: order.total, shipping: order.shipping },
            data: live ? { paymentStatus: 'PAID', paymentReference: payment.id } : { paymentStatus: SIKATPAY_TEST_PAID },
          })
          if (live && !updated.count) await recordCancelledSikatPayPayment(tx, order.id, payment.id)
        }
      }

      return false
    }, { isolationLevel: 'Serializable' })
    return Response.json({ ok: true, duplicate })
  } catch {
    console.error('Could not record SikatPay payment webhook.')
    return Response.json({ error: 'Could not record payment event.' }, { status: 503 })
  }
}
