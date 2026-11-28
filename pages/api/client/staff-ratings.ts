import type { NextApiRequest, NextApiResponse } from 'next'
import { requireVerifiedClient } from '../../../lib/client-auth'
import { prisma } from '../../../lib/prisma'
import { isSikatPayTestOrder } from '../../../lib/sikatpay-test-status'

const fields = { staffId: true, stars: true, comment: true } as const

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed.' })
  }
  const client = await requireVerifiedClient(req, res)
  if (!client) return

  const { kind, recordId, staffId, stars, comment } = req.body ?? {}
  if ((kind !== 'booking' && kind !== 'order') || typeof recordId !== 'string' || !recordId ||
      typeof staffId !== 'string' || !staffId || !Number.isInteger(stars) || stars < 1 || stars > 5 ||
      (comment != null && (typeof comment !== 'string' || comment.length > 500))) {
    return res.status(400).json({ error: 'Choose one to five stars and keep comments within 500 characters.' })
  }

  const review = { stars, comment: typeof comment === 'string' ? comment.trim() || null : null }
  try {
    if (kind === 'booking') {
      const booking = await prisma.booking.findFirst({
        where: {
          id: recordId, clientId: client.id, status: 'COMPLETED',
          OR: [{ assignedToId: staffId }, { project: { assignments: { some: { techId: staffId } } } }],
        },
        select: { id: true },
      })
      if (!booking) return res.status(404).json({ error: 'You can rate a technician assigned to your completed booking.' })
      const rating = await prisma.staffRating.upsert({
        where: { bookingId_staffId: { bookingId: booking.id, staffId } },
        create: { bookingId: booking.id, staffId, ...review },
        update: review,
        select: fields,
      })
      return res.json({ rating })
    }

    const order = await prisma.order.findFirst({
      where: { id: recordId, clientId: client.id, fulfillmentMethod: 'DELIVERY', deliveryStatus: 'DELIVERED', status: { in: ['DELIVERED', 'COMPLETED'] } },
      select: { id: true, riderId: true, paymentStatus: true, proofOfDelivery: { select: { riderId: true } } },
    })
    if (!order || isSikatPayTestOrder(order.paymentStatus) || (order.proofOfDelivery?.riderId ?? order.riderId) !== staffId) {
      return res.status(404).json({ error: 'You can rate the rider who delivered your order.' })
    }
    const rating = await prisma.staffRating.upsert({
      where: { orderId_staffId: { orderId: order.id, staffId } },
      create: { orderId: order.id, staffId, ...review },
      update: review,
      select: fields,
    })
    return res.json({ rating })
  } catch (error) {
    console.error('Staff rating update failed:', error)
    return res.status(500).json({ error: 'Your rating could not be saved. Please try again.' })
  }
}
