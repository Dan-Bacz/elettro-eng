"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"

import ClientBookingsTable, { bookingLabels, clientBookingStage, type BookingContact, type ClientBooking as Booking } from "@/components/client/ClientBookingsTable"
import BookingConfirmation from "@/components/client/BookingConfirmation"
import { watchOrderUpdates } from "@/lib/order-refresh"

import ClientOrdersTable, { orderLabels, type ClientOrder as Order, type ClientOrderAction } from "@/components/client/ClientOrdersTable"

type DashboardResult = {
  counts: { bookings: number; pendingBookings: number; activeBookings: number; orders: number; awaitingOrders: number }
  bookings: Booking[]
  bookingContact?: BookingContact
  orders: Order[]
}



export default function ClientSectionPage({ section, submittedBookingId, visitPaymentId, visitCheckoutCanceled }: {
  section: "bookings" | "orders"; submittedBookingId?: string; visitPaymentId?: string; visitCheckoutCanceled?: boolean
}) {
  const [data, setData] = useState<DashboardResult | null>(null)
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState("ALL")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [checkingVisitPayment, setCheckingVisitPayment] = useState(false)
  const [visitPaymentError, setVisitPaymentError] = useState("")
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<{ orderId: string; message: string } | null>(null)

  async function load() {
    try {
      const response = await fetch("/api/client/dashboard", { cache: "no-store" })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Could not load this page.")
      setData(result)
      setError("")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load this page.")
    } finally {
      setLoading(false)
    }
  }

  async function recoverVisitPayment() {
    setCheckingVisitPayment(true)
    setVisitPaymentError("")
    try {
      const response = await fetch("/api/client/site-visit-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reconcile", checkoutId: visitPaymentId }),
      })
      if (!response.ok) throw new Error("Payment could not be checked right now. Try again shortly.")
    } catch {
      setVisitPaymentError("Payment could not be checked right now. Try again shortly.")
    } finally {
      await load()
      setCheckingVisitPayment(false)
    }
  }

  useEffect(() => {
    if (section === "bookings") void recoverVisitPayment()
    else void load()
    return watchOrderUpdates(load)
  }, [section, visitPaymentId])

  const paidVisit = data?.bookings.find((booking) => booking.id === visitPaymentId && booking.siteVisit?.feeVerifiedAt)
  useEffect(() => {
    if (!visitPaymentId || paidVisit) return
    let attempts = 0
    const timer = window.setInterval(() => {
      void load()
      if (++attempts >= 6) {
        window.clearInterval(timer)
      }
    }, 2500)
    return () => window.clearInterval(timer)
  }, [visitPaymentId, paidVisit])

  useEffect(() => {
    function keepProductLinksInsidePortal(event: MouseEvent) {
      const target = event.target
      if (!(target instanceof Element)) return
      const link = target.closest<HTMLAnchorElement>('a[href="/products"]')
      if (!link) return
      event.preventDefault()
      window.location.assign('/client/products')
    }

    document.addEventListener('click', keepProductLinksInsidePortal, true)
    return () => document.removeEventListener('click', keepProductLinksInsidePortal, true)
  }, [])

  const bookings = useMemo(() => (data?.bookings || []).filter((item) => {
    const matchesQuery = !query.trim() || `${item.reference} ${item.title} ${item.description || ""}`.toLowerCase().includes(query.trim().toLowerCase())
    return matchesQuery && (filter === "ALL" || clientBookingStage(item) === filter)
  }), [data?.bookings, filter, query])

  const orders = useMemo(() => (data?.orders || []).filter((item) => {
    const matchesQuery = !query.trim() || `${item.reference} ${item.items.map((entry) => entry.name).join(" ")}`.toLowerCase().includes(query.trim().toLowerCase())
    return matchesQuery && (filter === "ALL" || item.status === filter)
  }), [data?.orders, filter, query])

  async function updateOrder(orderId: string, action: ClientOrderAction, reference?: string) {
    setBusyId(orderId)
    setActionError(null)
    try {
      const response = await fetch("/api/client/orders", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId, action, ...(action === "submit-payment" ? { paymentReference: reference || "" } : {}) }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Could not update the order.")
      if (action === "start-live-payment" && result.checkoutUrl) {
        window.location.assign(result.checkoutUrl)
        return
      }
      await load()
    } catch (reason) {
      setActionError({ orderId, message: reason instanceof Error ? reason.message : "Could not update the order." })
    } finally {
      setBusyId(null)
    }
  }

  const isBookings = section === "bookings"
  const submittedBooking = paidVisit || data?.bookings.find((booking) => booking.id === submittedBookingId)
  const total = isBookings ? data?.counts.bookings || 0 : data?.counts.orders || 0
  const active = isBookings ? data?.counts.activeBookings || 0 : data?.counts.awaitingOrders || 0
  const title = isBookings ? "My service bookings" : "My product orders"
  const subtitle = isBookings ? "Follow every service request from submission to completion." : "Track your order status, delivery, and payment."

  if (loading) return <div className="mx-auto max-w-7xl space-y-5"><div className="h-48 animate-pulse rounded-[2rem] bg-slate-200" /><div className="h-96 animate-pulse rounded-[2rem] bg-white" /></div>

  return (
    <div className="-mx-4 -my-5 min-h-full bg-[#edf2f7] px-4 py-5 sm:-mx-6 sm:-my-6 sm:px-6 sm:py-6 lg:-mx-8 lg:-my-6 lg:px-8">
      {submittedBooking && <BookingConfirmation key={submittedBooking.id} reference={submittedBooking.reference} />}
      {visitCheckoutCanceled && <p role="status" className="mx-auto mb-4 max-w-7xl rounded-xl bg-amber-50 p-4 text-sm text-amber-900">You left SikatPay checkout. A site visit is booked only after payment is confirmed.</p>}
      {section === "bookings" && ((visitPaymentId && !paidVisit) || visitPaymentError) && <p role="status" className="mx-auto mb-4 max-w-7xl rounded-xl bg-blue-50 p-4 text-sm text-blue-900">
        {checkingVisitPayment ? "Checking your original payment with SikatPay…" : visitPaymentError || "Payment confirmation is pending. If you already paid, please do not pay again."}
      </p>}
      {isBookings && !paidVisit && <button type="button" disabled={checkingVisitPayment} onClick={() => void recoverVisitPayment()} className="mx-auto mb-4 block rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-900 hover:bg-slate-50 disabled:opacity-60">
        {checkingVisitPayment ? "Checking payment…" : "Check site visit payment"}
      </button>}
      <div className="mx-auto max-w-7xl space-y-6">
        <section className="relative overflow-hidden rounded-[2rem] bg-[#0b1118] p-6 text-white shadow-[0_24px_60px_-28px_rgba(15,23,42,.85)] sm:p-8">
          <div className="absolute -right-20 -top-24 h-72 w-72 rounded-full bg-cyan-400/20 blur-3xl" /><div className="absolute -bottom-32 left-1/3 h-64 w-64 rounded-full bg-yellow-400/10 blur-3xl" />
          <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between"><div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-cyan-200">Client workspace / {isBookings ? "01" : "02"}</p><h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">{title}</h1><p className="mt-3 max-w-xl text-sm leading-6 text-slate-300">{subtitle}</p></div><div className="flex flex-wrap gap-3"><Link href="/client/dashboard" className="rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-sm font-bold text-white hover:bg-white/15">Overview</Link><Link href={isBookings ? "/client/services" : "/client/products"} className="rounded-xl bg-yellow-400 px-4 py-2.5 text-sm font-black text-black hover:bg-yellow-300">{isBookings ? "View services" : "Shop products"}</Link></div></div>
        </section>

        {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800"><span>{error}</span><button type="button" onClick={load} className="font-bold underline">Refresh</button></div>}

        <section className="grid gap-4 sm:grid-cols-3"><div className="rounded-2xl border border-white bg-white p-5 shadow-[0_16px_35px_-24px_rgba(15,23,42,.65)]"><p className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-500">Total records</p><p className="mt-3 text-4xl font-black text-slate-900">{total}</p><p className="mt-1 text-xs text-slate-500">Your complete history</p></div><div className="rounded-2xl border border-white bg-gradient-to-br from-cyan-600 to-blue-700 p-5 text-white shadow-[0_18px_36px_-20px_rgba(8,47,73,.8)]"><p className="text-[10px] font-black uppercase tracking-[0.16em] text-cyan-100">{isBookings ? "Active services" : "Awaiting fulfillment"}</p><p className="mt-3 text-4xl font-black">{active}</p><p className="mt-1 text-xs text-cyan-100">Needs your attention or is in motion</p></div><div className="rounded-2xl border border-white bg-white p-5 shadow-[0_16px_35px_-24px_rgba(15,23,42,.65)]"><p className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-500">Last refreshed</p><p className="mt-3 text-xl font-black text-slate-900">Just now</p><p className="mt-1 text-xs text-slate-500">Updates are loaded from your account</p></div></section>

        <section className="overflow-hidden rounded-[1.75rem] border border-slate-200 bg-white shadow-[0_18px_45px_-30px_rgba(15,23,42,.55)]"><div className="flex flex-col gap-4 border-b border-slate-100 p-4 sm:p-6 lg:flex-row lg:items-end lg:justify-between"><div><p className="text-[10px] font-black uppercase tracking-[0.16em] text-cyan-700">Personal records</p><h2 className="mt-1 text-xl font-black text-slate-900">{isBookings ? "Service timeline" : "Order history"}</h2></div><div className="flex min-w-0 flex-col gap-2 md:flex-row"><input aria-label="Search records" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={isBookings ? "Search service or reference" : "Search product or reference"} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100" /><select aria-label="Filter by status" value={filter} onChange={(event) => setFilter(event.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-cyan-500"> <option value="ALL">All statuses</option>{Object.entries(isBookings ? bookingLabels : orderLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div></div>
          {isBookings ? (
            <ClientBookingsTable bookings={bookings} bookingContact={data?.bookingContact} onRatingSaved={load} emptyMessage={query || filter !== "ALL" ? "No bookings match your filters." : "Your service bookings will appear here."} />
          ) : (
            <ClientOrdersTable orders={orders} busyId={busyId} actionError={actionError} onUpdate={updateOrder} onRatingSaved={load} emptyMessage={query || filter !== "ALL" ? "No orders match your filters." : "Your product orders will appear here."} />
          )}
        </section>
      </div>
    </div>
  )
}
