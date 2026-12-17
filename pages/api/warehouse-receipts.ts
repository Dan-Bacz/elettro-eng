import { PrismaClient } from '@prisma/client'
import type { NextApiRequest, NextApiResponse } from 'next'
import { requireActiveRole } from '../../lib/department-auth'
import { parseManilaVisitTime } from '../../lib/site-visit'

const prisma = new PrismaClient()

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = await requireActiveRole(req, res, ['ADMIN', 'SALES', 'WAREHOUSE', 'CLIENT'])
  if (!user) return

  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const { from, to } = req.query
  const start = typeof from === 'string' ? parseManilaVisitTime(from, '00:00') : null
  const end = typeof to === 'string' ? parseManilaVisitTime(to, '00:00') : null
  if ((from !== undefined && !start) || (to !== undefined && !end) || (start && end && start > end)) {
    return res.status(400).json({ error: 'Choose a valid receipt date range.' })
  }
  // Include the full final day up to, but excluding, the next Philippine midnight.
  if (end) end.setUTCDate(end.getUTCDate() + 1)
  const dateFilter = start || end ? { createdAt: { gte: start ?? undefined, lt: end ?? undefined } } : {}

  if (req.query.register === '1') {
    if (user.role !== 'WAREHOUSE' && user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden' })
    }

    const receipts = await prisma.warehouseReceipt.findMany({
      where: dateFilter,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        reference: true,
        createdAt: true,
        release: { select: { request: { select: { reference: true, source: true } } } },
      },
    })

    return res.status(200).json({ receipts, preparedBy: { name: user.name, role: user.role } })
  }

  const reference = typeof req.query.reference === 'string' ? req.query.reference.trim() : ''
  const releaseId = typeof req.query.releaseId === 'string' ? req.query.releaseId.trim() : ''
  const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : ''
  const single = Boolean(reference || releaseId)

  const receipts = await prisma.warehouseReceipt.findMany({
    where: {
      ...dateFilter,
      ...(reference ? { reference } : {}),
      ...(releaseId ? { releaseId } : {}),
      ...(['SALES', 'CLIENT'].includes(user.role)
        ? { release: { request: { requesterId: user.id } } }
        : {}),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    ...(!single && cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    take: single ? 1 : 101,
    include: {
      release: {
        select: {
          id: true,
          receiptNumber: true,
          request: {
            select: {
              id: true,
              reference: true,
              requesterId: true,
              source: true
            }
          },
        },
      },
    },
  })

  if ((reference || releaseId) && receipts.length === 0) {
    return res.status(404).json({ error: 'Receipt not found' })
  }

  return res.status(200).json({ receipts: receipts.slice(0, 100), nextCursor: receipts.length > 100 ? receipts[99].id : null })
}
