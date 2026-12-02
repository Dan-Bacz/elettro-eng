import { visibleBookingFilter } from '@/lib/site-visit-fee'
import { PrismaClient } from '@prisma/client'
import { getSessionUser, getTokenFromRequest } from '../../lib/auth'

const prisma = new PrismaClient()

export default async function handler(req, res) {
  const token = getTokenFromRequest(req)
  const user = await getSessionUser(token)

  if (!user) return res.status(401).json({ error: 'Authentication required' })
  if (user.role !== 'ADMIN' || user.status !== 'ACTIVE') return res.status(403).json({ error: 'Forbidden' })

  if (req.method === 'GET') {
    const list = await prisma.booking.findMany({ where: visibleBookingFilter })
    return res.json(list)
  }

  if (req.method === 'POST') {
    const data = req.body
    const b = await prisma.booking.create({ data })
    return res.status(201).json(b)
  }

  return res.status(405).end()
}
