import { sendStaffAssignmentEmail } from './email'
import { sendTextbeeSms } from './textbee'

type Worker = { id: string; name: string; email: string; phone: string | null }
type Assignment =
  | { kind: 'project'; title: string }
  | { kind: 'site-visit'; title: string; when: string }
  | { kind: 'delivery'; reference: string; trackingNumber: string }

function assignmentContent(assignment: Assignment) {
  if (assignment.kind === 'site-visit') {
    const title = assignment.title.trim().replace(/\s+/g, ' ')
    return {
      subject: 'Elettro site visit assignment',
      appSection: 'Site Visits',
      message: `You are assigned to the site visit for "${title}" on ${assignment.when} (Philippine time).`,
      sms: `Elettro: Site visit for "${title.slice(0, 55)}" on ${assignment.when} PHT. Open Site Visits in the Elettro app.`,
    }
  }
  const project = assignment.kind === 'project'
  const subject = project ? 'New Elettro project assignment' : 'New Elettro delivery assignment'
  const appSection = project ? 'My Jobs' : 'My Deliveries'
  const message = project
    ? `You have been assigned to the project “${assignment.title}”.`
    : `You have been assigned to deliver order ${assignment.reference}. Tracking number: ${assignment.trackingNumber}.`
  const sms = project
    ? `Elettro: New project assignment: ${assignment.title.trim().replace(/\s+/g, ' ').slice(0, 55)}. Open My Jobs in the Elettro app.`
    : `Elettro: New delivery for ${assignment.reference}. Tracking: ${assignment.trackingNumber}. Open My Deliveries in the Elettro app.`

  return { subject, appSection, message, sms }
}

export async function notifyStaffAssignment(worker: Worker, assignment: Assignment) {
  const { subject, appSection, message, sms } = assignmentContent(assignment)
  const [emailResult, smsResult] = await Promise.allSettled([
    sendStaffAssignmentEmail({ name: worker.name, email: worker.email, subject, message, appSection }),
    sendTextbeeSms(worker.phone, sms),
  ])
  if (emailResult.status === 'rejected') console.error('Assignment email failed', { staffId: worker.id, kind: assignment.kind })
  if (smsResult.status === 'rejected' || !smsResult.value.ok) console.error('Assignment SMS failed', { staffId: worker.id, kind: assignment.kind })
}
