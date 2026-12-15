'use client'

import { useEffect, useState } from 'react'
import type { BookingObj } from '@/components/admin/types'
import type { SiteVisitRecord } from '@/components/admin/SiteVisitAudit'
import SalesLetterhead from '@/components/sales/SalesLetterhead'
import { formatDeliveryTime, riderDeliveryLabel } from '@/lib/rider-delivery-status'
import { formatPeso } from '@/components/client/store/storeUtils'
import { readReportPhotos } from '@/lib/report-photos'

type Delivery = {
  id: string
  reference: string
  clientName: string
  trackingNumber: string
  deliveryStatus: string
  proofOfDelivery?: { deliveredAt: string; recipientName?: string; notes?: string; imageUrl: string }
  deliveryHistories: { id: string; status: string; notes?: string; createdAt: string }[]
}

type TechnicianReportData = { tech: { name: string }; bookings: BookingObj[]; siteVisits: SiteVisitRecord[] }
type ReportData = TechnicianReportData | { rider: { name: string }; orders: Delivery[] }

function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[character] || character))
}

function readableWorkDone(value: string | null | undefined): string {
  if (!value) return ''
  try {
    const parsed = JSON.parse(value) as { summary?: unknown; checklist?: { text?: unknown; checked?: boolean }[] }
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.checklist)) {
      const summary = typeof parsed.summary === 'string' ? parsed.summary.trim() : ''
      const checklist = parsed.checklist
        .filter(item => String(item?.text ?? '').trim())
        .map(item => `${item.checked ? '✓' : '○'} ${String(item.text).trim()}`)
      return [summary, ...checklist].filter(Boolean).join('\n')
    }
  } catch {
    // Older reports contain ordinary text rather than structured checklist JSON.
  }
  return value
}

function reportFieldsHtml(report: { workDone?: string | null; issues?: string | null; nextWork?: string | null }): string {
  return [['Work done', readableWorkDone(report.workDone)], ['Issues', report.issues], ['Next steps', report.nextWork]]
    .filter(([, value]) => value)
    .map(([label, value]) => `<p><strong>${escapeHtml(label)}</strong> ${escapeHtml(value)}</p>`)
    .join('')
}

function printDocument(title: string, content: string, preparedBy = 'ELETTRO Engineering Enterprises', preparedRole = 'TECHNICIAN') {
  const printWindow = window.open('', '_blank', 'width=900,height=700')
  if (!printWindow) return false
  printWindow.document.write(`<!doctype html><html><head><title>${escapeHtml(title)}</title><style>@page{size:Letter;margin:12mm 12mm 22mm}body{font:14px Arial,sans-serif;color:#0f172a;margin:36px;line-height:1.5}h1{font-size:25px;margin:0 0 4px}h2{font-size:18px;margin:24px 0 8px;border-bottom:2px solid #0f172a;padding-bottom:6px}h3{font-size:15px;margin:18px 0 4px}p{margin:5px 0;white-space:pre-wrap;overflow-wrap:anywhere}.meta{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:18px 0;padding:14px;background:#f1f5f9;border-radius:10px}.card{border:1px solid #cbd5e1;border-radius:12px;padding:14px;margin:12px 0;break-inside:avoid}.label{font-size:10px;text-transform:uppercase;letter-spacing:.12em;color:#64748b;font-weight:bold}.photo{width:150px;height:110px;object-fit:contain;border:1px solid #cbd5e1;border-radius:8px;margin:4px}button{padding:9px 14px;border:0;border-radius:7px;background:#facc15;font-weight:bold}.prepared-by{position:fixed!important;right:0!important;bottom:0!important;left:0!important;z-index:10;background:white;border-top:1px solid #555;padding:2mm 0 2mm;text-align:right;font-size:11px}@media print{button{display:none}.card{break-inside:avoid}}</style></head><body><button onclick="window.print()">Print</button>${content}<footer class="prepared-by"><strong>Prepared by</strong> ${escapeHtml(preparedBy)} — ${escapeHtml(preparedRole)}</footer></body></html>`)
  printWindow.document.close()
  printWindow.focus()
  window.setTimeout(() => {
    try { printWindow.print() } catch { /* The print button remains available in the generated window. */ }
  }, 250)
  return true
}

function downloadDocument(title: string, content: string) {
  const blob = new Blob([`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>body{font:14px Arial,sans-serif;color:#0f172a;margin:36px;line-height:1.5}h1{font-size:25px}h2{border-bottom:2px solid #0f172a;padding-bottom:6px}.card{border:1px solid #cbd5e1;border-radius:12px;padding:14px;margin:12px 0}.meta{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:14px;background:#f1f5f9}.photo{width:150px;height:110px;object-fit:contain;border:1px solid #cbd5e1}</style></head><body>${content}</body></html>`], { type: 'text/html' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.html`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

function reportHtml(job: BookingObj): string {
  const reports = (job.reports || []).map(report => `<article class="card"><h3>${escapeHtml(formatDeliveryTime(report.createdAt))}${report.progress != null ? ` · ${report.progress}% complete` : ''}</h3><p class="label">${escapeHtml(report.author?.name || 'Technician report')}</p><p>${escapeHtml(report.content)}</p>${reportFieldsHtml(report)}<div>${reportsPhotos(report.photoUrls)}</div></article>`).join('')
  return `<h1>Completed Job Report</h1><p class="label">ELETTRO Engineering Enterprises</p><div class="meta"><p><strong>Project</strong><br>${escapeHtml(job.title)}</p><p><strong>Client</strong><br>${escapeHtml(job.client?.name || 'Client')}</p><p><strong>Status</strong><br>Completed</p><p><strong>Budget</strong><br>${job.budget != null ? escapeHtml(formatPeso(job.budget, 2)) : 'Not set'}</p><p><strong>Schedule</strong><br>${escapeHtml(job.startDate || 'Not set')} to ${escapeHtml(job.endDate || 'Not set')}</p></div><h2>Project details</h2><p>${escapeHtml(job.description || 'No project description.')}</p><h2>Progress reports</h2>${reports || '<p>No progress reports submitted.</p>'}`
}

function reportsPhotos(photoUrls: string | null | undefined): string {
  return readReportPhotos(photoUrls).map(url => `<img class="photo" src="${escapeHtml(url)}" alt="Job progress photo">`).join('')
}

function siteVisitHtml(visit: SiteVisitRecord): string {
  return `<h1>Completed Site Visit Audit</h1><p class="label">ELETTRO Engineering Enterprises</p><div class="meta"><p><strong>Project</strong><br>${escapeHtml(visit.booking.title)}</p><p><strong>Client</strong><br>${escapeHtml(visit.booking.client.name)}</p><p><strong>Technician</strong><br>${escapeHtml(visit.technician?.name || 'Technician')}</p><p><strong>Submitted</strong><br>${escapeHtml(visit.submittedAt)}</p><p><strong>Scheduled</strong><br>${escapeHtml(visit.scheduledAt || 'Not scheduled')}</p><p><strong>Phone</strong><br>${escapeHtml(visit.booking.client.phone || 'Not provided')}</p></div><h2>Findings</h2><p>${escapeHtml(visit.findings || 'No findings recorded.')}</p><h2>Materials</h2><p>${escapeHtml(visit.materials || 'No materials recorded.')}</p><h2>Work to be completed</h2><ul>${visit.tasks.map(task => `<li>${escapeHtml(task)}</li>`).join('')}</ul><h2>Project description</h2><p>${escapeHtml(visit.booking.description || 'No description.')}</p>`
}

function TechnicianCompletedReports({ data }: { data: TechnicianReportData }) {
  const [selectedJob, setSelectedJob] = useState<BookingObj | null>(null)
  const [selectedVisit, setSelectedVisit] = useState<SiteVisitRecord | null>(null)
  const completedJobs = data.bookings.filter(job => job.status === 'COMPLETED')
  const completedVisits = data.siteVisits.filter(visit => Boolean(visit.submittedAt))

  function printList(title: string, content: string) {
    printDocument(title, content, data.tech.name, 'TECHNICIAN')
  }

  return <section className="space-y-5">
    <div className="grid gap-4 md:grid-cols-2">
      <div className="rounded-2xl border border-cyan-100 bg-gradient-to-br from-cyan-50 to-white p-5 shadow-sm">
        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-cyan-700">Completed jobs</p>
        <p className="mt-2 text-3xl font-black text-slate-950">{completedJobs.length}</p>
        <p className="mt-1 text-xs text-slate-500">Finished projects and submitted progress details.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" disabled={!completedJobs.length} onClick={() => printList('completed-jobs', `<h1>Completed Jobs</h1><p class="label">${escapeHtml(data.tech.name)} · ELETTRO Engineering Enterprises</p>${completedJobs.map(reportHtml).join('')}`)} className="rounded-xl bg-slate-950 px-3 py-2 text-xs font-black text-white disabled:opacity-40">Print list</button>
          <button type="button" disabled={!completedJobs.length} onClick={() => downloadDocument('completed-jobs', `<h1>Completed Jobs</h1><p>${escapeHtml(data.tech.name)}</p>${completedJobs.map(reportHtml).join('')}`)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-black text-slate-700 disabled:opacity-40">Download</button>
        </div>
      </div>
      <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50 to-white p-5 shadow-sm">
        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-emerald-700">Completed site visits</p>
        <p className="mt-2 text-3xl font-black text-slate-950">{completedVisits.length}</p>
        <p className="mt-1 text-xs text-slate-500">Audits submitted after site assessment.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" disabled={!completedVisits.length} onClick={() => printList('completed-site-visits', `<h1>Completed Site Visit Audits</h1><p class="label">${escapeHtml(data.tech.name)} · ELETTRO Engineering Enterprises</p>${completedVisits.map(siteVisitHtml).join('')}`)} className="rounded-xl bg-emerald-700 px-3 py-2 text-xs font-black text-white disabled:opacity-40">Print list</button>
          <button type="button" disabled={!completedVisits.length} onClick={() => downloadDocument('completed-site-visits', `<h1>Completed Site Visit Audits</h1><p>${escapeHtml(data.tech.name)}</p>${completedVisits.map(siteVisitHtml).join('')}`)} className="rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-black text-emerald-800 disabled:opacity-40">Download</button>
        </div>
      </div>
    </div>

    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-center justify-between gap-3"><div><p className="text-[10px] font-black uppercase tracking-[0.18em] text-cyan-700">Project archive</p><h2 className="mt-1 text-lg font-black text-slate-950">Completed jobs</h2></div><span className="rounded-full bg-cyan-50 px-3 py-1 text-xs font-black text-cyan-800">{completedJobs.length} records</span></div>
      <div className="mt-4 space-y-3">{completedJobs.length ? completedJobs.map(job => <article key={job.id} className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><h3 className="break-words text-sm font-black text-slate-900">{job.title}</h3><p className="mt-1 text-xs text-slate-500">{job.client?.name || 'Client'} · {job.reports?.length || 0} report(s)</p></div><button type="button" onClick={() => setSelectedJob(job)} className="rounded-xl bg-slate-950 px-3 py-2 text-xs font-black text-white hover:bg-cyan-800">View details</button></article>) : <p className="py-5 text-center text-sm text-slate-500">No completed jobs yet.</p>}</div>
    </section>

    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-center justify-between gap-3"><div><p className="text-[10px] font-black uppercase tracking-[0.18em] text-emerald-700">Audit archive</p><h2 className="mt-1 text-lg font-black text-slate-950">Completed site visits</h2></div><span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-black text-emerald-800">{completedVisits.length} records</span></div>
      <div className="mt-4 space-y-3">{completedVisits.length ? completedVisits.map(visit => <article key={visit.bookingId} className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><h3 className="break-words text-sm font-black text-slate-900">{visit.booking.title}</h3><p className="mt-1 text-xs text-slate-500">{visit.booking.client.name} · Submitted {formatDeliveryTime(visit.submittedAt || visit.requestedAt)}</p></div><button type="button" onClick={() => setSelectedVisit(visit)} className="rounded-xl bg-emerald-700 px-3 py-2 text-xs font-black text-white hover:bg-emerald-800">View details</button></article>) : <p className="py-5 text-center text-sm text-slate-500">No completed site visit audits yet.</p>}</div>
    </section>

    {(selectedJob || selectedVisit) && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Completed report details"><div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white shadow-2xl"><div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-slate-950 px-5 py-4 text-white"><div><p className="text-[10px] font-black uppercase tracking-[0.18em] text-cyan-300">Completed record</p><h2 className="mt-1 text-lg font-black">{selectedJob ? selectedJob.title : selectedVisit?.booking.title}</h2></div><button type="button" onClick={() => { setSelectedJob(null); setSelectedVisit(null) }} className="rounded-xl border border-white/20 px-3 py-2 text-xs font-bold hover:bg-white/10">Close</button></div><div className="space-y-4 p-5"><div className="rounded-2xl bg-slate-50 p-4 text-sm">{selectedJob ? <><p><strong>Client:</strong> {selectedJob.client?.name || 'Client'}</p><p><strong>Status:</strong> Completed</p><p><strong>Reports:</strong> {selectedJob.reports?.length || 0}</p></> : <><p><strong>Client:</strong> {selectedVisit?.booking.client.name}</p><p><strong>Status:</strong> Audit submitted</p><p><strong>Submitted:</strong> {selectedVisit?.submittedAt && formatDeliveryTime(selectedVisit.submittedAt)}</p></>}</div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => printDocument(selectedJob ? 'completed-job' : 'completed-site-visit', selectedJob ? reportHtml(selectedJob) : siteVisitHtml(selectedVisit!))} className="rounded-xl bg-yellow-400 px-4 py-2 text-xs font-black text-slate-950">Print details</button><button type="button" onClick={() => downloadDocument(selectedJob ? 'completed-job' : 'completed-site-visit', selectedJob ? reportHtml(selectedJob) : siteVisitHtml(selectedVisit!))} className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-black text-slate-700">Download details</button></div>{selectedJob ? <div className="space-y-3">{selectedJob.reports?.map(report => <article key={report.id} className="rounded-2xl border border-slate-200 p-4"><p className="text-xs font-black text-slate-500">{formatDeliveryTime(report.createdAt)}{report.progress != null && ` · ${report.progress}% complete`}</p><p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">{report.content}</p>{report.workDone && <p className="mt-2 whitespace-pre-wrap text-xs text-slate-600"><strong>Work done:</strong> {readableWorkDone(report.workDone)}</p>}{report.issues && <p className="mt-2 whitespace-pre-wrap text-xs text-slate-600"><strong>Issues:</strong> {report.issues}</p>}{report.nextWork && <p className="mt-2 whitespace-pre-wrap text-xs text-slate-600"><strong>Next steps:</strong> {report.nextWork}</p>}</article>)}</div> : <div className="space-y-3"><article className="rounded-2xl border border-slate-200 p-4"><h3 className="font-black text-slate-900">Findings</h3><p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{selectedVisit?.findings || 'No findings recorded.'}</p></article><article className="rounded-2xl border border-slate-200 p-4"><h3 className="font-black text-slate-900">Materials</h3><p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{selectedVisit?.materials || 'No materials recorded.'}</p><h3 className="mt-4 font-black text-slate-900">Work items</h3><ul className="mt-2 list-disc pl-5 text-sm text-slate-700">{selectedVisit?.tasks.map(task => <li key={task}>{task}</li>)}</ul></article></div>}</div></div></div>}
  </section>
}

export default function WorkerReports({ worker }: { worker: 'technician' | 'rider' }) {
  const [data, setData] = useState<ReportData | null>(null)
  const [error, setError] = useState('')
  const title = worker === 'technician' ? 'Job Reports' : 'Delivery Reports'

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        if (worker === 'technician') {
          const [jobsResponse, visitsResponse] = await Promise.all([
            fetch('/api/tech', { cache: 'no-store', signal: controller.signal }),
            fetch('/api/site-visits', { cache: 'no-store', signal: controller.signal }),
          ])
          if (!jobsResponse.ok || !visitsResponse.ok) throw new Error('Could not load your reports.')
          const jobs = await jobsResponse.json()
          const visits = await visitsResponse.json()
          setData({ ...jobs, siteVisits: Array.isArray(visits.visits) ? visits.visits : [] })
        } else {
          const response = await fetch('/api/rider?view=reports', { cache: 'no-store', signal: controller.signal })
          if (!response.ok) throw new Error('Could not load your reports.')
          setData(await response.json())
        }
      } catch {
        if (!controller.signal.aborted) setError('Could not load your reports. Refresh to try again.')
      }
    }
    void load()
    return () => controller.abort()
  }, [worker])

  async function print() {
    await Promise.all(Array.from(document.querySelectorAll<HTMLImageElement>('.worker-reports img'), image => image.decode().catch(() => {})))
    if (navigator.userAgent.includes('ElettroAndroid/')) {
      location.href = 'elettro://print-report'
      return
    }
    window.print()
  }

  return <div className="worker-reports mx-auto max-w-5xl space-y-4">
    <style jsx global>{`
      @media print {
        body:has(.worker-reports) { background: white; }
        @page { size: Letter; margin: 12mm 12mm 22mm; }
        body:has(.worker-reports) :is(aside, header, footer):not(.worker-report-heading):not(.worker-print-prepared-by) { display: none !important; }
        body:has(.worker-reports) main { padding: 0 !important; margin: 0 !important; }
        body:has(.worker-reports) main:not(:has(.worker-reports)) { display: none !important; }
        body:has(.worker-reports) div:has(> main .worker-reports) { margin: 0 !important; padding: 0 !important; }
        .worker-reports :is(h1, h2, h3) { break-after: avoid; }
        .worker-report-entry { break-inside: avoid; }
        .worker-print-prepared-by { position: fixed !important; right: 0 !important; bottom: 0 !important; left: 0 !important; z-index: 10; background: white; border-top: 1px solid #555; padding: 2mm 0 2mm; text-align: right; font-size: 8pt; }
      }
    `}</style>
    <header className="worker-report-heading flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-slate-950 p-5 text-white print:bg-white print:p-0 print:text-black">
      <div>
        <div className="hidden print:block"><SalesLetterhead /></div>
        <h1 className="text-2xl font-black">{title}</h1>
        {data && <p className="mt-1 text-sm">{'tech' in data ? data.tech.name : data.rider.name}</p>}
      </div>
      {worker === 'rider' && <button type="button" onClick={() => void print()} disabled={!data} className="min-h-11 w-full rounded-xl bg-yellow-400 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-50 sm:w-auto print:hidden">
        Print / Save as PDF
      </button>}
    </header>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
    {!data && !error && <p role="status">Loading reports...</p>}
    {data && 'bookings' in data && worker === 'technician' && <TechnicianCompletedReports data={data} />}
    {data && 'bookings' in data && worker === 'rider' && (data.bookings.length ? data.bookings.map(job => (
      <section key={job.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="break-words text-lg font-bold text-slate-950">{job.title}</h2>
        <p className="text-sm text-slate-600">{job.status.replaceAll('_', ' ')}</p>
        {!job.reports?.length && <p className="text-sm text-slate-600">No progress reports submitted.</p>}
        {job.reports?.map(report => (
          <article key={report.id} className="worker-report-entry space-y-2 border-t border-slate-200 pt-3 text-sm">
            <h3 className="font-bold">{formatDeliveryTime(report.createdAt)}{report.progress != null && ` · ${report.progress}% complete`}</h3>
            {report.author?.name && <p className="text-slate-600">{report.author.name}</p>}
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{report.content}</p>
            {[['Work done', report.workDone], ['Issues', report.issues], ['Next steps', report.nextWork]].map(([label, value]) => value && (
              <p key={label} className="whitespace-pre-wrap [overflow-wrap:anywhere]"><strong>{label}</strong> {value}</p>
            ))}
            <div className="flex flex-wrap gap-2">
              {readReportPhotos(report.photoUrls).map(url => <img key={url} src={url} alt="Job progress" className="h-28 w-36 rounded-lg object-contain" />)}
            </div>
          </article>
        ))}
      </section>
    )) : <p>No jobs assigned.</p>)}
    {data && 'orders' in data && (data.orders.length ? data.orders.map(order => (
      <section key={order.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="break-words text-lg font-bold text-slate-950">{order.reference} · {order.clientName}</h2>
        <p className="text-sm text-slate-600">{order.trackingNumber} · {riderDeliveryLabel(order.deliveryStatus)}</p>
        {order.proofOfDelivery && <div className="worker-report-entry space-y-2 border-t border-slate-200 pt-3 text-sm">
          <h3 className="font-bold">Proof of delivery</h3>
          <p>{formatDeliveryTime(order.proofOfDelivery.deliveredAt)}</p>
          {order.proofOfDelivery.recipientName && <p>Received by {order.proofOfDelivery.recipientName}</p>}
          {order.proofOfDelivery.notes && <p className="[overflow-wrap:anywhere]">{order.proofOfDelivery.notes}</p>}
          <img src={order.proofOfDelivery.imageUrl} alt="Proof of delivery" className="h-32 w-44 rounded-lg object-contain" />
        </div>}
        {order.deliveryHistories.map(entry => <div key={entry.id} className="worker-report-entry border-t border-slate-200 pt-3 text-sm">
          <h3 className="font-bold">{riderDeliveryLabel(entry.status)} · {formatDeliveryTime(entry.createdAt)}</h3>
          {entry.notes && <p className="mt-1 [overflow-wrap:anywhere]">{entry.notes}</p>}
        </div>)}
      </section>
    )) : <p>No deliveries assigned.</p>)}
    {data && <footer className="worker-print-prepared-by"><strong>Prepared by</strong> {'tech' in data ? data.tech.name : data.rider.name} — {'tech' in data ? 'TECHNICIAN' : 'RIDER'}</footer>}
  </div>
}
