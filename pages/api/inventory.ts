import { PrismaClient } from '@prisma/client'
import { getSessionUser, getTokenFromRequest } from '../../lib/auth'
import { inventorySkuPrefix } from '../../lib/inventory-sku'

const prisma = new PrismaClient()

export const config = { api: { responseLimit: '12mb' } }

function normalized(value: unknown): string {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
}

function optionalText(value: unknown): string | null {
  const text = String(value ?? '').trim()
  return text ? text : null
}

function sameInventoryIdentity(item: any, input: Record<string, unknown>): boolean {
  return [
    normalized(item.name) === normalized(input.name),
    normalized(item.category) === normalized(input.category),
    normalized(item.brand) === normalized(input.brand),
    normalized(item.model) === normalized(input.model),
    normalized(item.size) === normalized(input.size),
    normalized(item.unit || 'pcs') === normalized(input.unit || 'pcs'),
  ].every(Boolean)
}

async function nextInventorySku(category: string): Promise<string> {
  const prefix = inventorySkuPrefix(category)
  const rows = await prisma.inventoryItem.findMany({
    where: { sku: { startsWith: `${prefix}-` } },
    select: { sku: true },
  })
  const nextNumber = rows.reduce((highest, row) => {
    const match = row.sku?.match(new RegExp(`^${prefix}-(\\d+)$`, 'i'))
    return Math.max(highest, match ? Number(match[1]) : 0)
  }, 0) + 1
  return `${prefix}-${String(nextNumber).padStart(3, '0')}`
}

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

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST')
      return res.status(405).json({ error: 'Method not allowed' })
    }

    if (!['ADMIN', 'WAREHOUSE'].includes(session.role)) return res.status(403).json({ error: 'Forbidden' })

    const body = (req.body || {}) as Record<string, unknown>
    const name = String(body.name ?? '').trim()
    const category = optionalText(body.category)
    const brand = optionalText(body.brand)
    const model = optionalText(body.model)
    const size = optionalText(body.size)
    const unit = optionalText(body.unit) || 'pcs'
    const quantity = Number(body.quantity ?? 0)
    const reorderLevel = Number(body.reorderLevel ?? 10)
    const buyPrice = body.buyPrice == null || body.buyPrice === '' ? null : Number(body.buyPrice)
    const sellPrice = body.sellPrice == null || body.sellPrice === '' ? null : Number(body.sellPrice)

    if (!name) return res.status(400).json({ error: 'Item name is required' })
    if (!category) return res.status(400).json({ error: 'Category is required' })
    if (!Number.isInteger(quantity) || quantity < 0) return res.status(400).json({ error: 'Initial stock must be a whole number of 0 or more' })
    if (!Number.isInteger(reorderLevel) || reorderLevel < 0) return res.status(400).json({ error: 'Minimum stock must be a whole number of 0 or more' })
    if ((buyPrice !== null && (!Number.isFinite(buyPrice) || buyPrice < 0)) || (sellPrice !== null && (!Number.isFinite(sellPrice) || sellPrice < 0))) {
      return res.status(400).json({ error: 'Prices must be valid non-negative numbers' })
    }
    if (buyPrice !== null && sellPrice !== null && sellPrice < buyPrice) {
      return res.status(400).json({ error: 'Sell price cannot be less than the buy price' })
    }

    const possibleDuplicates = await prisma.inventoryItem.findMany({
      where: { deletedAt: null, name: { equals: name, mode: 'insensitive' } },
      select: { id: true, name: true, category: true, brand: true, model: true, size: true, unit: true },
    })
    if (possibleDuplicates.some((item) => sameInventoryIdentity(item, { name, category, brand, model, size, unit }))) {
      return res.status(409).json({ error: 'Item already exists with the same name, category, brand, model, size, and unit.' })
    }

    try {
      const sku = await nextInventorySku(category)
      const item = await prisma.inventoryItem.create({
        data: {
          name,
          sku,
          category,
          brand,
          model,
          size,
          description: optionalText(body.description),
          quantity,
          unit,
          buyPrice,
          sellPrice,
          reorderLevel,
          imageUrl: optionalText(body.imageUrl),
          imageData: optionalText(body.imageData),
        },
      })
      return res.status(201).json(item)
    } catch (error) {
      console.error('Inventory create error', error)
      return res.status(500).json({ error: 'Could not add inventory item' })
    }
  } catch (error) {
    console.error('Inventory API error', error)
    return res.status(500).json({ error: 'Could not load inventory' })
  }
}
