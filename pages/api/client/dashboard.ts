import type { NextApiRequest, NextApiResponse } from 'next'
import { SIKATPAY_CANCELLED_STATUSES } from '../../../lib/sikatpay-test-status'
import { requireVerifiedClient } from '../../../lib/client-auth'
import { prisma } from '../../../lib/prisma'
import { isSikatPayTestOrder, SIKATPAY_LIVE_PENDING } from '../../../lib/sikatpay-test-status'
import { canStartSikatPayLive, isSikatPayLiveMode } from '../../../lib/sikatpay-test'
import { COMPANY } from '@/components/client/siteData'
import { isAwaitingClientDecision } from '@/lib/client-booking-budget'

function reference(prefix: 'ELT' | 'ORD', id: string) {
  return `${prefix}-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
  res.setHeader('Cache-Control', 'private, no-store, max-age=0')

  try {
    const client = await requireVerifiedClient(req, res)
    if (!client) return

    // Clean up pending bookings with cancelled or expired payments
    await prisma.$transaction(async (tx) => {
      const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000)
      const pendingBookings = await tx.booking.findMany({
        where: {
          clientId: client.id,
          status: 'PENDING',
          siteVisit: {
            feeSikatPayRequired: true,
            feeVerifiedAt: null,
          },
          createdAt: { lt: fifteenMinutesAgo },
        },
        select: { id: true, siteVisit: { select: { feeSikatPayPaymentId: true } } },
      })

      for (const booking of pendingBookings) {
        let shouldDelete = false

        // No payment initiated - delete after 15 minutes
        if (!booking.siteVisit?.feeSikatPayPaymentId) {
          shouldDelete = true
        } else {
          // Check payment status from SikatPay
          try {
            const SIKATPAY_PAYMENT_API = process.env.SIKATPAY_PAYMENT_API
            const SIKATPAY_API_KEY = process.env.SIKATPAY_API_KEY?.trim()
            if (SIKATPAY_PAYMENT_API && SIKATPAY_API_KEY) {
              const lookup = await fetch(SIKATPAY_PAYMENT_API + '/' + encodeURIComponent(booking.siteVisit.feeSikatPayPaymentId), {
                headers: { Authorization: 'Bearer ' + SIKATPAY_API_KEY, 'Content-Type': 'application/json' },
                cache: 'no-store',
                signal: AbortSignal.timeout(5000),
              })
              if (lookup.ok) {
                const payment = await lookup.json()
                // Delete if payment is cancelled or expired
                if (payment.status === 'cancelled' || payment.status === 'expired') {
                  shouldDelete = true
                }
              }
            }
          } catch (error) {
            // If API check fails, don't delete to be safe
            console.error('Failed to check SikatPay payment status', error)
          }
        }

        if (shouldDelete) {
          await tx.siteVisit.deleteMany({ where: { bookingId: booking.id } })
          await tx.booking.delete({ where: { id: booking.id } })
        }
      }
    })

    const [bookings, orders, notifications, contactSettings] = await Promise.all([
      prisma.booking.findMany({
        where: { clientId: client.id },
        orderBy: { createdAt: 'desc' },
        include: {
          siteVisit: { select: { requestedAt: true, scheduledAt: true, feePaymentReference: true, feeVerifiedAt: true, feeSikatPayRequired: true, technician: { select: { name: true } } } },
          assignedTo: { select: { id: true, name: true } },
          project: {
            include: {
              assignments: { include: { tech: { select: { id: true, name: true } } } },
            },
          },
          technicianActivities: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true } },
          reports: { orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true, progress: true } },
          staffRatings: { select: { staffId: true, stars: true, comment: true } },
        },
      }),
      prisma.order.findMany({
        where: { clientId: client.id, paymentStatus: { notIn: SIKATPAY_CANCELLED_STATUSES } },
        orderBy: { createdAt: 'desc' },
        include: {
          items: { orderBy: { createdAt: 'asc' } },
          staffRatings: { select: { staffId: true, stars: true, comment: true } },
          proofOfDelivery: { select: { rider: { select: { id: true, name: true } } } },
          assignedRider: { select: { id: true, name: true } },
          warehouseRequest: {
            select: {
              reference: true,
              status: true,
              releases: {
                orderBy: { createdAt: 'desc' },
                select: { receipt: { select: { reference: true } } },
              },
            },
          },
        },
      }),
      prisma.notification.findMany({
        where: { userId: client.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.setting.findMany({
        where: { key: { in: ['adminEmail', 'supportEmail', 'supportPhone'] } },
        select: { key: true, value: true },
      }),
    ])
    const contact = Object.fromEntries(contactSettings.map(({ key, value }) => [key, value?.trim()]))

    const pendingBookings = bookings.filter((booking) => booking.status === 'PENDING').length
    const activeBookings = bookings.filter((booking) =>
      ['APPROVED', 'ASSIGNED', 'IN_PROGRESS'].includes(booking.status),
    ).length
    const awaitingOrders = orders.filter((order) => !['COMPLETED', 'CANCELLED'].includes(order.status)).length

    return res.status(200).json({
      user: client,
      bookingContact: { email: contact.adminEmail || contact.supportEmail || COMPANY.email, phone: contact.supportPhone || COMPANY.phone },
      counts: {
        bookings: bookings.length,
        pendingBookings,
        activeBookings,
        orders: orders.length,
        awaitingOrders,
      },
      bookings: bookings.map((booking) => {
        const { budget, ...clientBooking } = booking
        return ({
        ...clientBooking,
        reference: reference('ELT', booking.id),
        budget: (booking.reviewedAt || booking.status !== 'PENDING') && budget != null && budget > 0 ? budget : null,
        awaitingClientDecision: isAwaitingClientDecision(booking),
        progress: booking.status === 'COMPLETED' ? 100 : booking.reports[0]?.progress ?? null,
        assignedTechnicians: Array.from(new Map(
          [
            booking.assignedTo,
            ...(booking.project?.assignments.map((assignment) => assignment.tech) ?? []),
          ]
            .filter((technician): technician is { id: string; name: string } => technician !== null)
            .map((technician) => [technician.id, technician]),
        ).values()),
        latestUpdate: [
          booking.technicianActivities[0]
            ? { message: 'A technician activity was recorded for this booking.', createdAt: booking.technicianActivities[0].createdAt }
            : null,
          booking.reports[0]
            ? { message: 'A technician progress report was added to this booking.', createdAt: booking.reports[0].createdAt }
            : null,
        ]
          .filter((update): update is { message: string; createdAt: Date } => update !== null)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null,
        })
      }),
      orders: orders.map(({ proofOfDelivery, assignedRider, ...order }) => ({
        ...order,
        reference: reference('ORD', order.id),
        sikatPayLive: order.paymentMethod === 'GCASH' && (order.paymentStatus === SIKATPAY_LIVE_PENDING ||
          (order.paymentStatus === 'UNPAID' && isSikatPayLiveMode())),
        sikatPayLiveAvailable: order.paymentMethod === 'GCASH' && canStartSikatPayLive(),
        rateableRider: order.fulfillmentMethod === 'DELIVERY' && order.deliveryStatus === 'DELIVERED' &&
          ['DELIVERED', 'COMPLETED'].includes(order.status) && !isSikatPayTestOrder(order.paymentStatus)
          ? proofOfDelivery?.rider ?? assignedRider
          : null,
      })),
      notifications,
    })
  } catch (error) {
    console.error('Client dashboard failed:', error)
    return res.status(500).json({ error: 'Could not load your dashboard. Please try again later.' })
  }
}
