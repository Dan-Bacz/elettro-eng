import type { NextApiRequest, NextApiResponse } from 'next'
import { requireActiveRole } from '../../../lib/department-auth'
import { prisma } from '../../../lib/prisma'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Method not allowed.' })
  }
  res.setHeader('Cache-Control', 'private, no-store')
  const worker = await requireActiveRole(req, res, ['TECH', 'RIDER'])
  if (!worker) return

  try {
    const ratings = await prisma.staffRating.findMany({
      where: { staffId: worker.id },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      select: { id: true, stars: true, comment: true, bookingId: true, orderId: true, updatedAt: true },
    })

    return res.json({
      ratings: ratings.map(({ bookingId, orderId, ...rating }) => ({
        ...rating,
        reference: `${bookingId ? 'ELT' : 'ORD'}-${(bookingId ?? orderId ?? '').replaceAll('-', '').slice(0, 8).toUpperCase()}`,
      })),
    })
  } catch (error) {
    console.error('Could not load worker ratings:', error)
    return res.status(500).json({ error: 'Could not load your ratings.' })
  }
}
