import type { NextApiRequest, NextApiResponse } from 'next'
import { requireVerifiedClient } from '@/lib/client-auth'
import { isAwaitingClientDecision } from '@/lib/client-booking-budget'
import { prisma } from '@/lib/prisma'
import { manilaVisitInput } from '@/lib/site-visit'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')

  if (req.method === 'DELETE') {
    try {
      const client = await requireVerifiedClient(req, res)
      if (!client) return
      const { bookingId } = req.body ?? {}
      if (typeof bookingId !== 'string' || !bookingId) {
        return res.status(400).json({ error: 'Select a booking.' })
      }

      await prisma.$transaction(async (tx) => {
        const booking = await tx.booking.findFirst({
          where: { id: bookingId, clientId: client.id },
          select: { status: true, siteVisit: { select: { feeVerifiedAt: true } } },
        })
        if (!booking) throw new Error('Booking not found.')

        // Only delete if it's pending and payment hasn't been verified
        if (booking.status !== 'PENDING' || booking.siteVisit?.feeVerifiedAt) {
          throw new Error('This booking cannot be deleted.')
        }

        // Delete site visit if exists
        await tx.siteVisit.deleteMany({ where: { bookingId } })
        // Delete the booking
        await tx.booking.delete({ where: { id: bookingId } })
      })

      return res.json({ ok: true })
    } catch (error) {
      console.error('Client booking deletion failed', error)
      return res.status(500).json({ error: 'Could not delete the booking.' })
    }
  }

  if (req.method !== 'PATCH') {
    res.setHeader('Allow', 'PATCH, DELETE')
    return res.status(405).json({ error: 'Method not allowed.' })
  }

  try {
    const client = await requireVerifiedClient(req, res)
    if (!client) return
    const { bookingId, action, reviewedAt } = req.body ?? {}
    if ((action !== 'cancel' && action !== 'continue') || typeof bookingId !== 'string' || !bookingId || typeof reviewedAt !== 'string') {
      return res.status(400).json({ error: 'Select a reviewed booking and try again.' })
    }

    const outcome = await prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findFirst({
        where: { id: bookingId, clientId: client.id },
        select: { title: true, description: true, status: true, budget: true, reviewedAt: true, requestedWorkAt: true, startDate: true, endDate: true },
      })
      if (!booking) return { statusCode: 404, error: 'Booking not found.' }
      if (booking.reviewedAt?.toISOString() !== reviewedAt) {
        return { statusCode: 409, error: 'The budget or schedule changed. Refresh your bookings to see the latest review.' }
      }

      const continuing = action === 'continue'
      const status = continuing ? 'APPROVED' : 'CANCELLED'
      if (booking.status === status) return { status }
      if (!isAwaitingClientDecision(booking)) return { statusCode: 409, error: 'This booking is no longer awaiting your decision.' }
      if (continuing && booking.requestedWorkAt) {
        const proposed = booking.startDate
        if (!proposed || proposed.getTime() <= Date.now()) {
          return { statusCode: 409, error: 'The proposed work schedule has passed. Contact Elettro admin for a new date.' }
        }
        const day = new Date(manilaVisitInput(proposed).slice(0, 10) + 'T00:00:00Z')
        const blackout = await tx.bookingBlackoutDate.findUnique({ where: { date: day }, select: { date: true } })
        if (blackout) return { statusCode: 409, error: 'The proposed date is no longer available. Contact Elettro admin for a new date.' }
      }

      await tx.booking.update({ where: { id: bookingId, status: 'PENDING', reviewedAt: booking.reviewedAt }, data: { status } })
      if (continuing) {
        await tx.project.create({
          data: { bookingId, title: booking.title, description: booking.description, startDate: booking.startDate, endDate: booking.endDate, status: 'APPROVED' },
        })
      }

      const admins = await tx.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true } })
      if (admins.length) await tx.notification.createMany({ data: admins.map(({ id }) => ({
        userId: id,
        link: (continuing ? '/admin/projects/' : '/admin/bookings/') + bookingId,
        type: 'BOOKING',
        title: continuing ? 'Booking budget accepted' : 'Booking cancelled by client',
        message: client.name + (continuing ? ' accepted the budget for "' : ' cancelled "') + booking.title + '".',
      })) })
      return { status }
    }, { isolationLevel: 'Serializable' })

    if (outcome.statusCode !== undefined) return res.status(outcome.statusCode).json({ error: outcome.error })
    return res.json({ status: outcome.status })
  } catch (error) {
    const code = (error as { code?: string }).code
    if (code === 'P2025' || code === 'P2034' || code === 'P2002') {
      return res.status(409).json({ error: 'This booking changed. Refresh your bookings and try again.' })
    }
    console.error('Client booking decision failed', error)
    return res.status(500).json({ error: 'Could not save your decision. Please try again.' })
  }
}
