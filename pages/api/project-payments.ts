import type { NextApiRequest, NextApiResponse } from 'next'
import { getSessionUser, getTokenFromRequest } from '@/lib/auth'
import { requireVerifiedClient } from '@/lib/client-auth'
import { requireActiveRole } from '@/lib/department-auth'
import { prisma } from '@/lib/prisma'

const METHODS = ['CASH', 'GCASH', 'BANK_TRANSFER', 'OTHER'] as const
const PAYMENT_SELECT = {
  id: true,
  amount: true,
  type: true,
  method: true,
  reference: true,
  note: true,
  status: true,
  receivedAt: true,
  createdAt: true,
  technicianId: true,
  technician: { select: { id: true, name: true } },
  client: { select: { id: true, name: true } },
} as const

type Actor = { id: string; name: string; role: string }

const roundPeso = (value: number) => Math.round(value * 100) / 100

async function resolveActor(req: NextApiRequest, res: NextApiResponse): Promise<Actor | null> {
  const session = await getSessionUser(getTokenFromRequest(req))
  if (session?.role === 'CLIENT') {
    const client = await requireVerifiedClient(req, res)
    return client ? { id: client.id, name: client.name, role: 'CLIENT' } : null
  }
  return requireActiveRole(req, res, ['ADMIN', 'TECH'])
}

function projectTeam(project: { assignments: { techId: string }[]; booking: { assignedToId: string | null } }) {
  const ids = new Set(project.assignments.map(assignment => assignment.techId))
  if (project.booking.assignedToId) ids.add(project.booking.assignedToId)
  return ids
}

async function loadProject(bookingId: string) {
  return prisma.project.findUnique({
    where: { bookingId },
    select: {
      id: true,
      title: true,
      assignments: { select: { techId: true, tech: { select: { id: true, name: true } } } },
      booking: { select: { id: true, clientId: true, assignedToId: true, budget: true, assignedTo: { select: { id: true, name: true } } } },
    },
  })
}

function canView(actor: Actor, project: NonNullable<Awaited<ReturnType<typeof loadProject>>>) {
  if (actor.role === 'ADMIN') return true
  if (actor.role === 'CLIENT') return project.booking.clientId === actor.id
  return projectTeam(project).has(actor.id)
}

async function notifyAdmins(title: string, message: string, bookingId: string) {
  const admins = await prisma.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true } })
  if (!admins.length) return
  await prisma.notification.createMany({
    data: admins.map(admin => ({ userId: admin.id, type: 'PROJECT_PAYMENT', title, message, link: `/admin/projects/${bookingId}` })),
  })
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (!['GET', 'POST', 'PATCH'].includes(req.method || '')) {
    res.setHeader('Allow', 'GET, POST, PATCH')
    return res.status(405).json({ error: 'Method not allowed.' })
  }

  const actor = await resolveActor(req, res)
  if (!actor) return

  if (req.method === 'PATCH') {
    if (actor.role !== 'TECH') return res.status(403).json({ error: 'Only the receiving technician can confirm a payment.' })
    const paymentId = typeof req.body?.paymentId === 'string' ? req.body.paymentId : ''
    if (!paymentId) return res.status(400).json({ error: 'Select a payment to confirm.' })

    const payment = await prisma.projectPayment.findFirst({
      where: { id: paymentId, technicianId: actor.id },
      select: { id: true, status: true, amount: true, type: true, clientId: true, client: { select: { name: true } }, project: { select: { title: true, bookingId: true } } },
    })
    if (!payment) return res.status(404).json({ error: 'Payment not found.' })
    if (payment.status === 'RECEIVED') return res.status(409).json({ error: 'This payment is already marked as received.' })

    const updated = await prisma.projectPayment.updateMany({
      where: { id: payment.id, technicianId: actor.id, status: 'PENDING' },
      data: { status: 'RECEIVED', receivedAt: new Date() },
    })
    if (!updated.count) return res.status(409).json({ error: 'This payment changed. Refresh and try again.' })

    const amountText = `PHP ${payment.amount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    const kind = payment.type === 'FULL' ? 'full' : 'partial'
    try {
      await Promise.all([
        notifyAdmins(
          'Client payment received',
          `${actor.name} confirmed receiving a ${kind} payment of ${amountText} from ${payment.client.name} for "${payment.project.title}".`,
          payment.project.bookingId,
        ),
        prisma.notification.create({
          data: {
            userId: payment.clientId,
            type: 'PROJECT_PAYMENT',
            title: 'Payment confirmed',
            message: `${actor.name} confirmed receiving your ${kind} payment of ${amountText} for "${payment.project.title}".`,
            link: '/client/bookings',
          },
        }),
      ])
    } catch (error) {
      console.error('Failed to send payment received notifications', error)
    }
    return res.status(200).json({ ok: true })
  }

  const bookingId = String((req.method === 'GET' ? req.query.bookingId : req.body?.bookingId) || '').trim()
  if (!bookingId) return res.status(400).json({ error: 'Select a project.' })
  const project = await loadProject(bookingId)
  if (!project || !canView(actor, project)) return res.status(404).json({ error: 'Project not found.' })

  const teamIds = projectTeam(project)
  const team = [
    ...project.assignments.map(assignment => assignment.tech),
    ...(project.booking.assignedTo && !project.assignments.some(a => a.techId === project.booking.assignedToId) ? [project.booking.assignedTo] : []),
  ]

  if (req.method === 'GET') {
    const payments = await prisma.projectPayment.findMany({
      where: { projectId: project.id, ...(actor.role === 'TECH' ? { technicianId: actor.id } : {}) },
      orderBy: { createdAt: 'desc' },
      select: PAYMENT_SELECT,
    })
    const totals = await prisma.projectPayment.groupBy({ by: ['status'], where: { projectId: project.id }, _sum: { amount: true } })
    const received = roundPeso(totals.find(t => t.status === 'RECEIVED')?._sum.amount ?? 0)
    const pending = roundPeso(totals.find(t => t.status === 'PENDING')?._sum.amount ?? 0)
    const budget = project.booking.budget
    return res.status(200).json({
      payments,
      team,
      summary: { budget, received, pending, balance: budget != null ? roundPeso(Math.max(0, budget - received - pending)) : null },
    })
  }

  if (actor.role !== 'CLIENT') return res.status(403).json({ error: 'Only the client can record a payment.' })
  const technicianId = String(req.body?.technicianId || '')
  const type = req.body?.type === 'FULL' ? 'FULL' : req.body?.type === 'PARTIAL' ? 'PARTIAL' : null
  const method = METHODS.includes(req.body?.method) ? req.body.method as typeof METHODS[number] : null
  const reference = typeof req.body?.reference === 'string' ? req.body.reference.trim().slice(0, 80) || null : null
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 300) || null : null
  const requestedAmount = Number(req.body?.amount)

  if (!teamIds.has(technicianId)) return res.status(400).json({ error: 'Choose a technician assigned to this project.' })
  if (!type || !method) return res.status(400).json({ error: 'Choose a payment type and method.' })

  try {
    const payment = await prisma.$transaction(async (tx) => {
      const paid = await tx.projectPayment.aggregate({ where: { projectId: project.id }, _sum: { amount: true } })
      const budget = project.booking.budget
      const balance = budget != null ? roundPeso(budget - (paid._sum.amount ?? 0)) : null
      if (balance != null && balance <= 0) throw new PaymentError('This project is already fully paid.')

      let amount = roundPeso(requestedAmount)
      if (type === 'FULL' && balance != null) amount = balance
      if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) throw new PaymentError('Enter a valid payment amount.')
      if (balance != null && amount > balance) throw new PaymentError(`The amount cannot exceed the remaining balance of PHP ${balance.toFixed(2)}.`)
      if (type === 'PARTIAL' && balance != null && amount === balance) throw new PaymentError('This amount settles the balance. Choose full payment instead.')

      return tx.projectPayment.create({
        data: { projectId: project.id, clientId: actor.id, technicianId, amount, type, method, reference, note },
        select: PAYMENT_SELECT,
      })
    }, { isolationLevel: 'Serializable' })

    try {
      await prisma.notification.create({
        data: {
          userId: technicianId,
          type: 'PROJECT_PAYMENT',
          title: 'Confirm client payment',
          message: `${actor.name} recorded a ${type === 'FULL' ? 'full' : 'partial'} payment of PHP ${payment.amount.toFixed(2)} to you for "${project.title}". Mark it as received once you have it.`,
          link: '/technician/jobs',
        },
      })
    } catch (error) {
      console.error('Failed to notify technician of payment', error)
    }
    return res.status(201).json({ payment })
  } catch (error) {
    if (error instanceof PaymentError) return res.status(400).json({ error: error.message })
    if ((error as { code?: string }).code === 'P2034') return res.status(409).json({ error: 'Another payment was just recorded. Refresh and try again.' })
    console.error('Recording project payment failed', error)
    return res.status(500).json({ error: 'Could not record the payment. Please try again.' })
  }
}

class PaymentError extends Error {}
