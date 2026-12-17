import { PrismaClient, Role } from '@prisma/client'
import { parseManilaVisitTime } from '@/lib/site-visit'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { sendTechnicianApprovalNotification } from '../../lib/email'
import { getJwtSecret } from '../../lib/auth'
import { sendTextbeeSms } from '../../lib/textbee'
import { notifyStaffAssignment } from '../../lib/staff-assignment-notifications'

const prisma = new PrismaClient()

function getToken(req: any) {
  const authorization = req.headers.authorization || ''
  if (typeof authorization === 'string' && authorization.startsWith('Bearer ')) return authorization.slice(7)
  return req.cookies?.token || null
}

async function requireUser(req: any, res: any) {
  const token = getToken(req)
  if (!token) return res.status(401).json({ error: 'Authentication required' })
  let payload: any
  try {
    payload = jwt.verify(token, getJwtSecret())
  } catch {
    return res.status(401).json({ error: 'Invalid session' })
  }
  const user = await prisma.user.findUnique({ where: { id: String(payload.userId) } })
  if (!user || user.status !== 'ACTIVE') return res.status(401).json({ error: 'Invalid session' })
  return user
}

async function notifyUser(userId: string, type: string, title: string, message: string, link?: string) {
  try {
    await prisma.notification.create({ data: { userId, type, title, message, link } })
  } catch (e) {
    console.error('Failed to create notification', e)
  }
}

function getLoginLink(role: string): string {
  switch (role) {
    case 'TECH': return '/technician/login'
    case 'SALES': return '/sales/login'
    case 'WAREHOUSE': return '/warehouse/login'
    case 'RIDER': return '/technician/login' // Riders use Android app
    default: return '/admin/login'
  }
}

async function notifyBudgetReview(booking: { id: string; clientId: string; title: string; client: { phone: string | null } }, revised = false) {
  const reference = 'ELT-' + booking.id.replace(/-/g, '').slice(0, 8).toUpperCase()
  const link = '/client/bookings#booking-' + booking.id
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://elettro-eng-one.vercel.app').replace(/\/+$/, '')
  const title = revised ? 'Booking budget updated' : 'Booking ready for your review'
  await Promise.all([
    notifyUser(booking.clientId, 'BOOKING', title, `Review the budget allocation for "${booking.title}" in My Bookings.`, link),
    sendTextbeeSms(booking.client.phone,
      `Elettro Engineering: ${reference} ${revised ? 'has an updated budget' : 'is ready for your review'}. View the budget in My Bookings: ${appUrl}/client/bookings`),
  ])
}

export default async function handler(req: any, res: any) {
  const user = await requireUser(req, res)
  if (!user) return

  if (req.method === 'GET') {
    if (user.role !== 'ADMIN') return res.status(403).json({ error: 'Forbidden' })
    try {
      const registrations = await prisma.user.findMany({
        where: { role: 'TECH' },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          phone: true,
          approved: true,
          status: true,
          available: true,
          address: true,
          specialization: true,
          yearsOfExperience: true,
          skills: true,
          profileImageUrl: true,
          rejectionReason: true,
          createdAt: true
        }
      })
      return res.json({ registrations })
    } catch (error: any) {
      return res.status(500).json({ error: error.message || 'Internal server error' })
    }
  }

  if (req.method === 'POST') {
    try {
      const { action, bookingId, assignToId, status, startDate, endDate, name, email, password, role, userId, reason } = req.body
      if (user.role !== 'ADMIN' && user.role !== 'TECH') return res.status(403).json({ error: 'Forbidden' })

      // --- User registration lifecycle (admin only) ---
      if (action === 'approve_user' || action === 'reject_user' || action === 'suspend_user' || action === 'activate_user' || action === 'delete_user') {
        if (user.role !== 'ADMIN') return res.status(403).json({ error: 'Forbidden' })
      }

      // --- Booking lifecycle: approve/assign/decline/delete admin only; TECH may update status on assigned bookings ---
      if (['review', 'approve', 'assign', 'add_technician', 'decline', 'delete_booking'].includes(action)) {
        if (user.role !== 'ADMIN') return res.status(403).json({ error: 'Forbidden' })
      }

      if (['assign', 'add_technician', 'update_status'].includes(action)) {
        const booking = await prisma.booking.findUnique({
          where: { id: String(bookingId ?? '') },
          select: { status: true, requestedWorkAt: true, reviewedAt: true, siteVisit: { select: { bookingId: true } }, project: { select: { id: true } } },
        })
        if ((booking?.siteVisit || booking?.requestedWorkAt || booking?.reviewedAt) && (booking.status === 'PENDING' || !booking.project)) {
          return res.status(409).json({ error: 'The client must accept the booking budget before project work can be assigned or updated.' })
        }
        if ((booking?.siteVisit || booking?.requestedWorkAt) && action !== 'update_status' && ['COMPLETED', 'CANCELLED'].includes(booking.status)) {
          return res.status(409).json({ error: 'This project is closed for assignment changes.' })
        }
        if (booking?.siteVisit && action === 'update_status' && status && status !== booking.status &&
            !(user.role === 'TECH' && status === 'CANCELLED')) {
          return res.status(409).json({ error: 'Use project assignment and the audited checklist reports to advance this project.' })
        }
      }

      if (action === 'update_status') {
        if (user.role !== 'ADMIN' && req.body.budget !== undefined) {
          return res.status(403).json({ error: 'Only administrators can change the allocated budget.' })
        }
        if (user.role === 'TECH' && status === 'COMPLETED') {
          return res.status(400).json({ error: 'Submit final result photos from My Jobs to complete the project.' })
        }
        const bookingRow = await prisma.booking.findUnique({
          where: { id: bookingId },
          select: { assignedToId: true, status: true }
        })
        if (!bookingRow) return res.status(404).json({ error: 'Booking not found' })

        if (status === 'COMPLETED') {
          const latestReport = await prisma.report.findFirst({
            where: { bookingId },
            orderBy: { createdAt: 'desc' },
            select: { progress: true },
          })
          if ((latestReport?.progress ?? 0) < 100) {
            return res.status(400).json({ error: `The project can only be completed when technician progress reaches 100%. Current progress is ${latestReport?.progress ?? 0}%.` })
          }
        }

        const project = await prisma.project.findUnique({
          where: { bookingId },
          select: { id: true, status: true }
        })
        const teamCount = project
          ? await prisma.projectAssignment.count({ where: { projectId: project.id } })
          : 0

        if (user.role === 'TECH') {
          const isMember = teamCount > 0 && project
            ? await prisma.projectAssignment.findUnique({
                where: { projectId_techId: { projectId: project.id, techId: user.id } }
              })
            : null
          if (bookingRow.assignedToId !== user.id && !isMember) {
            return res.status(403).json({ error: 'You can only update status on projects assigned to you' })
          }
        }

        if (user.role === 'ADMIN') {
          const requested = status ? String(status) : bookingRow.status
          // Once a project is running or finished (in progress / completed / cancelled) the
          // technicians own its status. Admin may still update an approved project before work starts.
          if ((bookingRow.status === 'IN_PROGRESS' || bookingRow.status === 'COMPLETED' || bookingRow.status === 'CANCELLED') && requested !== bookingRow.status) {
            return res.status(403).json({ error: `This project is "${bookingRow.status.replace('_', ' ')}" and is managed by the assigned technicians. You can only change status while the project is approved.` })
          }
          if (teamCount > 0 && requested !== bookingRow.status) {
            return res.status(403).json({ error: 'Project status is managed by the assigned technicians once technicians are assigned. Technicians report progress from their dashboard.' })
          }
        }
      }

      if (action === 'approve_user') {
        const uid = req.body.userId
        if (!uid) return res.status(400).json({ error: 'User ID is required' })
        const user = await prisma.user.update({
          where: { id: uid },
          data: { approved: true, status: 'ACTIVE', rejectionReason: null },
          select: { id: true, name: true, email: true, role: true, approved: true, status: true }
        })
        const loginLink = getLoginLink(user.role)
        await notifyUser(uid, 'ACCOUNT', 'Registration Approved', `Your ${user.role.toLowerCase()} account has been approved. You can now sign in and access your dashboard.`, loginLink)

        // Only create leave credits for technicians
        if (user.role === 'TECH') {
          await prisma.leaveCredits.upsert({
            where: { techId: uid },
            create: { techId: uid, vacation: 15, sick: 15 },
            update: {}
          })
        }

        // Send email notification for approval
        await sendTechnicianApprovalNotification({ name: user.name, email: user.email }, user.role)
        return res.json({ success: true, user })
      }

      if (action === 'reject_user') {
        const uid = req.body.userId
        if (!uid) return res.status(400).json({ error: 'User ID is required' })
        const user = await prisma.user.update({
          where: { id: uid },
          data: { approved: false, status: 'REJECTED', rejectionReason: reason || 'Your application was not approved at this time.' },
          select: { id: true, name: true, email: true, role: true, status: true }
        })
        const loginLink = getLoginLink(user.role)
        await notifyUser(uid, 'ACCOUNT', 'Registration Rejected', (reason || 'Your application was not approved at this time.'), loginLink)
        return res.json({ success: true, user })
      }

      if (action === 'suspend_user') {
        const uid = req.body.userId
        if (!uid) return res.status(400).json({ error: 'User ID is required' })
        const updatedUser = await prisma.user.update({
          where: { id: uid },
          data: { status: 'SUSPENDED' },
          select: { id: true, name: true, email: true, role: true, status: true }
        })
        const loginLink = updatedUser.role === 'TECH' ? '/technician/login' : '/admin/login'
        await notifyUser(uid, 'ACCOUNT', 'Account Suspended', (reason || 'Your account has been suspended by an administrator.'), loginLink)
        return res.json({ success: true, user: updatedUser })
      }

      if (action === 'activate_user') {
        const uid = req.body.userId
        if (!uid) return res.status(400).json({ error: 'User ID is required' })
        const user = await prisma.user.update({
          where: { id: uid },
          data: { approved: true, status: 'ACTIVE', rejectionReason: null },
          select: { id: true, name: true, email: true, role: true, status: true }
        })
        return res.json({ success: true, user })
      }

      // --- Booking lifecycle ---
      if (action === 'review' || action === 'approve') {
        const allocatedBudget = Number(req.body.budget)
        if (!Number.isFinite(allocatedBudget) || allocatedBudget <= 0) {
          return res.status(400).json({ error: 'Allocate a budget in Philippine pesos before sending this booking for review.' })
        }
        const result = await prisma.$transaction(async tx => {
          const current = await tx.booking.findUnique({ where: { id: bookingId }, include: { siteVisit: true } })
          if (!current || current.status !== 'PENDING') return { error: 'Only pending bookings can be sent for review.' }
          if (current.siteVisit && !current.siteVisit.submittedAt) return { error: 'Review the submitted site visit audit before sharing a budget.' }
          let proposedWorkAt: Date | undefined
          if (current.requestedWorkAt) {
            const schedule = typeof req.body.workSchedule === 'string' ? req.body.workSchedule : ''
            const [date, time, extra] = schedule.split('T')
            const scheduled = extra === undefined ? parseManilaVisitTime(date, time) : null
            if (!scheduled || scheduled.getTime() <= Date.now()) return { error: 'Choose a future work date and time in Philippine time.' }
            const day = new Date(date + 'T00:00:00Z')
            if (day.getUTCDay() === 0 || time < '06:00' || time > '18:00') {
              return { error: 'Schedule work Monday to Saturday, between 6:00 AM and 6:00 PM.' }
            }
            const blackout = await tx.bookingBlackoutDate.findUnique({ where: { date: day }, select: { reason: true } })
            if (blackout) return { error: blackout.reason || 'This date is fully booked.' }
            proposedWorkAt = scheduled
          }
          const reviewed = await tx.booking.update({
            where: { id: bookingId },
            data: {
              budget: allocatedBudget, startDate: proposedWorkAt,
              reviewedAt: new Date(Math.max(Date.now(), (current.reviewedAt?.getTime() ?? 0) + 1)),
            },
            include: { client: true, assignedTo: true },
          })
          return { reviewed, revised: current.reviewedAt !== null }
        }, { isolationLevel: 'Serializable' })
        if (!result.reviewed) return res.status(409).json({ error: result.error })
        await notifyBudgetReview(result.reviewed, result.revised)
        return res.json(result.reviewed)
      }

      const assigningTechnician = (action === 'assign' || action === 'add_technician') && Boolean(assignToId)
      const technician = assigningTechnician ? await prisma.user.findFirst({
        where: { id: String(assignToId), role: 'TECH', status: 'ACTIVE' },
        select: { id: true, name: true, email: true, phone: true },
      }) : null
      if (assigningTechnician && !technician) return res.status(400).json({ error: 'Select an active technician.' })

      if (action === 'assign') {
        const booking = await prisma.booking.findUnique({
          where: { id: bookingId },
          select: { assignedToId: true, title: true, description: true, startDate: true, endDate: true, requestedWorkAt: true, reviewedAt: true, status: true }
        })
        if (!booking) return res.status(404).json({ error: 'Booking not found' })

        if (booking.reviewedAt && ['PENDING', 'CANCELLED', 'COMPLETED'].includes(booking.status)) {
          return res.status(409).json({ error: 'This booking is not ready for technician assignment.' })
        }
        const dataToUpdate: any = {}
        if (assignToId) {
          dataToUpdate.assignedToId = booking.assignedToId || assignToId
          dataToUpdate.status = booking.reviewedAt || booking.status === 'IN_PROGRESS' ? 'IN_PROGRESS' : 'ASSIGNED'
        } else {
          dataToUpdate.assignedToId = null
          dataToUpdate.status = 'APPROVED'
        }
        if (startDate && !booking.requestedWorkAt) dataToUpdate.startDate = new Date(startDate)
        if (endDate) dataToUpdate.endDate = new Date(endDate)

        const { b, assigned } = await prisma.$transaction(async tx => {
          const b = await tx.booking.update({
            where: { id: bookingId, status: booking.status },
            data: dataToUpdate,
            include: { client: true, assignedTo: true }
          })

          const project = await tx.project.upsert({
            where: { bookingId },
            update: {
              title: booking.title,
              description: booking.description,
              startDate: dataToUpdate.startDate,
              endDate: dataToUpdate.endDate,
              status: b.status
            },
            create: {
              bookingId,
              title: booking.title,
              description: booking.description,
              startDate: dataToUpdate.startDate || null,
              endDate: dataToUpdate.endDate || null,
              status: b.status
            }
          })

          if (technician) {
            const { count } = await tx.projectAssignment.createMany({
              data: { projectId: project.id, techId: technician.id },
              skipDuplicates: true,
            })
            return { b, assigned: count === 1 }
          }
          await tx.projectAssignment.deleteMany({ where: { projectId: project.id } })
          return { b, assigned: false }
        })
        if (technician && assigned) {
          await Promise.all([
            notifyUser(technician.id, 'ASSIGNMENT', 'New Job Assigned', `You have been assigned to "${b.title}".`, '/technician/jobs'),
            notifyUser(b.clientId, 'BOOKING', 'Technician Assigned', `A technician has been assigned to your booking "${b.title}".`, `/client/dashboard#booking-${b.id}`),
            notifyStaffAssignment(technician, { kind: 'project', title: b.title }),
          ])
        }
        return res.json(b)
      }

      if (action === 'add_technician') {
        if (!technician) return res.status(400).json({ error: 'Technician is required' })
        const booking = await prisma.booking.findUnique({
          where: { id: bookingId },
          select: { assignedToId: true, title: true, description: true, startDate: true, endDate: true, status: true, clientId: true, reviewedAt: true }
        })
        if (!booking) return res.status(404).json({ error: 'Booking not found' })
        if (booking.status === 'COMPLETED' || booking.status === 'CANCELLED') {
          return res.status(400).json({ error: 'Technicians cannot be added to a finished project.' })
        }
        if (booking.reviewedAt && booking.status === 'PENDING') {
          return res.status(409).json({ error: 'The client must accept the booking budget before a technician can be assigned.' })
        }

        const { b, assigned } = await prisma.$transaction(async tx => {
          const b = await tx.booking.update({
            where: { id: bookingId, status: booking.status },
            data: {
              assignedToId: booking.assignedToId || technician.id,
              ...(booking.status === 'PENDING' || booking.status === 'APPROVED' || (booking.status === 'ASSIGNED' && booking.reviewedAt)
                ? { status: booking.reviewedAt ? 'IN_PROGRESS' : 'ASSIGNED' } : {})
            },
            include: { client: true, assignedTo: true }
          })

          const project = await tx.project.upsert({
            where: { bookingId },
            update: { title: booking.title, description: booking.description, status: b.status },
            create: {
              bookingId,
              title: booking.title,
              description: booking.description,
              startDate: booking.startDate || null,
              endDate: booking.endDate || null,
              status: b.status
            }
          })

          const { count } = await tx.projectAssignment.createMany({
            data: { projectId: project.id, techId: technician.id },
            skipDuplicates: true,
          })

          return { b, assigned: count === 1 }
        })
        if (assigned) {
          await Promise.all([
            notifyUser(technician.id, 'ASSIGNMENT', 'Added to Project Team', `You have been added to the project team for "${b.title}".`, '/technician/jobs'),
            notifyUser(b.clientId, 'BOOKING', 'Technician Assigned', `A technician has been assigned to your booking "${b.title}".`, `/client/dashboard#booking-${b.id}`),
            notifyStaffAssignment(technician, { kind: 'project', title: b.title }),
          ])
        }
        return res.json(b)
      }

      if (action === 'decline') {
        const booking = await prisma.booking.findUnique({
          where: { id: bookingId },
          select: { status: true, title: true, clientId: true, client: true, project: { select: { id: true } }, siteVisit: { select: { bookingId: true } } }
        })
        if (!booking) return res.status(404).json({ error: 'Booking not found' })
        if (booking.project || booking.siteVisit || booking.status !== 'PENDING') {
          return res.status(409).json({ error: 'Only pending bookings without a site survey or project can be declined.' })
        }

        const b = await prisma.booking.update({
          where: { id: bookingId, status: 'PENDING', project: { is: null }, siteVisit: { is: null } },
          data: { status: 'CANCELLED' },
          include: { client: true, assignedTo: true }
        })

        if (booking.clientId) {
          await notifyUser(booking.clientId, 'BOOKING', 'Booking Declined', `Your booking "${booking.title}" was declined by our team. Please contact us for details.`, '/client')
          const smsResult = await sendTextbeeSms(
            booking.client?.phone,
            `Elettro Engineering: Your booking "${booking.title}" was rejected after review. Please contact us for more information.`,
          )
          if (!smsResult.ok) console.error('Booking rejection SMS failed', { bookingId, error: smsResult.error })
        }
        return res.json(b)
      }

      if (action === 'update_status') {
        const previous = await prisma.booking.findUnique({
          where: { id: bookingId },
          select: { status: true, budget: true, clientId: true, title: true, project: { select: { id: true } }, siteVisit: { select: { bookingId: true } } }
        })
        if (!previous) return res.status(404).json({ error: 'Booking not found' })
        const adminCancellation = user.role === 'ADMIN' && status === 'CANCELLED' && previous.status !== 'CANCELLED'
        if (adminCancellation && (previous.project || previous.siteVisit)) {
          return res.status(409).json({ error: 'Administrators cannot cancel a site survey or project.' })
        }
        if (previous.status === 'CANCELLED' && status && status !== previous.status) {
          return res.status(409).json({ error: 'This booking has been cancelled.' })
        }

        const budget = req.body.budget === undefined ? undefined : req.body.budget ? Number(req.body.budget) : null
        if (budget != null && (!Number.isFinite(budget) || budget < 0)) {
          return res.status(400).json({ error: 'Enter a valid allocated budget.' })
        }
        const b = await prisma.$transaction(async tx => {
          const updated = await tx.booking.update({
            where: { id: bookingId, status: previous.status, ...(adminCancellation ? { project: { is: null }, siteVisit: { is: null } } : {}) },
            data: { status, budget },
            include: { client: true, assignedTo: true },
          })
          if (previous.status !== updated.status) {
            await tx.project.updateMany({ where: { bookingId }, data: { status: updated.status } })
          }
          return updated
        })

        if (budget != null && budget > 0 && budget !== previous.budget && ['APPROVED', 'ASSIGNED', 'IN_PROGRESS'].includes(b.status)) {
          await notifyBudgetReview(b, true)
        }

        if (b.assignedToId) {
          await notifyUser(b.assignedToId, 'ASSIGNMENT', `Booking status updated to ${status}`, `"${b.title}" is now ${status}.`, '/technician/dashboard')
        }
        if (previous.status !== b.status) {
          await notifyUser(b.clientId, 'BOOKING', 'Booking Status Updated', `Your booking "${b.title}" is now ${b.status}.`, `/client/dashboard#booking-${b.id}`)
        }
        return res.json(b)
      }

      if (action === 'delete_booking') {
        const outcome = await prisma.$transaction(async tx => {
          const booking = await tx.booking.findUnique({
            where: { id: bookingId }, select: { project: { select: { id: true } }, siteVisit: { select: { bookingId: true } } },
          })
          if (!booking) return 'missing'
          if (booking.project) return 'project'
          if (booking.siteVisit) return 'site-survey'
          await tx.technicianActivity.deleteMany({ where: { bookingId } })
          await tx.report.deleteMany({ where: { bookingId } })
          await tx.booking.delete({ where: { id: bookingId, project: { is: null }, siteVisit: { is: null } } })
          return 'deleted'
        }, { isolationLevel: 'Serializable' })
        if (outcome === 'missing') return res.status(404).json({ error: 'Booking not found.' })
        if (outcome === 'project') return res.status(409).json({ error: 'Administrators cannot delete a project.' })
        if (outcome === 'site-survey') return res.status(409).json({ error: 'Administrators cannot delete a site survey booking.' })
        return res.json({ success: true, deletedId: bookingId })
      }

      if (action === 'delete_user') {
        const uid = req.body.userId || userId
        if (!uid) return res.status(400).json({ error: 'User ID is required' })
        await prisma.user.delete({ where: { id: uid } })
        return res.json({ success: true, deletedUserId: uid })
      }

      return res.status(400).json({ error: 'Invalid action' })
    } catch (error: any) {
      if (error.code === 'P2025' || error.code === 'P2034') {
        return res.status(409).json({ error: 'This record changed. Refresh and try again.' })
      }
      console.error('Admin API error:', error)
      return res.status(500).json({ error: error.message || 'Internal server error' })
    }
  }

  return res.status(405).end()
}
