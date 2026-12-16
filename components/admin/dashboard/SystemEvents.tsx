'use client'

import Link from 'next/link'
import { ActivityIcon, AlertIcon, ArrowRightIcon, BellIcon, CartIcon, InboxTrayIcon, PackageIcon, UserIcon } from '../icons'
import type { DashboardData } from '../types'
import { formatDateTime } from '../types'

function eventIcon(type: string) {
  if (type === 'STOCK' || type === 'RELEASE') return <PackageIcon className="h-4 w-4" />
  if (type === 'SALE') return <CartIcon className="h-4 w-4" />
  if (type === 'USER') return <UserIcon className="h-4 w-4" />
  if (type === 'BOOKING' || type === 'REQUEST') return <InboxTrayIcon className="h-4 w-4" />
  if (type === 'PROJECT') return <ActivityIcon className="h-4 w-4" />
  if (type === 'WARNING' || type === 'LOW_STOCK') return <AlertIcon className="h-4 w-4" />
  return <BellIcon className="h-4 w-4" />
}

function eventTone(type: string) {
  if (type === 'STOCK' || type === 'RELEASE') return 'bg-cyan-50 text-cyan-700 ring-cyan-100'
  if (type === 'SALE') return 'bg-emerald-50 text-emerald-700 ring-emerald-100'
  if (type === 'WARNING' || type === 'LOW_STOCK') return 'bg-amber-50 text-amber-700 ring-amber-100'
  if (type === 'USER') return 'bg-violet-50 text-violet-700 ring-violet-100'
  return 'bg-slate-100 text-slate-600 ring-slate-200'
}

export default function SystemEvents({ events }: { events: DashboardData['eventTimeline'] }) {
  return (
    <section className="dashboard-depth overflow-hidden rounded-[1.6rem] border border-slate-200/90 bg-white p-5 shadow-[0_18px_40px_-26px_rgba(15,23,42,.52)]">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-950 text-yellow-400"><ActivityIcon className="h-4 w-4" /></span><div><h3 className="text-sm font-black text-slate-900">System events</h3><p className="text-[10px] font-semibold text-slate-400">One timeline for activity across every department</p></div></div></div><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-black text-emerald-700"><span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" />Live feed</span></div>
      <div className="mt-5 grid gap-x-8 md:grid-cols-2">{events.slice(0, 12).map((event) => <Link key={event.id} href={event.href} className="group flex gap-3 border-t border-slate-100 py-3.5 transition hover:bg-slate-50/70"><span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ring-1 ${eventTone(event.type)}`}>{eventIcon(event.type)}</span><span className="min-w-0 flex-1"><span className="flex items-start justify-between gap-3"><span className="truncate text-[11px] font-black text-slate-800 group-hover:text-cyan-700">{event.title}</span><span className="shrink-0 text-[9px] font-semibold text-slate-400">{formatDateTime(event.createdAt)}</span></span><span className="mt-1 block truncate text-[10px] text-slate-500">{event.description}</span><span className="mt-1 block text-[9px] font-bold text-slate-300">by {event.actor}</span></span></Link>)}{events.length === 0 && <div className="col-span-full py-10 text-center text-xs text-slate-400">No system events yet.</div>}</div>
      <Link href="/admin/notifications" className="mt-2 inline-flex items-center gap-1.5 text-[10px] font-black text-slate-500 transition hover:text-slate-900">View full event history <ArrowRightIcon className="h-3.5 w-3.5" /></Link>
    </section>
  )
}
