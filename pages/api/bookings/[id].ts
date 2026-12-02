import { PrismaClient } from '@prisma/client'
import { getSessionUser, getTokenFromRequest } from '../../../lib/auth'
import { isProfilePhotoDataUrl } from '../../../lib/profile-photo-data'
import { readReportPhotos } from '../../../lib/report-photos'

const prisma = new PrismaClient()

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') return res.status(405).end()

  const token = getTokenFromRequest(req)
  if (!token) return res.status(401).json({ error: 'Authentication required' })
  const session = await getSessionUser(token)
  if (!session) return res.status(401).json({ error: 'Invalid session' })
  if (session.status !== 'ACTIVE') return res.status(403).json({ error: 'Forbidden' })

  try {
    const bookingId = String(req.query.id)
    if (req.query.reportId !== undefined) {
      if (session.role !== 'ADMIN') return res.status(403).end()
      const { reportId, photoIndex } = req.query
      if (typeof reportId !== 'string' || typeof photoIndex !== 'string' || !/^\d+$/.test(photoIndex)) {
        return res.status(400).end()
      }
      const report = await prisma.report.findFirst({ where: { id: reportId, bookingId }, select: { photoUrls: true } })
      const photo = readReportPhotos(report?.photoUrls)[Number(photoIndex)]
      if (!isProfilePhotoDataUrl(photo)) return res.status(404).end()
      const [header, encoded] = photo.split(',')
      res.setHeader('Content-Type', header.slice(5, -7))
      res.setHeader('Cache-Control', 'private, no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      return res.status(200).send(Buffer.from(encoded, 'base64'))
    }

    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        client: { select: { id: true, name: true, email: true, phone: true } },
        assignedTo: { select: { id: true, name: true, email: true, phone: true, specialization: true, profileImageUrl: true } },
        technicianActivities: {
          orderBy: { createdAt: 'desc' },
          include: { tech: { select: { id: true, name: true, email: true } } }
        },
        reports: {
          orderBy: { createdAt: 'desc' },
          include: { author: { select: { id: true, name: true, email: true } } }
        },
        project: {
          include: {
            assignments: { include: { tech: { select: { id: true, name: true, email: true } } } }
          }
        },
        ...(session.role === 'ADMIN' ? {
          siteVisit: { select: {
            requestedAt: true, scheduledAt: true, submittedAt: true,
            findings: true, materials: true, tasks: true, technician: { select: { name: true } },
          } },
          materialUsages: {
            orderBy: { createdAt: 'desc' as const },
            include: {
              inventoryItem: { select: { id: true, name: true, sku: true, unit: true } },
              tech: { select: { id: true, name: true } },
            },
          },
        } : {}),
      }
    })
    if (!booking) return res.status(404).json({ error: 'Booking not found' })
    if (session.role === 'CLIENT') {
      const client = await prisma.user.findUnique({
        where: { id: session.id },
        select: { emailVerifiedAt: true },
      })
      if (!client?.emailVerifiedAt || booking.clientId !== session.id) {
        return res.status(404).json({ error: 'Booking not found' })
      }
    } else if (session.role === 'TECH') {
      const isAssigned = booking.assignedToId === session.id ||
        booking.project?.assignments.some((assignment) => assignment.techId === session.id)
      if (!isAssigned) return res.status(403).json({ error: 'Forbidden' })
    }
    if (session.role === 'ADMIN' && req.query.reportPhotoLinks === '1') {
      const reports = booking.reports.map(({ photoUrls, ...report }) => ({
        ...report,
        photoLinks: readReportPhotos(photoUrls).map((photo, index) => /^https:\/\//i.test(photo)
          ? photo
          : `/api/bookings/${encodeURIComponent(bookingId)}?reportId=${encodeURIComponent(report.id)}&photoIndex=${index}`),
      }))
      res.setHeader('Cache-Control', 'private, no-store')
      return res.json({ ...booking, reports })
    }
    return res.json(booking)
  } catch (error: any) {
    console.error('Booking detail error:', error)
    return res.status(500).json({ error: error.message || 'Internal server error' })
  }
}
