'use client'
import { formatBookingDate, formatManilaSchedule } from '@/lib/site-visit'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import StatusBadge from '../../../../../components/admin/StatusBadge'
import { formatDate, formatDateTime } from '../../../../../components/admin/types'
import type { BookingObj, UserObj } from '../../../../../components/admin/types'
import { formatPeso } from '@/components/client/store/storeUtils'
import ProjectProgressReports from '@/components/admin/ProjectProgressReports'
import MaterialUsageEvidence from '@/components/MaterialUsageEvidence'
import ProjectPaymentsPanel from '@/components/ProjectPaymentsPanel'
import DepartmentReportPrint, { DepartmentReportStyles } from '@/components/sales/DepartmentReportPrint'

const STEPS = [
  { status: 'APPROVED', label: 'Ready for assignment' },
  { status: 'IN_PROGRESS', label: 'In progress' },
  { status: 'COMPLETED', label: 'Completed' },
]

export default function AdminProjectDetailPage() {
  const params = useParams<{ id: string }>()
  const bookingId = params?.id ?? ''
  const [booking, setBooking] = useState<(BookingObj & {
    siteVisit?: {
      requestedAt: string
      scheduledAt: string | null
      submittedAt: string | null
      technician: { name: string } | null
      findings: string | null
      materials: string | null
      tasks: string[]
    } | null
  }) | null>(null)
  const [techs, setTechs] = useState<UserObj[]>([])
  const [techId, setTechId] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [preparedBy, setPreparedBy] = useState<string | null>(null)
  const [preparingPrint, setPreparingPrint] = useState(false)
  const [printWarning, setPrintWarning] = useState('')
  const printDocument = useRef<HTMLElement>(null)

  useEffect(() => {
    const clearPrint = () => setPreparedBy(null)
    window.addEventListener('afterprint', clearPrint)
    return () => window.removeEventListener('afterprint', clearPrint)
  }, [])

  async function printProject() {
    setPreparingPrint(true)
    setPrintWarning('')
    let officer = 'Administration'
    try {
      const response = await fetch('/api/auth/me', { cache: 'no-store' })
      if (response.ok) officer = (await response.json()).user?.name || officer
    } catch { /* Use the department name when the account name is unavailable. */ }

    try {
      flushSync(() => setPreparedBy(officer))
      const images = Array.from(printDocument.current?.querySelectorAll('img') ?? [])
      const results = await Promise.allSettled(images.map(image => image.decode()))
      if (results.some(result => result.status === 'rejected')) {
        setPrintWarning('Some print images could not be loaded. Check the report photos before sharing the printout.')
      }
      window.print()
    } finally {
      setPreparingPrint(false)
    }
  }

  async function load() {
    try {
      const [bRes, tRes] = await Promise.all([
        fetch(`/api/bookings/${encodeURIComponent(bookingId)}?reportPhotoLinks=1`, { cache: 'no-store' }),
        fetch('/api/users?role=TECH'),
      ])
      if (!bRes.ok) throw new Error('Failed to load project')
      const b = await bRes.json()
      setBooking(b)
      setError('')
      if (tRes.ok) {
        const t = await tRes.json()
        setTechs(t.users || [])
      }
    } catch (e: any) {
      setError(e.message || 'Failed to load project')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingId])

  async function post(action: string, body: Record<string, unknown> = {}) {
    setBusy(true)
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, bookingId, ...body }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Action failed')
      await load()
    } catch (e: any) {
      setError(e.message || 'Action failed')
    } finally {
      setBusy(false)
    }
  }

  async function handleTeamAdd() {
    if (!techId) return
    if (teamLocked) {
      await post('add_technician', { assignToId: techId })
    } else {
      await post('assign', { assignToId: techId })
    }
  }

  if (loading) return <div className="h-72 animate-pulse rounded-2xl bg-slate-200/70" />

  if (!booking) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
        <p className="font-semibold text-slate-900">{error || 'Project not found'}</p>
        <Link href="/admin/projects" className="mt-3 inline-block text-sm font-bold text-cyan-800 underline">Back to projects</Link>
      </div>
    )
  }

  const teamMembers = booking.project?.assignments || []
  const teamLocked = teamMembers.length > 0
  const reports = booking.reports ?? []
  const activity = booking.technicianActivities ?? []
  const reportedProgress = reports.find(report => report.progress != null)?.progress
  const progress = booking.status === 'COMPLETED' ? 100 : reportedProgress != null && reportedProgress > 0 ? Math.min(100, reportedProgress) : null
  const currentStepIndex = STEPS.findIndex(step => step.status === (booking.status === 'ASSIGNED' ? 'IN_PROGRESS' : booking.status))
  const projectReference = (booking.project?.id || booking.id).slice(0, 8).toUpperCase()
  const materialUsages = ((booking as BookingObj & { materialUsages?: {
    id: string
    materialName?: string | null
    quantity: number
    unit?: string | null
    note?: string | null
    createdAt: string
    inventoryItem?: { name?: string; unit?: string | null }
    tech?: { name?: string }
  }[] }).materialUsages ?? [])
  const projectStartDate = booking.project?.startDate || null
  const projectEndDate = booking.project?.endDate || null
  const audit = booking.siteVisit
  const directChecklist = !!booking.directWorkItems?.length && (
    <section className="mt-4 border-t border-slate-200 pt-4">
      <h3 className="text-sm font-bold">Client work checklist</h3>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">{booking.directWorkItems.map(item => <li key={item} className="break-words">{item}</li>)}</ol>
    </section>
  )
  const auditDetails = audit && (
    <>
      <dl className="mt-4 grid gap-4 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4 [&_dd]:mt-1 [&_dd]:text-slate-700">
        <div><dt className="font-bold">Requested visit</dt><dd>{formatManilaSchedule(audit.requestedAt)}</dd></div>
        {audit.scheduledAt && <div><dt className="font-bold">Scheduled visit</dt><dd>{formatManilaSchedule(audit.scheduledAt)}</dd></div>}
        {audit.technician && <div><dt className="font-bold">Visit technician</dt><dd>{audit.technician.name}</dd></div>}
        {audit.submittedAt && <div><dt className="font-bold">Audit submitted</dt><dd>{formatManilaSchedule(audit.submittedAt)}</dd></div>}
      </dl>
      {audit.findings && <><h3 className="mt-5 border-t border-slate-200 pt-4 text-sm font-bold">Findings and scope</h3><p className="whitespace-pre-wrap break-words text-sm">{audit.findings}</p></>}
      {audit.materials && <><h3 className="mt-4 text-sm font-bold">Materials and estimated quantities</h3><p className="whitespace-pre-wrap break-words text-sm">{audit.materials}</p></>}
      {!!audit.tasks.length && <><h3 className="mt-4 text-sm font-bold">Work checklist</h3><ol className="list-decimal space-y-1 pl-5 text-sm">{audit.tasks.map((task, index) => <li key={index} className="break-words">{task}</li>)}</ol></>}
    </>
  )
  const details = [
    ['Client', booking.client?.name || 'Unspecified'],
    ['Lead technician', booking.assignedTo?.name || 'Unassigned'],
    ['Project started', formatDateTime(projectStartDate)],
    ...(booking.preferredProjectStartDate ? [['Preferred project start date', formatBookingDate(booking.preferredProjectStartDate)]] : []),
    ['Project completed', formatDateTime(projectEndDate)],
    ['Budget', booking.budget != null ? formatPeso(booking.budget, 2) : 'Unspecified'],
  ]

  return (
    <div className={preparedBy ? 'department-report-page project-details-print-page' : undefined}>
      <DepartmentReportStyles />
      <style jsx global>{`
        @media print {
          .project-details-print-page .project-print-document { margin: 0 !important; }
          .project-print-document section { margin-top: 5mm; }
          .project-print-document h2 { margin-bottom: 2mm; font-size: 12pt; font-weight: 700; break-after: avoid; }
          .project-print-document .project-print-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 2mm 5mm; }
          .project-print-document .project-print-meta > div { break-inside: avoid; overflow-wrap: anywhere; }
          .project-print-document .project-print-meta dt { font-weight: 700; }
          .project-print-document .project-reports { border: 0; }
          .project-print-document .project-reports > div:first-child,
          .project-print-document .project-reports article { padding: 2mm 0; }
          .project-print-document .project-reports :is(header, h4, dt) { break-after: avoid; }
          .project-print-document .project-reports :is(header, dl, span) { background: white; color: #111; }
          .project-print-document .project-reports article > * + * { margin-top: 2mm; }
          .project-print-photos figure { display: inline-block; width: 49%; margin: 0 1% 2mm 0; vertical-align: top; break-inside: avoid; }
          .project-print-photos img { width: 100%; height: 52mm; object-fit: contain; }
          .project-print-photos figcaption { text-align: center; font-size: 8pt; }
        }
      `}</style>
      <div className="reports-print-hidden mx-auto max-w-7xl space-y-6">
        <Link href="/admin/projects" className="inline-flex items-center gap-2 text-sm font-bold text-emerald-900 underline decoration-slate-300 underline-offset-4 hover:decoration-emerald-700"><span aria-hidden>&larr;</span> All projects</Link>
        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {printWarning && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{printWarning}</p>}

        <header className="relative isolate overflow-hidden rounded-[1.75rem] bg-[#101918] p-5 text-white shadow-lg shadow-slate-900/10 sm:p-8">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,#285249,transparent_65%)]" />
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div className="min-w-0 max-w-2xl">
              <p className="text-xs font-bold tracking-wide text-yellow-300">Project #{projectReference}</p>
              <h1 className="mt-2 break-words text-3xl font-black tracking-tight sm:text-5xl">{booking.title}</h1>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <StatusBadge status={booking.status} />
                <p className="text-xs text-slate-300">Created {formatDate(booking.createdAt)}</p>
              </div>
            </div>
            <button type="button" onClick={() => void printProject()} disabled={busy || preparingPrint} className="rounded-xl bg-yellow-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-50">{preparingPrint ? 'Preparing...' : 'Print project details'}</button>
          </div>
          <div className="mt-6 grid gap-5 border-t border-white/20 pt-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
            {currentStepIndex >= 0 && (
              <ol aria-label="Project stages" className="grid grid-cols-3 gap-3 sm:gap-5">
                {STEPS.map(({ status, label }, index) => (
                  <li key={status} aria-current={index === currentStepIndex ? 'step' : undefined} className={`border-t-2 pt-2 text-xs font-bold sm:text-sm ${index <= currentStepIndex ? 'border-yellow-400 text-white' : 'border-white/20 text-slate-300'}`}>
                    {label}
                  </li>
                ))}
              </ol>
            )}
            <div className="lg:col-start-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-semibold text-slate-200">Reported progress</span>
                <span className="font-bold tabular-nums text-yellow-300">{progress === null ? 'Awaiting progress' : `${progress}%`}</span>
              </div>
              {progress !== null && <progress aria-label="Project progress" className="mt-2 h-2 w-full accent-yellow-400" value={progress} max={100} />}
            </div>
          </div>
        </header>

        <nav aria-label="Project sections" className="flex flex-wrap gap-x-5 gap-y-3 border-b border-slate-200 px-1 pb-4 text-sm font-bold text-emerald-900">
          {[
            ['project-overview', 'Overview'],
            ...(auditDetails || directChecklist ? [['project-scope', auditDetails ? 'Site-visit audit' : 'Work checklist']] : []),
            ['project-team', 'Team'],
            ['project-payments', 'Client payments'],
            ['progress-reports', 'Progress reports'],
            ['project-materials', 'Materials'],
            ['project-activity', 'Activity log'],
          ].map(([id, label]) => <a key={id} href={'#' + id} className="underline decoration-slate-300 underline-offset-4 hover:decoration-emerald-700">{label}</a>)}
        </nav>

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_19rem]">
          <div className="min-w-0 space-y-6">
            <section id="project-overview" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <h2 className="text-xl font-black tracking-tight text-slate-950">Project overview</h2>
              <dl className="mt-4 grid gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-3">
                {details.map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-xs font-semibold text-slate-600">{label}</dt>
                    <dd className="mt-1 break-words text-sm font-bold text-slate-950">{value}</dd>
                  </div>
                ))}
              </dl>
              {booking.description && <details className="mt-4 rounded-xl border border-slate-200 p-4">
                <summary className="cursor-pointer text-sm font-bold text-emerald-900">Original booking details</summary>
                <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700">{booking.description}</p>
              </details>}
            </section>
            <ProjectPaymentsPanel id="project-payments" bookingId={booking.id} viewer="ADMIN" />
          </div>
        <aside className="min-w-0">
          <section id="project-team" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-xl font-black tracking-tight text-slate-950">Project team</h2>
            {!teamMembers.length && !booking.assignedTo && <p className="mt-2 text-sm text-slate-600">No technicians assigned yet.</p>}
            {!teamMembers.length && booking.assignedTo && <p className="mt-2 text-sm font-medium text-slate-800">{booking.assignedTo.name} · Lead</p>}
            <ul className="mt-3 space-y-2">
              {teamMembers.map(member => (
                <li key={member.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-800">
                  <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cyan-100 text-xs font-bold text-cyan-950">{member.tech?.name?.charAt(0) || '?'}</span>
                  <span className="break-words font-semibold">{member.tech?.name || 'Technician'}{member.techId === booking.assignedToId && <span className="ml-2 text-xs text-cyan-800">Lead</span>}</span>
                </li>
              ))}
            </ul>
            {!['COMPLETED', 'CANCELLED'].includes(booking.status) && (
              <div className="mt-4 space-y-2">
                <label htmlFor="project-technician" className="text-xs font-bold text-slate-700">Technician</label>
                <select id="project-technician" value={techId} onChange={event => setTechId(event.target.value)} className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                  <option value="">Select technician</option>
                  {techs.filter(tech => !teamMembers.some(member => member.techId === tech.id)).map(tech => <option key={tech.id} value={tech.id}>{tech.name}</option>)}
                </select>
                <button type="button" onClick={handleTeamAdd} disabled={busy || !techId} className="w-full rounded-lg bg-slate-950 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{teamLocked ? 'Add technician' : 'Assign technician'}</button>
              </div>
            )}
          </section>
        </aside>
        </div>

        <div className="min-w-0 space-y-6">

            {(auditDetails || directChecklist) && <section id="project-scope" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              {auditDetails && <><h2 className="text-xl font-black tracking-tight text-slate-950">Site-visit audit</h2>{auditDetails}</>}
              {directChecklist}
            </section>}

            <ProjectProgressReports reports={reports} />

          <section id="project-materials" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-lg font-bold text-slate-950">Material usage</h2>
            {!materialUsages.length && <p className="mt-3 text-sm text-slate-600">No material usage recorded.</p>}
            <ul className="mt-2 divide-y divide-slate-100">
              {materialUsages.map(usage => (
                <li key={usage.id} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="break-words font-bold text-slate-900">{usage.inventoryItem?.name || usage.materialName || 'Material'}</p>
                    <p className="mt-1 break-words text-xs text-slate-600">{usage.tech?.name || 'Technician'} · {formatDateTime(usage.createdAt)}{usage.note ? ` · ${usage.note}` : ''}</p>
                    {usage.materialName && <MaterialUsageEvidence usageId={usage.id} />}
                  </div>
                  <span className="shrink-0 rounded-full bg-cyan-50 px-2.5 py-1 text-xs font-semibold text-cyan-900">{usage.quantity} {usage.unit || usage.inventoryItem?.unit || 'pcs'}</span>
                </li>
              ))}
            </ul>
          </section>

          <section id="project-activity" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-lg font-bold text-slate-950">Activity log</h2>
            {!activity.length && <p className="mt-3 text-sm text-slate-600">No activity recorded yet.</p>}
            <ul className="mt-3 space-y-3">
              {activity.map(entry => (
                <li key={entry.id} className="border-l-2 border-cyan-200 pl-3">
                  <p className="whitespace-pre-wrap break-words text-sm text-slate-800">{entry.message}</p>
                  <p className="mt-1 text-xs text-slate-600">{entry.tech?.name || 'Technician'} · {formatDateTime(entry.createdAt)}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
      {preparedBy && (
        <section ref={printDocument} className="project-print-document hidden print:block">
          <DepartmentReportPrint
            title="Project Details Report"
            preparedBy={{ name: preparedBy, role: 'ADMIN' }}
            period={{ startDate: '', endDate: '' }}
            filterNote={`Project #${projectReference}`}
          />
          <section>
            <h2 className="break-words">{booking.title}</h2>
            <dl className="project-print-meta">
              {[...details, ['Status', booking.status.replaceAll('_', ' ')], ['Progress', progress === null ? 'Awaiting progress' : `${progress}%`], ['Created', formatDate(booking.createdAt)], ['Project team', teamMembers.map(member => member.tech?.name || 'Technician').join(', ') || booking.assignedTo?.name || 'Unassigned']].map(([label, value]) => (
                <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
              ))}
            </dl>
            {booking.description && <p className="mt-3 whitespace-pre-wrap break-words">{booking.description}</p>}
          </section>
          {auditDetails && <section className="project-print-section"><h2>Site-visit audit</h2>{auditDetails}</section>}
          {directChecklist}
          <ProjectProgressReports reports={reports} forPrint />
          {!!materialUsages.length && <section>
            <h2>Material usage</h2>
            <div className="report-table"><table>
              <thead><tr>{['Material', 'Quantity', 'Recorded by', 'Note'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
              <tbody>{materialUsages.map(usage => <tr key={usage.id}>
                <td>{usage.inventoryItem?.name || usage.materialName || 'Material'}</td>
                <td>{usage.quantity} {usage.unit || usage.inventoryItem?.unit || 'pcs'}</td>
                <td>{usage.tech?.name || 'Technician'}<br />{formatDateTime(usage.createdAt)}</td>
                <td>{usage.note || '—'}</td>
              </tr>)}</tbody>
            </table></div>
          </section>}
          {!!activity.length && <section>
            <h2>Activity log</h2>
            <div className="report-table"><table>
              <thead><tr>{['Date', 'Technician', 'Activity'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
              <tbody>{activity.map(entry => <tr key={entry.id}><td>{formatDateTime(entry.createdAt)}</td><td>{entry.tech?.name || 'Technician'}</td><td>{entry.message}</td></tr>)}</tbody>
            </table></div>
          </section>}
        </section>
      )}
    </div>
  )
}
