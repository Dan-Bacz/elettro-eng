'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import FilterBar from '../../../../components/admin/FilterBar'
import StatusBadge from '../../../../components/admin/StatusBadge'
import EmptyState from '../../../../components/admin/EmptyState'
import type { BookingObj } from '../../../../components/admin/types'
import { formatDate } from '../../../../components/admin/types'
import BookingAvailabilityCalendar from '../../../../components/admin/BookingAvailabilityCalendar'
import DepartmentReportPrint, { DepartmentReportStyles } from '@/components/sales/DepartmentReportPrint'

type Filter = 'PENDING' | 'ALL'

// Bookings are the incoming requests awaiting approval. Once approved they become
// projects (see the Projects section) and no longer appear here.
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'PENDING', label: 'Under Review' },
]

const BOOKINGS_LIST_STATUSES = ['PENDING']
const bookingReference = (id: string) => `ELT-${id.replaceAll('-', '').slice(0, 8).toUpperCase()}`

function readRequestDetails(description?: string | null) {
  const details: Record<string, string> = {}
  const notes: string[] = []
  const labels: Record<string, string> = {
    'Selected offerings': 'offerings',
    'Building type': 'buildingType',
    Location: 'location',
    'Preferred date': 'preferredDate',
    'Preferred time': 'preferredTime',
    Attachment: 'attachment',
  }

  for (const rawLine of (description || '').split(/\r?\n/)) {
    const line = rawLine.trim()
    const separator = line.indexOf(':')
    const label = separator >= 0 ? line.slice(0, separator).trim() : ''
    const value = separator >= 0 ? line.slice(separator + 1).trim() : ''
    const key = labels[label]

    if (key && value) details[key] = value
    else if (label.startsWith('Client ')) continue
    else if (line) notes.push(line)
  }

  return { ...details, notes: notes.join('\n') } as {
    offerings?: string
    buildingType?: string
    location?: string
    preferredDate?: string
    preferredTime?: string
    attachment?: string
    notes: string
  }
}

export default function AdminBookingsPage() {
  const router = useRouter()
  const [bookings, setBookings] = useState<BookingObj[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('ALL')
  const [availabilityOpen, setAvailabilityOpen] = useState(false)
  const [preparingPrint, setPreparingPrint] = useState(false)
  const [printTarget, setPrintTarget] = useState<{ rows: BookingObj[]; preparer: string; filters: string } | null>(null)
  const printDocument = useRef<HTMLElement>(null)

  useEffect(() => {
    const clearPrint = () => setPrintTarget(null)
    window.addEventListener('afterprint', clearPrint)
    return () => window.removeEventListener('afterprint', clearPrint)
  }, [])

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const res = await fetch('/api/dashboard')
        if (!res.ok) {
          if (res.status === 401) { router.push('/admin/login'); return }
          throw new Error('Failed to load bookings')
        }
        const payload = await res.json()
        if (!cancelled) {
          setBookings((payload.bookings || []).filter((b: BookingObj) => !b.project && BOOKINGS_LIST_STATUSES.includes(b.status)))
        }
      } catch (e: any) {
        if (!cancelled) setError(e.message || 'Failed to load bookings')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [router])

  const visible = bookings.filter((b) => {
    const matchesFilter = filter === 'ALL' || b.status === filter
    const q = query.trim().toLowerCase()
    const matchesQuery = [b.title, b.client?.name, bookingReference(b.id)].some(value => (value || '').toLowerCase().includes(q))
    return matchesFilter && matchesQuery
  })

  async function printBookings() {
    const filters = [`${visible.length} ${visible.length === 1 ? 'booking' : 'bookings'}`, filter === 'PENDING' ? 'Under review' : '', query.trim() ? `Search: ${query.trim()}` : ''].filter(Boolean).join(' · ')
    setPreparingPrint(true)
    let preparer = 'Administration'
    try {
      const response = await fetch('/api/auth/me', { cache: 'no-store' })
      if (response.ok) preparer = (await response.json()).user?.name || preparer
    } catch { /* Use the department name if the account is unavailable. */ }
    try {
      flushSync(() => setPrintTarget({ rows: visible, preparer, filters }))
      await printDocument.current?.querySelector('img')?.decode().catch(() => {})
      window.print()
    } finally {
      setPreparingPrint(false)
    }
  }

  return (
    <div className={printTarget ? 'department-report-page' : undefined}>
      <DepartmentReportStyles />
      <div className="reports-print-hidden min-w-0 space-y-5">

        <header className="relative isolate overflow-hidden rounded-[1.75rem] bg-[#101918] p-5 text-white shadow-lg shadow-slate-900/10 sm:p-8">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,#285249,transparent_65%)]" />
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div>
              <span aria-hidden="true" className="mb-4 block h-1 w-10 rounded-full bg-yellow-400" />
              <h1 className="text-4xl font-black tracking-tight sm:text-5xl">Bookings</h1>
              <p className="mt-2 text-sm text-slate-300">Review service requests, confirm site surveys, and send budgets to clients.</p>
            </div>
            <button type="button" onClick={() => setAvailabilityOpen(true)} className="rounded-xl bg-yellow-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300">Manage fully booked dates</button>
          </div>
          {!loading && !error && <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-white/20 pt-5 sm:grid-cols-3">
            {[
              ['Open requests', bookings.length],
              ['Awaiting admin review', bookings.filter(booking => !booking.reviewedAt).length],
              ['Awaiting client decision', bookings.filter(booking => booking.reviewedAt).length],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs font-semibold text-emerald-100">{label}</dt>
                <dd className="mt-1 text-2xl font-black tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>}
        </header>

      {availabilityOpen && <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/60 p-4 sm:p-8"><div className="mx-auto max-w-4xl rounded-[2rem] bg-slate-100 p-4 shadow-2xl sm:p-6"><div className="mb-4 flex items-center justify-between gap-3"><div><p className="text-[10px] font-black uppercase tracking-[.18em] text-cyan-700">Admin schedule controls</p><h2 className="mt-1 text-xl font-black text-slate-950">Fully booked dates</h2></div><button type="button" onClick={() => setAvailabilityOpen(false)} aria-label="Close fully booked dates" className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-xl font-bold text-slate-500 hover:bg-slate-50">×</button></div><BookingAvailabilityCalendar /></div></div>}

      <section aria-label="Client booking requests" className="min-w-0 space-y-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
            <label className="relative block min-w-0 flex-1">
              <span className="sr-only">Search bookings by reference, client, or service</span>
              <svg aria-hidden="true" viewBox="0 0 24 24" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="10.8" cy="10.8" r="6.8" />
                <path d="m16 16 4.5 4.5" />
              </svg>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search reference, client, or service"
                className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-10 text-sm text-slate-800 placeholder:text-slate-400 shadow-sm outline-none transition focus:border-yellow-400 focus:ring-2 focus:ring-yellow-100"
              />
              {query && (
                <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-lg leading-none text-slate-400 hover:text-slate-700">×</button>
              )}
            </label>
            <FilterBar options={FILTERS} value={filter} onChange={(value) => setFilter(value as Filter)} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-4 shadow-sm">
            <div>
              <h2 className="text-sm font-black text-slate-900">Incoming Requests</h2>
              <p className="mt-0.5 text-xs text-slate-500">Client-submitted bookings awaiting review</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="tabular-nums text-xs font-bold text-slate-500">{loading ? '—' : `${visible.length} shown`}</span>
              <button type="button" disabled={loading || preparingPrint || !visible.length} onClick={() => void printBookings()} className="rounded-lg border border-cyan-200 bg-cyan-50 px-3 py-2 text-xs font-bold text-cyan-900 hover:bg-cyan-100 disabled:opacity-50">
                {preparingPrint ? 'Preparing…' : 'Print bookings list'}
              </button>
            </div>
          </div>


          {loading ? (
            <div className="space-y-3" aria-label="Loading bookings">
              {[...Array(3)].map((_, index) => <div key={index} className="h-40 animate-pulse rounded-xl border border-slate-200 bg-white" />)}
            </div>
          ) : error ? (
            <EmptyState icon="⚠️" title={error} message="Try refreshing the page." />
          ) : visible.length === 0 ? (
            <EmptyState
              icon="🧾"
              title={bookings.length === 0 ? 'No client bookings yet' : 'No bookings match your search'}
              message={bookings.length === 0 ? 'Client booking requests will appear here when submitted.' : 'Try another client name or service.'}
            />
          ) : (
            <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full table-fixed text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th scope="col" className="px-3 py-3 lg:w-[30%] lg:px-4">Booking</th>
                    <th scope="col" className="hidden w-[22%] px-3 py-3 lg:table-cell">Client</th>
                    <th scope="col" className="hidden w-[20%] px-3 py-3 lg:table-cell">Preferred schedule</th>
                    <th scope="col" className="hidden w-[14%] px-3 py-3 lg:table-cell">Status</th>
                    <th scope="col" className="w-[5.5rem] px-2 py-3 text-right lg:w-[14%] lg:px-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visible.map(booking => {
                    const details = readRequestDetails(booking.description)
                    const displayStatus = booking.status === 'PENDING' && booking.reviewedAt ? 'AWAITING_CLIENT' : booking.status
                    const preferredDate = details.preferredDate || (booking.startDate ? formatDate(booking.startDate) : 'Not set')
                    return (
                      <tr key={booking.id} className="align-top hover:bg-slate-50">
                        <th scope="row" className="px-3 py-3 font-normal lg:px-4">
                          <span className="block text-xs font-semibold text-cyan-800">{bookingReference(booking.id)}</span>
                          <span className="mt-1 block font-bold text-slate-900 [overflow-wrap:anywhere]">{booking.title}</span>
                          <span className="mt-1 block text-xs text-slate-600">Submitted {formatDate(booking.createdAt)}</span>
                          <span className="mt-2 block text-xs text-slate-700 [overflow-wrap:anywhere] lg:hidden">{booking.client?.name || 'Client'} · {preferredDate}{details.preferredTime ? ` · ${details.preferredTime}` : ''}</span>
                          <span className="mt-2 inline-block lg:hidden"><StatusBadge status={displayStatus} /></span>
                        </th>
                        <td className="hidden px-3 py-3 text-slate-700 [overflow-wrap:anywhere] lg:table-cell">{booking.client?.name || 'Client'}</td>
                        <td className="hidden px-3 py-3 text-slate-700 [overflow-wrap:anywhere] lg:table-cell">{preferredDate}{details.preferredTime && <span className="block text-xs">{details.preferredTime}</span>}</td>
                        <td className="hidden px-3 py-3 lg:table-cell"><StatusBadge status={displayStatus} /></td>
                        <td className="px-2 py-3 text-right lg:px-3">
                          <Link href={`/admin/bookings/${booking.id}`} aria-label={`View details for ${bookingReference(booking.id)}`} className="inline-flex rounded-lg border border-cyan-200 bg-cyan-50 px-3 py-2 text-xs font-bold text-cyan-900 hover:bg-cyan-100">View<span className="ml-1 hidden xl:inline">details</span></Link>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
      </section>
      </div>
      {printTarget && (
        <section ref={printDocument} className="hidden print:block">
          <DepartmentReportPrint
            title="Bookings Register"
            preparedBy={{ name: printTarget.preparer, role: 'ADMIN' }}
            period={{ startDate: '', endDate: '' }}
            filterNote={printTarget.filters}
          />
          <div className="report-table mt-5">
            <table>
              <colgroup>
                <col style={{ width: '33%' }} />
                <col style={{ width: '20%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '19%' }} />
                <col style={{ width: '14%' }} />
              </colgroup>
              <thead><tr>{['Booking / Service', 'Client', 'Submitted', 'Preferred schedule', 'Status'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
              <tbody>{printTarget.rows.map(booking => {
                const details = readRequestDetails(booking.description)
                return (
                  <tr key={booking.id}>
                    <td><strong>{booking.title}</strong><br />{bookingReference(booking.id)}{details.location && <><br />{details.location}</>}</td>
                    <td>{booking.client?.name || 'Client'}</td>
                    <td>{formatDate(booking.createdAt)}</td>
                    <td>{details.preferredDate || (booking.startDate ? formatDate(booking.startDate) : 'Not set')}{details.preferredTime && <><br />{details.preferredTime}</>}</td>
                    <td>{booking.status === 'PENDING' ? (booking.reviewedAt ? 'Awaiting client decision' : 'Under review') : booking.status.replaceAll('_', ' ')}</td>
                  </tr>
                )
              })}</tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
