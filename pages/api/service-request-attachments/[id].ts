import type { NextApiRequest, NextApiResponse } from 'next'
import { getSessionUser, getTokenFromRequest } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).end()
  }
  const user = await getSessionUser(getTokenFromRequest(req))
  if (!user || user.status !== 'ACTIVE') return res.status(401).end()
  if (user.role !== 'ADMIN' && user.role !== 'CLIENT') return res.status(403).end()
  if (typeof req.query.id !== 'string') return res.status(404).end()
  const attachment = await prisma.serviceRequestAttachment.findFirst({
    where: {
      id: req.query.id,
      request: user.role === 'ADMIN' ? { status: 'SUBMITTED' } :
        { clientId: user.id, client: { emailVerifiedAt: { not: null } } },
    },
  })
  if (!attachment) return res.status(404).end()
  const encoded = encodeURIComponent(attachment.filename.toWellFormed()).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16))
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Content-Type', 'application/octet-stream')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encoded)
  return res.end(attachment.contents)
}
