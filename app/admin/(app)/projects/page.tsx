'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import DepartmentReportPrint, { DepartmentReportStyles } from '@/components/sales/DepartmentReportPrint'
import PageHeader from '../../../../components/admin/PageHeader'
import SearchBar from '../../../../components/admin/SearchBar'
import EmptyState from '../../../../components/admin/EmptyState'
import ConfirmDialog from '../../../../components/admin/ConfirmDialog'
import { formatDate, statusProgress, STATUS_COLORS } from '../../../../components/admin/types'
import type { BookingStatusValue } from '../../../../components/admin/types'
import {
  HammerIcon,
  SearchIcon,
  CalendarIcon,
  CheckCircleIcon,
  ClockIcon,
  PauseIcon,
  FlagIcon,
  UsersIcon,
} from '../../../../components/admin/icons'

// A project row as returned by /api/dashboard (prisma.project.findMany with
// booking + assignments included). Everything rendered below comes from these
// real database records.
type ProjectRow = {
  id: string
  bookingId: string
  title: string
  description?: string | null
  status: BookingStatusValue
  startDate?: string | null
  endDate?: string | null
  createdAt?: string
  updatedAt?: string
  booking?: {
    id: string
    title?: string
    status?: BookingStatusValue
    startDate?: string | null
    endDate?: string | null
    budget?: number | null
    reports?: { progress?: number | null; createdAt?: string }[]
    client?: { id: string; name: string; email: string } | null
  } | null
  assignments?: { id: string; techId: string; tech?: { id: string; name: string } | null }[]
}

// Project statuses come straight from the BookingStatus enum in prisma/schema.prisma.
const PROJECT_STATUSES: BookingStatusValue[] = ['APPROVED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']

const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
}

type Filter = BookingStatusValue | 'ALL'

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'ALL', label: 'All Statuses' },
  ...PROJECT_STATUSES.map((s) => ({ value: s as Filter, label: STATUS_LABEL[s] })),
]

// Mirrors classifyService() in pages/api/dashboard.ts, which is the app's
// existing definition of a booking's service type (derived from the real title).
function classifyService(title: string): string {
  const t = (title || '').toLowerCase()
  if (t.includes('install')) return 'Installation'
  if (t.includes('mainten')) return 'Maintenance'
  if (t.includes('inspect')) return 'Inspection'
  if (t.includes('repair') || t.includes('fault') || t.includes('outage') || t.includes('short circuit')) return 'Repair'
  return 'Other'
}

const PAGE_SIZE = 8

// Real progress: the latest progress reported by the technician (Report.progress).
// Falls back to the same status-derived value the rest of the admin UI uses.
function projectProgress(p: ProjectRow): number {
  const latestReport = p.booking?.reports?.[0]
  if (latestReport?.progress != null) {
    return Math.min(100, Math.max(0, Number(latestReport.progress) || 0))
  }
  return statusProgress(p.status)
}

function StatusPill({ status }: { status: string }) {
  const color = STATUS_COLORS[status] || STATUS_COLORS.PENDING
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${color}`}>
      {STATUS_LABEL[status] || status}
    </span>
  )
}

export default function AdminProjectsPage() {
  const router = useRouter()
  const [projects, setProjects] = useState<ProjectRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('ALL')
  const [page, setPage] = useState(1)
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<ProjectRow | null>(null)
  const [printTarget, setPrintTarget] = useState<{ rows: ProjectRow[]; preparedBy: string; filters: string } | null>(null)
  const [preparingPrint, setPreparingPrint] = useState(false)
  const printDocument = useRef<HTMLElement>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const clearPrint = () => setPrintTarget(null)
    window.addEventListener('afterprint', clearPrint)
    return () => window.removeEventListener('afterprint', clearPrint)
  }, [])

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard')
      if (!res.ok) {
        if (res.status === 401) {
          router.push('/admin/login')
          return
        }
        throw new Error('Failed to load projects')
      }
      const payload = await res.json()
      setProjects((payload.projects || []) as ProjectRow[])
    } catch (e: any) {
      setError(e.message || 'Failed to load projects')
    } finally {
      setLoading(false)
    }
  }, [router])

  useEffect(() => {
    load()
  }, [load])

  // Close the row action menu on any outside click.
  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpenMenu(null)
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  // Real counts, derived from the loaded project records.
  const counts = useMemo(() => {
    const base: Record<string, number> = { total: projects.length, APPROVED: 0, ASSIGNED: 0, IN_PROGRESS: 0, COMPLETED: 0, CANCELLED: 0 }
    for (const p of projects) {
      if (base[p.status] != null) base[p.status] += 1
    }
    return base
  }, [projects])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return projects.filter((p) => {
      const matchesStatus = filter === 'ALL' || p.status === filter
      if (!matchesStatus) return false
      if (!q) return true
      const client = p.booking?.client?.name || ''
      const shortId = p.id.slice(0, 8)
      return (
        p.title.toLowerCase().includes(q) ||
        client.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        shortId.toLowerCase().includes(q) ||
        p.bookingId.toLowerCase().includes(q) ||
        shortId.toLowerCase().startsWith(q)
      )
    })
  }, [projects, query, filter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  async function printProjects() {
    const rows = filtered
    const filters = [
      `${rows.length} ${rows.length === 1 ? 'project' : 'projects'}`,
      filter === 'ALL' ? 'All statuses' : STATUS_LABEL[filter],
      query.trim() ? `Search: ${query.trim()}` : '',
    ].filter(Boolean).join(' · ')
    setPreparingPrint(true)
    let preparedBy = 'Administration'
    try {
      const response = await fetch('/api/auth/me', { cache: 'no-store' })
      if (response.ok) {
        const { user } = await response.json()
        if (user?.name) preparedBy = user.name
      }
    } catch { /* The department name is used if the account name is unavailable. */ }

    try {
      flushSync(() => setPrintTarget({ rows, preparedBy, filters }))
      await printDocument.current?.querySelector('img')?.decode().catch(() => {})
      window.print()
    } finally {
      setPreparingPrint(false)
    }
  }

  useEffect(() => {
    setPage(1)
  }, [query, filter])

  // /api/admin is the existing project endpoint. Admin may only change status
  // while the booking is APPROVED and no technicians are assigned, so the UI
  // hides the control in every other state.
  const statusEditable = (p: ProjectRow) =>
    p.status === 'APPROVED' && (p.assignments || []).length === 0

  async function runAction(action: string, row: ProjectRow, extra: Record<string, unknown> = {}) {
    setBusyId(row.id)
    setActionError('')
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, bookingId: row.bookingId, ...extra }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Action failed')
      setOpenMenu(null)
      await load()
    } catch (e: any) {
      setActionError(e.message || 'Action failed')
      setOpenMenu(null)
    } finally {
      setBusyId(null)
    }
  }

  const analytics = useMemo(() => {
    const total = projects.length
    const progressValues = projects.map(projectProgress)
    const average = total
      ? Math.round(progressValues.reduce((sum, value) => sum + value, 0) / total)
      : 0
    const reported = projects.filter((project) => project.booking?.reports?.[0]?.progress != null).length
    const active = counts.ASSIGNED + counts.IN_PROGRESS
    const completionRate = total ? Math.round((counts.COMPLETED / total) * 100) : 0
    const bands = [
      { label: '0–25%', count: progressValues.filter((value) => value <= 25).length, color: 'from-slate-400 to-slate-500' },
      { label: '26–50%', count: progressValues.filter((value) => value > 25 && value <= 50).length, color: 'from-cyan-400 to-cyan-600' },
      { label: '51–75%', count: progressValues.filter((value) => value > 50 && value <= 75).length, color: 'from-amber-400 to-orange-500' },
      { label: '76–100%', count: progressValues.filter((value) => value > 75).length, color: 'from-emerald-400 to-teal-600' },
    ]
    return { average, reported, active, completionRate, bands }
  }, [projects, counts])

  return (
    <div className={printTarget ? 'department-report-page' : undefined}>
      <DepartmentReportStyles />
      <div className="reports-print-hidden space-y-6">
      <PageHeader
        icon={<HammerIcon className="h-5 w-5" />}
        title="Projects"
        subtitle="Manage and track all electrical projects from booking to completion."
      />

      {actionError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-600">
          ⚠ {actionError}
          <button onClick={() => setActionError('')} className="ml-3 font-black text-red-500 hover:underline">Dismiss</button>
        </div>
      )}

      <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-slate-950 via-[#122a34] to-[#08717d] p-6 text-white shadow-[0_28px_60px_-30px_rgba(15,23,42,0.8)] sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-cyan-300/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full bg-yellow-300/10 blur-3xl" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <span className="inline-flex items-center rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[10px] font-black uppercase tracking-[0.2em] text-cyan-100">
              Technician-reported progress
            </span>
            <h2 className="mt-4 text-3xl font-black tracking-tight sm:text-4xl">Project command center</h2>
            <p className="mt-3 max-w-xl text-sm leading-6 text-slate-200">
              Track delivery health at a glance. Progress is sourced from the latest report submitted by the assigned technician, keeping project analytics grounded in field updates.
            </p>
          </div>
        </div>
        <div className="relative mt-8 flex flex-wrap gap-x-8 gap-y-3 border-t border-white/15 pt-4 text-xs text-slate-300">
          <span><strong className="text-white">{analytics.reported}</strong> of {projects.length} projects reporting</span>
          <span><strong className="text-white">{analytics.average}%</strong> average progress</span>
          <span><strong className="text-white">{counts.COMPLETED}</strong> completed</span>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {[
          { label: 'Average Progress', value: `${analytics.average}%`, note: 'Latest field updates', icon: <ClockIcon className="h-5 w-5" />, accent: 'from-cyan-400 to-blue-600' },
          { label: 'Technician Reports', value: analytics.reported, note: `of ${projects.length} projects`, icon: <FlagIcon className="h-5 w-5" />, accent: 'from-violet-400 to-indigo-600' },
          { label: 'Active Projects', value: analytics.active, note: 'Assigned + in progress', icon: <HammerIcon className="h-5 w-5" />, accent: 'from-amber-300 to-orange-600' },
          { label: 'Completion Rate', value: `${analytics.completionRate}%`, note: 'Projects completed', icon: <CheckCircleIcon className="h-5 w-5" />, accent: 'from-emerald-400 to-teal-600' },
        ].map((card) => (
          <div key={card.label} className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_18px_35px_-22px_rgba(15,23,42,0.7)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_24px_40px_-20px_rgba(15,23,42,0.45)]">
            <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${card.accent}`} />
            <div className="absolute -right-8 -top-8 h-24 w-24 rounded-full bg-slate-100 transition group-hover:scale-125" />
            <div className="relative flex items-start justify-between">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-400">{card.label}</p>
                <p className="mt-3 text-3xl font-black tracking-tight text-slate-900">{card.value}</p>
                <p className="mt-1 text-[11px] font-medium text-slate-500">{card.note}</p>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-950 text-white shadow-lg">{card.icon}</span>
            </div>
          </div>
        ))}
      </div>

      <section className="grid gap-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:grid-cols-[1fr_260px]">
        <div>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.16em] text-cyan-700">Delivery pulse</p>
              <h3 className="mt-1 text-lg font-black text-slate-900">Progress distribution</h3>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-[10px] font-bold text-slate-500">{projects.length} total</span>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {analytics.bands.map((band) => {
              const width = analytics.reported || projects.length ? Math.round((band.count / Math.max(projects.length, 1)) * 100) : 0
              return (
                <div key={band.label} className="rounded-xl bg-slate-50 p-3">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                    <span>{band.label}</span><span>{band.count}</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
                    <div className={`h-full rounded-full bg-gradient-to-r ${band.color}`} style={{ width: `${width}%` }} />
                  </div>
                </div>
              )
            })}
          </div>
        </div>
        <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-700 p-5 text-white shadow-inner">
          <p className="text-[10px] font-black uppercase tracking-[0.16em] text-cyan-200">Signal quality</p>
          <div className="mt-5 flex items-end gap-2"><span className="text-4xl font-black">{projects.length ? Math.round((analytics.reported / projects.length) * 100) : 0}%</span><span className="pb-1 text-xs text-slate-300">coverage</span></div>
          <p className="mt-2 text-xs leading-5 text-slate-300">Projects with a technician-submitted progress percentage.</p>
          <div className="mt-5 h-2 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-gradient-to-r from-cyan-300 to-emerald-300" style={{ width: `${projects.length ? Math.round((analytics.reported / projects.length) * 100) : 0}%` }} /></div>
        </div>
      </section>

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <SearchBar value={query} onChange={setQuery} placeholder="Search projects…" />
        </div>
        <div className="relative w-full sm:w-44 sm:shrink-0">
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as Filter)}
            aria-label="Filter projects by status"
            className="w-full appearance-none rounded-xl border border-slate-200 bg-white py-2 pl-3 pr-9 text-sm font-medium text-slate-700 transition-colors focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-400"
          >
            {FILTERS.map((f) => (
              <option key={f.value} value={f.value}>{f.label}</option>
            ))}
          </select>
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">▾</span>
        </div>
        <button
          type="button"
          onClick={() => void printProjects()}
          disabled={loading || preparingPrint || !filtered.length}
          className="w-full shrink-0 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50 sm:w-auto"
        >
          {preparingPrint ? 'Preparing…' : 'Print project list'}
        </button>
        <button
          onClick={() => router.push('/admin/bookings')}
          title="Projects are created when an admin approves a booking"
          className="w-full shrink-0 rounded-xl bg-yellow-400 px-4 py-2 text-sm font-black text-black shadow-sm transition-colors hover:bg-yellow-500 active:bg-yellow-600 disabled:opacity-60 sm:w-auto"
        >
          + New Project
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6">
        {/* Main table */}
        <div>
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-sm font-black text-slate-900">Projects</h2>
              <span className="text-[11px] font-bold text-slate-400">
                {filtered.length} of {projects.length}
              </span>
            </div>

            {loading ? (
              <div className="space-y-2 p-5">
                {[...Array(5)].map((_, i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-100" />)}
              </div>
            ) : error ? (
              <div className="p-5">
                <EmptyState icon="⚠️" title={error} message="Try refreshing the page." />
              </div>
            ) : pageRows.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={<HammerIcon className="h-7 w-7" />}
                  title={projects.length === 0 ? 'No projects yet' : 'No projects match your filters'}
                  message={
                    projects.length === 0
                      ? 'Projects created from approved bookings will appear here.'
                      : 'Try adjusting the search term or status filter.'
                  }
                  action={
                    projects.length === 0 ? (
                      <button
                        onClick={() => router.push('/admin/bookings')}
                        className="rounded-xl bg-yellow-400 px-4 py-2 text-xs font-black text-black transition-colors hover:bg-yellow-500"
                      >
                        + Create Project
                      </button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <div ref={menuRef} className="w-full">
                <table className="w-full table-fixed text-left">
                  <colgroup>
                    <col className="w-[42%] md:w-[32%] lg:w-[24%]" />
                    <col className="w-[35%] md:w-[25%] lg:w-[18%]" />
                    <col className="hidden md:table-column md:w-[12%] lg:w-[10%]" />
                    <col className="w-[15%] md:w-[17%] lg:w-[11%]" />
                    <col className="hidden lg:table-column lg:w-[13%]" />
                    <col className="hidden lg:table-column lg:w-[9%]" />
                    <col className="hidden lg:table-column lg:w-[9%]" />
                    <col className="w-[8%] md:w-[14%] lg:w-[6%]" />
                  </colgroup>
                  <thead>
                    <tr className="bg-gradient-to-r from-slate-950 via-slate-900 to-[#173b44] text-[10px] uppercase tracking-wider text-white/60">
                      <th className="px-2 py-3 font-bold sm:px-3">Project</th>
                      <th className="px-2 py-3 font-bold sm:px-3">Client</th>
                      <th className="hidden px-3 py-3 font-bold md:table-cell">Type</th>
                      <th className="px-2 py-3 font-bold sm:px-3">Status</th>
                      <th className="hidden px-3 py-3 font-bold lg:table-cell">Progress</th>
                      <th className="hidden px-3 py-3 font-bold lg:table-cell">Start</th>
                      <th className="hidden px-3 py-3 font-bold lg:table-cell">End</th>
                      <th className="px-2 py-3 text-right font-bold sm:px-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((p) => {
                      const progress = projectProgress(p)
                      const client = p.booking?.client?.name || '—'
                      const techCount = (p.assignments || []).length
                      const detailHref = `/admin/projects/${p.bookingId}`
                      return (
                        <tr key={p.id} className="border-t border-slate-100 align-middle transition-colors hover:bg-yellow-50/40">
                          <td className="min-w-0 px-2 py-3 sm:px-3">
                            <Link href={detailHref} className="block break-words text-xs font-bold text-slate-800 hover:text-yellow-600">
                              {p.title}
                            </Link>
                            <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wide ${p.booking?.reports?.[0]?.progress != null ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                              {p.booking?.reports?.[0]?.progress != null ? 'Technician reported' : 'Status estimate'}
                            </span>
                            <Link href={detailHref} aria-label={`View technician reports for ${p.title}`} className="mt-1 block w-fit text-[11px] font-bold text-cyan-800 hover:underline">
                              View technician reports
                            </Link>
                            {(p.description || p.booking?.title) && (
                              <div className="mt-0.5 line-clamp-1 text-[10px] text-slate-400">
                                {(p.description || p.booking?.title || '').slice(0, 80)}
                              </div>
                            )}
                          </td>
                          <td className="min-w-0 px-2 py-3 text-xs font-medium text-slate-600 sm:px-3 sm:py-3.5">
                            <span className="block break-words">{client}</span>
                            {techCount > 0 && (
                              <span className="mt-0.5 block text-[10px] text-slate-400">
                                {techCount} technician{techCount === 1 ? '' : 's'}
                              </span>
                            )}
                          </td>
                          <td className="hidden px-3 py-3.5 text-xs font-medium text-slate-600 md:table-cell">{classifyService(p.title)}</td>
                          <td className="px-2 py-3 sm:px-3"><StatusPill status={p.status} /></td>
                          <td className="hidden px-3 py-3.5 lg:table-cell">
                            <div className="flex items-center gap-2">
                              <div className="h-1.5 min-w-8 flex-1 overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className={`h-full rounded-full transition-all ${p.status === 'COMPLETED' ? 'bg-emerald-500' : p.status === 'CANCELLED' ? 'bg-slate-300' : 'bg-yellow-400'}`}
                                  style={{ width: `${progress}%` }}
                                />
                              </div>
                              <span className="w-8 shrink-0 text-right text-[11px] font-bold text-slate-600">{progress}%</span>
                            </div>
                            <div className="mt-1 text-[9px] font-bold uppercase tracking-wide text-slate-400">
                              {p.booking?.reports?.[0]?.progress != null ? 'Latest technician report' : 'Based on project status'}
                            </div>
                          </td>
                          <td className="hidden whitespace-nowrap px-3 py-3.5 text-xs text-slate-500 lg:table-cell">{formatDate(p.startDate || p.booking?.startDate)}</td>
                          <td className="hidden whitespace-nowrap px-3 py-3.5 text-xs text-slate-500 lg:table-cell">{formatDate(p.endDate || p.booking?.endDate)}</td>
                          <td className="relative px-2 py-3 text-right sm:px-3 sm:py-3.5">
                            <button
                              onClick={() => setOpenMenu(openMenu === p.id ? null : p.id)}
                              disabled={busyId === p.id}
                              aria-label={`Actions for ${p.title}`}
                              className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold text-slate-500 transition-colors hover:border-yellow-400 hover:text-yellow-600 active:bg-slate-50 disabled:opacity-50"
                            >
                              ⋯
                            </button>
                            {openMenu === p.id && (
                              <div className="absolute right-4 top-11 z-20 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-lg">
                                <Link href={detailHref} className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50">
                                  <SearchIcon className="h-3.5 w-3.5 text-slate-400" /> View Details
                                </Link>
                                <Link href={detailHref} className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50">
                                  <UsersIcon className="h-3.5 w-3.5 text-slate-400" /> Manage Team &amp; Dates
                                </Link>
                                <div className="border-t border-slate-100 px-3 py-2">
                                  <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                    Update Status
                                  </div>
                                  <select
                                    disabled={!statusEditable(p)}
                                    value={p.status}
                                    onChange={(e) => runAction('update_status', p, { status: e.target.value })}
                                    className="w-full rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-400 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400"
                                  >
                                    {PROJECT_STATUSES.map((s) => (
                                      <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                                    ))}
                                  </select>
                                  {!statusEditable(p) && (
                                    <p className="mt-1 text-[10px] leading-snug text-slate-400">
                                      {techCount > 0
                                        ? 'Status is managed by the assigned technicians.'
                                        : 'Status can only be changed while approved.'}
                                    </p>
                                  )}
                                </div>
                                <button
                                  onClick={() => { setOpenMenu(null); setConfirmDelete(p) }}
                                  className="flex w-full items-center gap-2 border-t border-slate-100 px-3 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50"
                                >
                                  <PauseIcon className="h-3.5 w-3.5" /> Delete Project
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {!loading && !error && filtered.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-3">
                <span className="text-[11px] font-medium text-slate-400">
                  Page {safePage} of {totalPages} · {filtered.length} project{filtered.length === 1 ? '' : 's'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPage((n) => Math.max(1, n - 1))}
                    disabled={safePage <= 1}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-600 transition-colors hover:border-yellow-400 hover:text-yellow-600 active:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-slate-200 disabled:hover:text-slate-600"
                  >
                    Previous
                  </button>
                  <button
                    onClick={() => setPage((n) => Math.min(totalPages, n + 1))}
                    disabled={safePage >= totalPages}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-600 transition-colors hover:border-yellow-400 hover:text-yellow-600 active:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-slate-200 disabled:hover:text-slate-600"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

      </div>

      <ConfirmDialog
        open={confirmDelete !== null}
        danger
        title="Delete project"
        message={`This permanently deletes "${confirmDelete?.title}" together with its booking, reports and activity log. This cannot be undone.`}
        confirmLabel="Delete"
        busy={busyId === confirmDelete?.id}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={async () => {
          if (!confirmDelete) return
          await runAction('delete_booking', confirmDelete)
          setConfirmDelete(null)
        }}
      />
      </div>
      {printTarget && (
        <section ref={printDocument} className="hidden print:block">
          <DepartmentReportPrint
            title="Project Register"
            officerLabel="Prepared by"
            preparedBy={{ name: printTarget.preparedBy, role: 'ADMIN' }}
            period={{ startDate: '', endDate: '' }}
            filterNote={printTarget.filters}
          />
          <div className="report-table mt-5">
            <table>
              <colgroup>
                <col style={{ width: '24%' }} />
                <col style={{ width: '16%' }} />
                <col style={{ width: '18%' }} />
                <col style={{ width: '13%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '19%' }} />
              </colgroup>
              <thead>
                <tr>{['Project', 'Client', 'Technicians', 'Status', 'Progress', 'Schedule'].map(label => (
                  <th key={label} scope="col">{label}</th>
                ))}</tr>
              </thead>
              <tbody>
                {printTarget.rows.map(project => {
                  const start = project.startDate || project.booking?.startDate
                  const end = project.endDate || project.booking?.endDate
                  return (
                    <tr key={project.id}>
                      <td><strong>{project.title}</strong><br />#{project.id.slice(0, 8).toUpperCase()}</td>
                      <td>{project.booking?.client?.name || '—'}</td>
                      <td>{project.assignments?.map(assignment => assignment.tech?.name || 'Technician').join(', ') || 'Unassigned'}</td>
                      <td>{STATUS_LABEL[project.status] || project.status}</td>
                      <td>{projectProgress(project)}%</td>
                      <td>{start ? <>Starts {formatDate(start)}</> : null}{start && end && <br />}{end ? <>Ends {formatDate(end)}</> : null}{!start && !end && '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
