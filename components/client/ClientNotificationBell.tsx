"use client"

import Link from "next/link"
import { useCallback, useEffect, useId, useRef, useState } from "react"
import { BellIcon } from "../admin/icons"

type ClientNotification = {
  id: string
  type: string
  title: string
  message: string | null
  link: string | null
  read: boolean
  createdAt: string
}

type NotificationPage = {
  notifications: ClientNotification[]
  unread: number
  nextCursor: string | null
}

const endpoint = "/api/notifications?scope=client-activity"
const timestamp = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short" })

function notificationHref(notification: ClientNotification) {
  const section = notification.type === "BOOKING" ? "bookings" : "orders"
  if (notification.link && /^\/client\/dashboard#(?:booking|order)-[\w-]+$/.test(notification.link)) {
    return notification.link
  }
  return `/client/${section}`
}

export default function ClientNotificationBell() {
  const panelId = useId()
  const wrapper = useRef<HTMLDivElement>(null)
  const bell = useRef<HTMLButtonElement>(null)
  const request = useRef<AbortController | null>(null)
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState<NotificationPage | null>(null)
  const [loading, setLoading] = useState(false)
  const [marking, setMarking] = useState(false)
  const [error, setError] = useState("")

  const load = useCallback(async (cursor?: string) => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    setError("")
    try {
      const response = await fetch(cursor ? `${endpoint}&cursor=${encodeURIComponent(cursor)}` : endpoint, { signal: controller.signal })
      if (!response.ok) throw new Error()
      const result: NotificationPage = await response.json()
      if (!controller.signal.aborted) {
        setPage(previous => ({
          ...result,
          notifications: cursor && previous
            ? [...previous.notifications, ...result.notifications.filter(item => !previous.notifications.some(existing => existing.id === item.id))]
            : result.notifications,
        }))
      }
    } catch {
      if (!controller.signal.aborted) setError("Could not load notifications.")
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
    if (open) return () => request.current?.abort()
    const refresh = () => { if (!document.hidden) void load() }
    const timer = window.setInterval(refresh, 15000)
    window.addEventListener("focus", refresh)
    return () => {
      request.current?.abort()
      window.clearInterval(timer)
      window.removeEventListener("focus", refresh)
    }
  }, [load, open])

  useEffect(() => {
    if (!open) return
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) setOpen(false)
    }
    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false)
        bell.current?.focus()
      }
    }
    document.addEventListener("pointerdown", dismissOutside)
    document.addEventListener("keydown", dismissOnEscape)
    return () => {
      document.removeEventListener("pointerdown", dismissOutside)
      document.removeEventListener("keydown", dismissOnEscape)
    }
  }, [open])

  async function markRead(id?: string) {
    setMarking(true)
    setError("")
    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(id ? { id } : { markAll: true }),
      })
      if (!response.ok) throw new Error()
      await load()
    } catch {
      setError("Could not mark notifications as read.")
    } finally {
      setMarking(false)
    }
  }

  const unread = page?.unread ?? 0

  return (
    <div ref={wrapper} className="relative">
      <button
        ref={bell}
        type="button"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(value => !value)}
        className="relative grid h-10 w-10 place-items-center rounded-xl border border-white/15 text-slate-200 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300"
      >
        <BellIcon className="h-5 w-5" />
        {unread > 0 && <span aria-hidden="true" className="absolute -right-1.5 -top-1.5 min-w-5 rounded-full bg-amber-300 px-1 text-center text-[10px] font-bold leading-5 text-slate-950">{unread > 99 ? "99+" : unread}</span>}
      </button>
      {open && (
        <section id={panelId} aria-label="Order and booking notifications" className="fixed inset-x-3 top-[4.5rem] overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
            <div>
              <h2 className="text-sm font-bold">Notifications</h2>
              <p className="text-xs text-slate-500">Orders and bookings</p>
            </div>
            {unread > 0 && <button type="button" disabled={marking || loading} onClick={() => void markRead()} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50">Mark all as read</button>}
          </div>
          <div className="max-h-[min(65dvh,30rem)] overflow-y-auto overscroll-contain">
            {error && <p role="alert" className="px-4 py-3 text-sm text-red-700">{error} <button type="button" onClick={() => void load()} className="font-semibold underline">Try again</button></p>}
            {!page && loading && <p role="status" className="px-4 py-6 text-sm text-slate-500">Loading notifications…</p>}
            {page && !page.notifications.length && !error && <p className="px-4 py-6 text-sm text-slate-500">No order or booking updates yet.</p>}
            {page && page.notifications.length > 0 && (
              <ul className="divide-y divide-slate-100">
                {page.notifications.map(item => (
                  <li key={item.id}>
                    <Link
                      href={notificationHref(item)}
                      onClick={() => {
                        setOpen(false)
                        if (!item.read) void markRead(item.id)
                      }}
                      className={`block break-words px-4 py-3 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 ${item.read ? "" : "bg-amber-50"}`}
                    >
                      <span className="flex items-center gap-2 text-sm font-semibold">
                        {!item.read && <span aria-label="Unread" className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />}
                        {item.title}
                      </span>
                      {item.message && <p className="mt-1 text-xs leading-5 text-slate-600">{item.message}</p>}
                      <time dateTime={item.createdAt} className="mt-1 block text-xs text-slate-500">{timestamp.format(new Date(item.createdAt))}</time>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {page?.nextCursor && <button type="button" disabled={loading} onClick={() => void load(page.nextCursor ?? undefined)} className="w-full border-t border-slate-100 px-4 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">{loading ? "Loading…" : "Load older notifications"}</button>}
          </div>
        </section>
      )}
    </div>
  )
}
