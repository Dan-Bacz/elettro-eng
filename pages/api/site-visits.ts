import type { NextApiRequest, NextApiResponse } from 'next'
import { requireActiveRole } from '@/lib/department-auth'
import { prisma } from '@/lib/prisma'
import { parseManilaVisitTime } from '@/lib/site-visit'
import { LEGACY_SITE_VISIT_FEE_PHP } from '@/lib/site-visit-fee'
import { sendTextbeeSms } from '@/lib/textbee'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = await requireActiveRole(req, res, ['ADMIN', 'TECH'])
  if (!user) return
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method === 'GET') {
    const bookingId = typeof req.query.bookingId === 'string' ? req.query.bookingId : undefined
    if (user.role === 'ADMIN' && !bookingId) return res.status(400).json({ error: 'Select a booking.' })
    const visits = await prisma.siteVisit.findMany({
      where: {
        bookingId,
        ...(user.role === 'TECH' ? { technicianId: user.id } : {}),
      },
      orderBy: { requestedAt: 'asc' },
      include: {
        booking: { select: { title: true, description: true, status: true, client: { select: { name: true, phone: true } } } },
        technician: { select: { name: true } },
      },
    })
    return res.json({ visits: user.role === 'ADMIN' ? visits : visits.map(({ feePaymentReference, feeSikatPayPaymentId, ...visit }) => visit) })
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST')
    return res.status(405).end()
  }
  const { bookingId, action, technicianId, schedule } = req.body ?? {}
  if (typeof bookingId !== 'string' || !bookingId) return res.status(400).json({ error: 'Select a booking.' })
  if (action !== 'assign' && action !== 'submit' && action !== 'verify-fee') return res.status(400).json({ error: 'Unknown site visit action.' })
  if (user.role !== (action === 'submit' ? 'TECH' : 'ADMIN')) return res.status(403).end()

  try {
    let assignmentSms: { phone: string | null; title: string; when: string } | null = null
    const error = await prisma.$transaction(async tx => {
      const visit = await tx.siteVisit.findUnique({
        where: { bookingId }, include: { booking: { select: { title: true, status: true, clientId: true } } },
      })
      if (!visit || (user.role === 'TECH' && visit.technicianId !== user.id)) return 'Site visit not found.'
      if (visit.booking.status !== 'PENDING' || visit.submittedAt) return 'This site visit is closed for changes.'

      if (action === 'verify-fee') {
        if (visit.feeSikatPayRequired || !visit.feePaymentReference) return 'Only previously submitted manual transfers can be verified here.'
        if (visit.feeVerifiedAt) return null
        await tx.siteVisit.update({ where: { bookingId }, data: { feeVerifiedAt: new Date() } })
        await tx.notification.create({ data: {
          userId: visit.booking.clientId, type: 'BOOKING', title: 'Site visit fee verified',
          message: `Your ₱${LEGACY_SITE_VISIT_FEE_PHP} GCash payment for "${visit.booking.title}" was verified.`,
          link: '/client/bookings#booking-' + bookingId,
        } })
        return null
      }
      if ((visit.feeSikatPayRequired || visit.feePaymentReference) && !visit.feeVerifiedAt) return 'The site visit fee must be confirmed before assigning or completing the visit.'

      if (action === 'assign') {
        if (typeof technicianId !== 'string' || typeof schedule !== 'string') return 'Select a technician and a visit time.'
        if (visit.technicianId && visit.technicianId !== technicianId) return 'The site survey technician is already assigned.'
        const [date, time, extra] = schedule.split('T')
        const scheduledAt = extra === undefined ? parseManilaVisitTime(date, time) : null
        if (!scheduledAt || scheduledAt.getTime() <= Date.now()) return 'Choose a future visit time in Philippine time.'
        const day = new Date(date + 'T00:00:00Z')
        if (day.getUTCDay() === 0 || time < '06:00' || time > '18:00') {
          return 'Confirm a visit from Monday to Saturday, between 6:00 AM and 6:00 PM.'
        }
        const blackout = await tx.bookingBlackoutDate.findUnique({ where: { date: day }, select: { reason: true } })
        if (blackout) return blackout.reason || 'Visits are unavailable on this date.'
        const technician = await tx.user.findFirst({ where: { id: technicianId, role: 'TECH', status: 'ACTIVE' } })
        if (!technician) return 'Select an active technician.'
        const conflict = await tx.siteVisit.findFirst({
          where: { bookingId: { not: bookingId }, technicianId, scheduledAt, booking: { status: 'PENDING' } },
          select: { bookingId: true },
        })
        if (conflict) return 'This technician already has a visit at that time.'
        await tx.siteVisit.update({ where: { bookingId, technicianId: visit.technicianId }, data: { technicianId, scheduledAt } })
        const when = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' }).format(scheduledAt)
        await tx.notification.createMany({ data: [
          { userId: technicianId, type: 'ASSIGNMENT', title: 'Site visit assigned', message: visit.booking.title + ' on ' + when, link: '/technician/site-visits' },
          { userId: visit.booking.clientId, type: 'BOOKING', title: 'Site visit confirmed', message: visit.booking.title + ' on ' + when, link: '/client/bookings#booking-' + bookingId },
        ] })
        assignmentSms = { phone: technician.phone, title: visit.booking.title, when }
      } else {
        const findings = typeof req.body.findings === 'string' ? req.body.findings.trim() : ''
        const materials = typeof req.body.materials === 'string' ? req.body.materials.trim() : ''
        const entries: unknown[] = Array.isArray(req.body.tasks) ? req.body.tasks
          : typeof req.body.tasks === 'string' ? req.body.tasks.split(/\r?\n/) : []
        if (entries.some(task => typeof task !== 'string')) return 'Enter each work item as text.'
        const tasks = (entries as string[]).map(task => task.trim()).filter(Boolean)
        if (!findings || findings.length > 6000 || materials.length > 6000 || !tasks.length ||
            tasks.length > 50 || tasks.some((task: string) => task.length > 300) || new Set(tasks).size !== tasks.length) {
          return 'Enter findings and add 1 to 50 distinct work items. Each item can have up to 300 characters.'
        }
        await tx.siteVisit.update({ where: { bookingId }, data: { findings, materials, tasks, submittedAt: new Date() } })
        const admins = await tx.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true } })
        if (admins.length) await tx.notification.createMany({ data: admins.map(admin => ({
          userId: admin.id, type: 'BOOKING', title: 'Site visit audit submitted',
          message: visit.booking.title, link: '/admin/bookings/' + bookingId,
        })) })
      }
      return null
    }, { isolationLevel: 'Serializable' })
    if (!error && assignmentSms) {
      const smsResult = await sendTextbeeSms(
        assignmentSms.phone,
        `Elettro Engineering: Site visit assigned for "${assignmentSms.title}" on ${assignmentSms.when}. Open Site Visits in the Elettro app.`,
      )
      if (!smsResult.ok) console.error('Site visit assignment SMS failed', { bookingId, error: smsResult.error })
    }
    return error ? res.status(409).json({ error }) : res.json({ ok: true })
  } catch (error) {
    if (['P2025', 'P2034'].includes((error as { code?: string }).code ?? '')) return res.status(409).json({ error: 'The site visit changed. Refresh and try again.' })
    console.error('Could not save site visit', error)
    return res.status(500).json({ error: 'Could not save the site visit.' })
  }
}
