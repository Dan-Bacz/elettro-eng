import { PrismaClient } from '@prisma/client'
import jwt from 'jsonwebtoken'
import { getJwtSecret } from '../../lib/auth'

const prisma = new PrismaClient()

function getToken(req: any) {
  const authorization = req.headers.authorization || ''
  if (typeof authorization === 'string' && authorization.startsWith('Bearer ')) return authorization.slice(7)
  return req.cookies?.token || null
}

export default async function handler(req: any, res: any) {
  try {
    const token = getToken(req)
    if (!token) return res.status(401).json({ error: 'Authentication required' })

    let payload: any
    try {
      payload = jwt.verify(token, getJwtSecret())
    } catch {
      return res.status(401).json({ error: 'Invalid session' })
    }

    const userId = payload.userId
    if (!userId) return res.status(401).json({ error: 'Invalid session' })

    const account = await prisma.user.findUnique({
      where: { id: String(userId) },
      select: { role: true, status: true },
    })

    if (!account || account.status !== 'ACTIVE') return res.status(401).json({ error: 'Invalid session' })

    const clientActivity = account.role === 'CLIENT' && req.query.scope === 'client-activity'
    const ownNotifications = clientActivity
      ? { userId, type: { in: ['BOOKING', 'ORDER', 'ORDER_DELIVERED', 'DELIVERY_UPDATE'] } }
      : { userId }

    if (req.method === 'GET') {
      res.setHeader('Cache-Control', 'private, no-store')
      if (clientActivity) {
        const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined
        const pageSize = 25
        const [rows, unread] = await Promise.all([
          prisma.notification.findMany({
            where: ownNotifications,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
            take: pageSize + 1,
          }),
          prisma.notification.count({ where: { ...ownNotifications, read: false } }),
        ])
        const notifications = rows.slice(0, pageSize)
        return res.json({ notifications, unread, nextCursor: rows.length > pageSize ? notifications.at(-1)?.id : null })
      }

      const queryRole = String(req.query.role || '').toUpperCase()
      const canViewAll = queryRole === 'ALL' && account.role === 'ADMIN'

      const notifications = await prisma.notification.findMany({
        where: canViewAll ? {} : { userId: String(userId) },
        orderBy: { createdAt: 'desc' },
        take: 100
      })

      const unread = notifications.filter((n) => !n.read).length
      return res.json({ notifications, unread })
    }

    if (req.method === 'POST') {
      const { title, message, type, link } = req.body || {}
      if (!title) return res.status(400).json({ error: 'Notification title is required' })

      const notification = await prisma.notification.create({
        data: { userId, title, message: message || null, type: type || 'INFO', link: link || null }
      })

      return res.status(201).json(notification)
    }

    if (req.method === 'PATCH') {
      const { id, markAll } = req.body || {}
      if (id) {
        const notification = await prisma.notification.updateMany({
          where: { ...ownNotifications, id: String(id) },
          data: { read: true }
        })
        return res.json({ ok: true, updated: notification.count })
      }
      if (markAll) {
        const updated = await prisma.notification.updateMany({ where: ownNotifications, data: { read: true } })
        return res.json({ ok: true, updated: updated.count })
      }
      return res.status(400).json({ error: 'Notification id or markAll is required' })
    }

    if (req.method === 'DELETE') {
      const { id } = req.body || {}
      if (!id) return res.status(400).json({ error: 'Notification id is required' })
      await prisma.notification.deleteMany({ where: { id: String(id), userId } })
      return res.json({ ok: true })
    }

    return res.status(405).end()
  } catch (error: any) {
    console.error('Notifications API error:', error)
    return res.status(500).json({ error: error.message || 'Internal server error' })
  }
}
