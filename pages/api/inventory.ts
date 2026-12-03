import { PrismaClient } from '@prisma/client'
import { getSessionUser, getTokenFromRequest } from '../../lib/auth'

const prisma = new PrismaClient()

export const config = { api: { responseLimit: '12mb' } }

export default async function handler(req, res) {
  try {
    const session = await getSessionUser(getTokenFromRequest(req))
    if (!session) return res.status(401).json({ error: 'Authentication required' })
    if (session.status !== 'ACTIVE') return res.status(403).json({ error: 'Forbidden' })

    if (req.method === 'GET') {
      if (!['ADMIN', 'WAREHOUSE', 'SALES', 'TECH'].includes(session.role)) return res.status(403).json({ error: 'Forbidden' })
      if (session.role === 'TECH' && typeof req.query.q === 'string') {
        res.setHeader('Cache-Control', 'private, no-store')
        const term = req.query.q.trim().slice(0, 180)
        if (term.length < 2) return res.json([])
        const matches = await prisma.inventoryItem.findMany({
          where: { deletedAt: null, OR: [
            { name: { contains: term, mode: 'insensitive' } },
            { sku: { contains: term, mode: 'insensitive' } },
          ] },
          select: { id: true, name: true, sku: true, unit: true },
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          take: 8,
        })
        return res.json(matches)
      }
      const items = await prisma.inventoryItem.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' },
        ...(session.role === 'SALES' || session.role === 'TECH'
          ? {
              select: {
                id: true,
                name: true,
                sku: true,
                category: true,
                brand: true,
                model: true,
                size: true,
                description: true,
                unit: true,
                quantity: true,
                sellPrice: true,
                imageUrl: true,
                reorderLevel: true,
                createdAt: true,
              },
            }
          : {}),
      })
      return res.json(items)
    }

    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Inventory details are read-only. Use Add Stock to record incoming stock.' })
  } catch (error) {
    console.error('Inventory API error', error)
    return res.status(500).json({ error: 'Could not load inventory' })
  }
}
