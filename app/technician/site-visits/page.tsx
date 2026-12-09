'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import SiteVisitAudit, { type SiteVisitRecord } from '@/components/admin/SiteVisitAudit'
import { ArrowRightIcon, CalendarIcon } from '@/components/admin/icons'

const visitDate = new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Manila',
})

type VisitView = 'in-progress' | 'submitted'

export default function TechnicianSiteVisitsPage() {
  const [visits, setVisits] = useState<SiteVisitRecord[] | null>(null)
  const [error, setError] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [visitView, setVisitView] = useState<VisitView>('in-progress')
  const selected = visits?.find(visit => visit.bookingId === selectedId)
  const visibleVisits = useMemo(() => visits?.filter(visit => visitView === 'submitted' ? Boolean(visit.submittedAt) : !visit.submittedAt) ?? [], [visits, visitView])
  const inProgressCount = visits?.filter(visit => !visit.submittedAt).length ?? 0
  const submittedCount = visits?.filter(visit => Boolean(visit.submittedAt)).length ?? 0
  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/site-visits', { cache: 'no-store' })
      if (!response.ok) throw new Error('Could not load assigned site visits.')
      setVisits((await response.json()).visits)
      setError('')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not load assigned site visits.')
    }
  }, [])
  useEffect(() => { void load() }, [load])

  return <div className="mx-auto w-full min-w-0 max-w-5xl space-y-4 sm:space-y-5">
    <header className="rounded-3xl bg-gradient-to-br from-slate-950 to-slate-800 px-4 py-5 text-white shadow-sm sm:px-7">
      {selected && <button type="button" onClick={() => setSelectedId(null)} className="mb-3 min-h-11 rounded-lg border border-white/30 px-3 py-2 text-sm font-semibold hover:bg-white/10">Back to site visits</button>}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-black tracking-tight sm:text-3xl">{selected ? 'Site Visit Details' : 'Assigned Site Visits'}</h1>
        {selected && <Link href="/technician/inventory" className="inline-flex min-h-11 items-center rounded-xl bg-white/10 px-3 py-2 text-sm font-semibold hover:bg-white/20">Material prices</Link>}
      </div>
    </header>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}
    {!visits && !error && <p role="status" className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">Loading site visits...</p>}
    {visits?.length === 0 && <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">No site visits are assigned to you.</p>}
    {selected ? <SiteVisitAudit key={selected.bookingId} visit={selected} onSaved={load} /> : Boolean(visits?.length) && (
      <>
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div>
          <h2 className="text-sm font-black text-slate-900">Site visit list</h2>
          <p className="mt-1 text-xs text-slate-500">Separate visits still being worked on from submitted audits.</p>
        </div>
        <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Site visit status filter">
          <button type="button" role="tab" aria-selected={visitView === 'in-progress'} onClick={() => setVisitView('in-progress')} className={`rounded-lg px-3 py-2 text-xs font-black transition-colors ${visitView === 'in-progress' ? 'bg-slate-950 text-yellow-300 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
            In Progress ({inProgressCount})
          </button>
          <button type="button" role="tab" aria-selected={visitView === 'submitted'} onClick={() => setVisitView('submitted')} className={`rounded-lg px-3 py-2 text-xs font-black transition-colors ${visitView === 'submitted' ? 'bg-emerald-700 text-white shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
            Audit Submitted ({submittedCount})
          </button>
        </div>
      </div>
      {visibleVisits.length === 0 ? <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">{visitView === 'submitted' ? 'No audits have been submitted yet.' : 'No site visits are currently in progress.'}</p> : (
      <ul className="space-y-3 sm:space-y-0 sm:divide-y sm:divide-slate-100 sm:rounded-2xl sm:border sm:border-slate-200 sm:bg-white sm:shadow-sm">
        {visibleVisits.map(visit => {
          const status = visit.submittedAt ? 'Audit submitted' : visit.booking.status === 'PENDING' ? 'Assigned' : 'Closed'
          const date = visit.scheduledAt ?? visit.requestedAt
          return <li key={visit.bookingId} className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:flex sm:items-center sm:gap-4 sm:rounded-none sm:border-0 sm:px-5 sm:py-4 sm:shadow-none">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-900">
              <CalendarIcon className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="[overflow-wrap:anywhere] font-bold text-slate-900">{visit.booking.title}</h2>
              <p className="mt-1 [overflow-wrap:anywhere] text-sm text-slate-600">{visit.booking.client.name}</p>
              <time dateTime={date} className="mt-1 block text-xs text-slate-600">{visit.scheduledAt ? 'Scheduled' : 'Requested'} {visitDate.format(new Date(date))} (PH time)</time>
            </div>
            <div className="col-span-2 flex flex-col items-start gap-2 border-t border-slate-100 pt-3 sm:shrink-0 sm:flex-row sm:items-center sm:border-0 sm:pt-0">
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${visit.submittedAt ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>{status}</span>
              <button type="button" aria-label={`View ${visit.booking.title}`} onClick={() => setSelectedId(visit.bookingId)} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 sm:w-auto px-3 py-2 text-sm font-bold text-white hover:bg-slate-700">
                View <ArrowRightIcon className="size-4" />
              </button>
            </div>
          </li>
        })}
      </ul>
      )}
      </>
    )}
  </div>
}
