'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

type Rider = { name?: string; email?: string; available?: boolean }
type RiderStats = { today?: number; pending?: number; inTransit?: number; completed?: number; failed?: number }

const metrics = [
  { key: 'today', label: "Today's route", helper: 'Assigned deliveries', tone: 'from-cyan-500 to-blue-600', icon: '01' },
  { key: 'pending', label: 'Pending', helper: 'Awaiting pickup', tone: 'from-amber-400 to-orange-500', icon: '02' },
  { key: 'inTransit', label: 'On the road', helper: 'In active delivery', tone: 'from-violet-500 to-indigo-600', icon: '03' },
  { key: 'completed', label: 'Completed', helper: 'Successfully delivered', tone: 'from-emerald-400 to-teal-600', icon: '04' },
] as const

function initials(name?: string) {
  return (name || 'Rider').split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase()
}

export default function RiderOverview({ accountSettings = false }: { accountSettings?: boolean }) {
  const router = useRouter()
  const [rider, setRider] = useState<Rider | null>(null)
  const [stats, setStats] = useState<RiderStats>({})
  const [loading, setLoading] = useState(true)
  const [availabilityBusy, setAvailabilityBusy] = useState(false)
  const [notice, setNotice] = useState('')

  async function load() {
    try {
      const res = await fetch('/api/rider', { cache: 'no-store' })
      if (!res.ok) {
        if (res.status === 401) router.push('/rider/login')
        throw new Error('Unable to load rider dashboard')
      }
      const data = await res.json()
      setRider(data.rider)
      setStats(data.stats || {})
    } catch (error: any) {
      setNotice(error.message || 'Unable to load rider dashboard')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const sync = () => {
      const hash = window.location.hash.slice(1)
      if (hash === 'deliveries') router.replace('/rider/deliveries')
      else if (hash === 'profile' || hash === 'settings') router.replace('/rider/account-settings')
    }
    sync()
    window.addEventListener('hashchange', sync)
    void load()
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  async function updateAvailability(available: boolean) {
    setAvailabilityBusy(true)
    setNotice('')
    try {
      const res = await fetch('/api/rider', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ available }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Unable to update availability')
      setRider(current => ({ ...current, available }))
      setNotice(available ? 'You are now available for new delivery assignments.' : 'You are now unavailable for new delivery assignments.')
    } catch (error: any) {
      setNotice(error.message || 'Unable to update availability')
    } finally {
      setAvailabilityBusy(false)
    }
  }

  if (loading) return <div className="mx-auto max-w-6xl space-y-6"><div className="h-72 animate-pulse rounded-[2rem] bg-slate-200" /><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{metrics.map(metric => <div key={metric.key} className="h-36 animate-pulse rounded-3xl bg-slate-200" />)}</div></div>

  const isAvailable = rider?.available !== false
  const firstName = rider?.name?.split(' ')[0] || 'Rider'

  if (accountSettings) return <div className="mx-auto max-w-6xl space-y-6">{notice && <Notice message={notice} />}<section className="overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-[0_25px_70px_-40px_rgba(15,23,42,.5)]"><div className="relative h-36 overflow-hidden bg-[radial-gradient(circle_at_85%_20%,rgba(34,211,238,.35),transparent_35%),linear-gradient(120deg,#071217,#123d46_55%,#08727f)]"><div className="absolute -bottom-20 -left-8 h-48 w-48 rounded-full border border-white/10" /><div className="absolute -right-12 -top-24 h-64 w-64 rounded-full border-[24px] border-white/5" /></div><div className="relative -mt-12 px-6 pb-7 sm:px-9"><div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between"><div className="flex items-end gap-4"><Avatar name={rider?.name} /><div className="pb-1"><p className="text-[10px] font-black uppercase tracking-[.22em] text-cyan-700">Rider profile</p><h1 className="mt-1 text-2xl font-black tracking-tight text-slate-950">Account settings</h1><p className="mt-1 text-sm font-medium text-slate-500">{rider?.email}</p></div></div><AvailabilityControl available={isAvailable} busy={availabilityBusy} onToggle={() => void updateAvailability(!isAvailable)} /></div><div className="mt-8 grid gap-3 sm:grid-cols-3"><InfoTile label="Role" value="Delivery Rider" /><InfoTile label="Portal access" value="Authorized" /><InfoTile label="Current status" value={isAvailable ? 'Available' : 'Unavailable'} valueClass={isAvailable ? 'text-emerald-600' : 'text-slate-500'} /></div></div></section></div>

  return <div className="mx-auto max-w-6xl space-y-7">{notice && <Notice message={notice} />}<section className="relative isolate overflow-hidden rounded-[2rem] bg-[#071217] px-6 py-7 text-white shadow-[0_30px_80px_-35px_rgba(8,75,85,.75)] sm:px-9 sm:py-10"><div className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_75%_10%,rgba(34,211,238,.28),transparent_30%),radial-gradient(circle_at_10%_110%,rgba(245,196,0,.12),transparent_34%),linear-gradient(135deg,#071217,#12343d_55%,#08727f)]" /><div className="absolute -right-20 -top-24 -z-10 h-72 w-72 rounded-full border-[28px] border-white/5" /><div className="absolute -bottom-32 left-1/3 -z-10 h-64 w-64 rounded-full border border-cyan-200/10" /><div className="relative flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between"><div className="flex items-start gap-4 sm:gap-5"><Avatar name={rider?.name} dark /><div><div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-[.18em] text-cyan-100"><span className={`h-2 w-2 rounded-full ${isAvailable ? 'bg-emerald-300 shadow-[0_0_12px_rgba(110,231,183,.8)]' : 'bg-slate-400'}`} />{isAvailable ? 'Ready for dispatch' : 'Currently unavailable'}</div><h1 className="mt-4 text-3xl font-black tracking-tight sm:text-5xl">Good day, {firstName}.</h1><p className="mt-3 max-w-xl text-sm leading-6 text-slate-300">Your delivery command center for assignments, handovers, and dependable customer service.</p></div></div><div className="flex flex-col gap-3 sm:flex-row sm:items-center"><AvailabilityControl available={isAvailable} busy={availabilityBusy} dark onToggle={() => void updateAvailability(!isAvailable)} /><Link href="/rider/deliveries" className="inline-flex items-center justify-center rounded-xl bg-yellow-400 px-5 py-3 text-xs font-black text-slate-950 shadow-lg shadow-yellow-400/20 transition hover:-translate-y-0.5 hover:bg-yellow-300">Open deliveries <span className="ml-2 text-base">→</span></Link></div></div></section><div className="flex items-end justify-between gap-4"><div><p className="text-[10px] font-black uppercase tracking-[.22em] text-cyan-700">Your performance</p><h2 className="mt-1 text-2xl font-black tracking-tight text-slate-950">Today at a glance</h2></div><span className="hidden rounded-full bg-slate-100 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-500 sm:inline-flex">Live route summary</span></div><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{metrics.map(metric => <MetricCard key={metric.key} metric={metric} value={stats[metric.key]} />)}</div><div className="grid gap-5 lg:grid-cols-[1.35fr_.65fr]"><section className="rounded-[1.75rem] border border-slate-200 bg-white p-6 shadow-[0_20px_50px_-35px_rgba(15,23,42,.55)] sm:p-7"><div className="flex items-start justify-between gap-4"><div><p className="text-[10px] font-black uppercase tracking-[.2em] text-slate-400">Next step</p><h2 className="mt-1 text-xl font-black text-slate-950">Keep your route moving</h2><p className="mt-2 max-w-lg text-sm leading-6 text-slate-500">Review active assignments, update delivery statuses, and keep each client informed from one place.</p></div><div className="hidden h-12 w-12 items-center justify-center rounded-2xl bg-cyan-50 text-xl text-cyan-700 sm:flex">↗</div></div><div className="mt-6 grid gap-3 sm:grid-cols-2"><Link href="/rider/deliveries" className="group rounded-2xl border border-slate-200 bg-slate-50 p-4 transition hover:-translate-y-0.5 hover:border-cyan-300 hover:bg-cyan-50"><span className="flex items-center justify-between"><span className="text-xs font-black text-slate-900">Manage deliveries</span><span className="text-lg text-cyan-700 transition group-hover:translate-x-1">→</span></span><span className="mt-2 block text-xs font-medium text-slate-500">Update statuses and submit proof.</span></Link><Link href="/rider/completed-deliveries" className="group rounded-2xl border border-slate-200 bg-slate-50 p-4 transition hover:-translate-y-0.5 hover:border-emerald-300 hover:bg-emerald-50"><span className="flex items-center justify-between"><span className="text-xs font-black text-slate-900">Completed history</span><span className="text-lg text-emerald-700 transition group-hover:translate-x-1">→</span></span><span className="mt-2 block text-xs font-medium text-slate-500">Review successful handovers.</span></Link></div></section><section className="rounded-[1.75rem] bg-slate-950 p-6 text-white shadow-[0_20px_50px_-30px_rgba(15,23,42,.8)] sm:p-7"><p className="text-[10px] font-black uppercase tracking-[.2em] text-cyan-300">Delivery health</p><h2 className="mt-2 text-xl font-black">Stay customer-ready</h2><div className="mt-6 space-y-4"><HealthRow label="On the road" value={stats.inTransit || 0} tone="bg-violet-400" /><HealthRow label="Successfully delivered" value={stats.completed || 0} tone="bg-emerald-400" /><HealthRow label="Needs attention" value={stats.failed || 0} tone="bg-rose-400" /></div><p className="mt-7 border-t border-white/10 pt-4 text-xs leading-5 text-slate-400">Status updates are shared with Sales and the client automatically.</p></section></div></div>
}

function Avatar({ name, dark = false }: { name?: string; dark?: boolean }) {
  return <div className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl text-xl font-black shadow-xl sm:h-[4.5rem] sm:w-[4.5rem] sm:text-2xl ${dark ? 'border border-white/20 bg-yellow-400 text-slate-950' : 'border-8 border-white bg-yellow-400 text-slate-950'}`}>{initials(name)}</div>
}

function AvailabilityControl({ available, busy, dark = false, onToggle }: { available: boolean; busy: boolean; dark?: boolean; onToggle: () => void }) {
  return <div className={`flex items-center gap-3 rounded-2xl px-3.5 py-2.5 ${dark ? 'border border-white/15 bg-white/10' : 'border border-slate-200 bg-slate-50'}`}><div><p className={`text-[11px] font-black ${dark ? 'text-white' : 'text-slate-900'}`}>Availability</p><p className={`mt-0.5 text-[10px] ${dark ? 'text-slate-300' : 'text-slate-500'}`}>{available ? 'Accepting assignments' : 'Paused for now'}</p></div><button type="button" disabled={busy} onClick={onToggle} aria-label={available ? 'Set unavailable' : 'Set available'} className={`relative h-7 w-12 shrink-0 rounded-full transition ${available ? 'bg-emerald-500' : 'bg-slate-400'} disabled:cursor-wait disabled:opacity-60`}><span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow-md transition ${available ? 'left-6' : 'left-1'}`} /></button></div>
}

function MetricCard({ metric, value }: { metric: (typeof metrics)[number]; value?: number }) {
  return <div className="group relative overflow-hidden rounded-[1.5rem] border border-slate-200 bg-white p-5 shadow-[0_18px_45px_-32px_rgba(15,23,42,.6)] transition hover:-translate-y-1 hover:shadow-[0_22px_48px_-30px_rgba(15,23,42,.7)]"><div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${metric.tone}`} /><div className="flex items-start justify-between"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-950 text-[10px] font-black tracking-widest text-white">{metric.icon}</div><span className="text-4xl font-black tracking-tight text-slate-950">{value || 0}</span></div><p className="mt-5 text-sm font-black text-slate-900">{metric.label}</p><p className="mt-1 text-xs font-medium text-slate-500">{metric.helper}</p></div>
}

function HealthRow({ label, value, tone }: { label: string; value: number; tone: string }) {
  return <div className="flex items-center justify-between gap-4"><div className="flex items-center gap-2.5"><span className={`h-2.5 w-2.5 rounded-full ${tone}`} /><span className="text-xs font-semibold text-slate-300">{label}</span></div><span className="text-lg font-black text-white">{value}</span></div>
}

function InfoTile({ label, value, valueClass = 'text-slate-900' }: { label: string; value: string; valueClass?: string }) {
  return <div className="rounded-2xl bg-slate-50 p-4"><p className="text-[10px] font-black uppercase tracking-[.18em] text-slate-400">{label}</p><p className={`mt-2 text-sm font-black ${valueClass}`}>{value}</p></div>
}

function Notice({ message }: { message: string }) {
  return <div role="status" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800 shadow-sm">{message}</div>
}
