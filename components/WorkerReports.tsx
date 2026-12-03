'use client'

import { useEffect, useState } from 'react'
import type { BookingObj } from '@/components/admin/types'
import SalesLetterhead from '@/components/sales/SalesLetterhead'
import { formatDeliveryTime, riderDeliveryLabel } from '@/lib/rider-delivery-status'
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

type ReportData = { tech: { name: string }; bookings: BookingObj[] } | { rider: { name: string }; orders: Delivery[] }

export default function WorkerReports({ worker }: { worker: 'technician' | 'rider' }) {
  const [data, setData] = useState<ReportData | null>(null)
  const [error, setError] = useState('')
  const title = worker === 'technician' ? 'Job Reports' : 'Delivery Reports'

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch(worker === 'technician' ? '/api/tech' : '/api/rider?view=reports', { cache: 'no-store', signal: controller.signal })
        if (!response.ok) throw new Error('Could not load your reports.')
        setData(await response.json())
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
        body:has(.worker-reports) :is(aside, header, footer):not(.worker-report-heading) { display: none !important; }
        body:has(.worker-reports) main { padding: 0 !important; margin: 0 !important; }
        body:has(.worker-reports) main:not(:has(.worker-reports)) { display: none !important; }
        body:has(.worker-reports) div:has(> main .worker-reports) { margin: 0 !important; padding: 0 !important; }
        .worker-reports :is(h1, h2, h3) { break-after: avoid; }
        .worker-report-entry { break-inside: avoid; }
      }
    `}</style>
    <header className="worker-report-heading flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-slate-950 p-5 text-white print:bg-white print:p-0 print:text-black">
      <div>
        <div className="hidden print:block"><SalesLetterhead /></div>
        <h1 className="text-2xl font-black">{title}</h1>
        {data && <p className="mt-1 text-sm">{'tech' in data ? data.tech.name : data.rider.name}</p>}
      </div>
      <button type="button" onClick={() => void print()} disabled={!data} className="min-h-11 w-full rounded-xl bg-yellow-400 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-50 sm:w-auto print:hidden">
        Print / Save as PDF
      </button>
    </header>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
    {!data && !error && <p role="status">Loading reports...</p>}
    {data && 'bookings' in data && (data.bookings.length ? data.bookings.map(job => (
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
  </div>
}
