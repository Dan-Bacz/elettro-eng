"use client"

import { useEffect, useRef, useState } from "react"
import StaffRatingForm, { type StaffRating } from "./StaffRatingForm"
import { formatBookingDate, formatManilaSchedule } from "@/lib/site-visit"
import { LEGACY_SITE_VISIT_FEE_PHP, openSiteVisitCheckout } from "@/lib/site-visit-fee"
import { formatPeso } from "./store/storeUtils"
import ProjectPaymentsPanel from "@/components/ProjectPaymentsPanel"

export type ClientBooking = {
  id: string
  reference: string
  title: string
  description: string | null
  status: string
  startDate: string | null
  requestedWorkAt?: string | null
  preferredProjectStartDate?: string | null
  directWorkItems?: string[]
  budget?: number | null
  reviewedAt?: string | null
  awaitingClientDecision?: boolean
  siteVisit?: { requestedAt: string; scheduledAt: string | null; technician: { name: string } | null; feePaymentReference?: string | null; feeVerifiedAt?: string | null; feeSikatPayRequired?: boolean } | null
  project?: { startDate: string | null; endDate: string | null; status: string } | null
  createdAt: string
  assignedTechnicians: { id: string; name: string }[]
  latestUpdate: { message: string; createdAt: string } | null
  progress: number | null
  staffRatings?: StaffRating[]
}

export const bookingLabels: Record<string, string> = {
  PENDING: "Under review", UNDER_OBSERVATION: "Under observation", FOR_CONFIRMATION: "For confirmation",
  APPROVED: "Ready for technician assignment",
  IN_PROGRESS: "In progress", COMPLETED: "Completed", CANCELLED: "Cancelled",
}

const visitDate = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' })

function date(value: string, time = false) {
  return new Intl.DateTimeFormat(undefined, time ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" }).format(new Date(value))
}

export function clientBookingStage(booking: ClientBooking, decision?: string) {
  const status = decision ?? booking.status
  if (status === "PENDING") {
    if (booking.awaitingClientDecision) return "FOR_CONFIRMATION"
    if (booking.siteVisit?.scheduledAt && booking.siteVisit.technician) return "UNDER_OBSERVATION"
  }
  if (status === "ASSIGNED") return "IN_PROGRESS"
  return status
}

function bookingStatus(booking: ClientBooking, decision?: string) {
  const stage = clientBookingStage(booking, decision)
  return bookingLabels[stage] || stage
}

function technicianNames(booking: ClientBooking) {
  return booking.assignedTechnicians.map(technician => technician.name).join(", ") || "Not assigned"
}

function Progress({ booking }: { booking: ClientBooking }) {
  if (booking.progress == null) return <span className="text-sm text-slate-500">No progress reported</span>
  const percent = Math.min(100, Math.max(0, booking.progress))
  return (
    <div className="flex min-w-28 items-center gap-2">
      <progress aria-label={`Reported progress for ${booking.reference}`} className="h-2 w-full overflow-hidden rounded-full accent-cyan-700" value={percent} max={100} />
      <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-800">{percent}%</span>
    </div>
  )
}

function ProjectDates({ booking }: { booking: ClientBooking }) {
  if (!booking.project) return null
  return <p className="mt-2 text-[11px] leading-5 text-slate-500"><span className="font-semibold text-slate-700">Started:</span> {booking.project.startDate ? date(booking.project.startDate, true) : 'Awaiting first progress report'}<span className="mx-1.5 text-slate-300">·</span><span className="font-semibold text-slate-700">Ended:</span> {booking.project.endDate ? date(booking.project.endDate, true) : 'In progress'}</p>
}

export type BookingContact = { email: string; phone: string }

export default function ClientBookingsTable({ bookings, emptyMessage, onRatingSaved, bookingContact }: { bookings: ClientBooking[]; emptyMessage: string; onRatingSaved: () => Promise<void>; bookingContact?: BookingContact }) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [confirmCancellation, setConfirmCancellation] = useState(false)
  const [busyAction, setBusyAction] = useState<"continue" | "cancel" | null>(null)
  const [decisionError, setDecisionError] = useState("")
  const [savedDecision, setSavedDecision] = useState<{ id: string; status: string } | null>(null)
  const [openingPayment, setOpeningPayment] = useState(false)
  const [paymentError, setPaymentError] = useState("")
  const dialog = useRef<HTMLDialogElement>(null)
  const ratings = useRef<HTMLElement>(null)
  const selected = bookings.find(booking => booking.id === selectedId)
  const canRate = selected?.status === "COMPLETED" && selected.assignedTechnicians.length > 0
  const selectedDecision = savedDecision?.id === selectedId ? savedDecision?.status : undefined
  const submittedDetails = selected?.description?.replace(
    /^(Selected offerings:[^\r\n]*\r?\n)(?:Offering prices:[^\r\n]*\r?\n)?(?:Estimated partial amount:[^\r\n]*\r?\n)?/m,
    '$1',
  )

  useEffect(() => {
    if (selected && !dialog.current?.open) dialog.current?.showModal()
    if (!selected && dialog.current?.open) dialog.current.close()
  }, [selected])

  async function submitDecision(action: "continue" | "cancel") {
    if (!selected?.reviewedAt || busyAction) return
    setBusyAction(action)
    setDecisionError("")
    try {
      const response = await fetch("/api/client/bookings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, bookingId: selected.id, reviewedAt: selected.reviewedAt }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Could not save your booking decision.")
      setSavedDecision({ id: selected.id, status: result.status })
      setConfirmCancellation(false)
      await onRatingSaved()
    } catch (error) {
      setDecisionError(error instanceof Error ? error.message : "Could not save your booking decision.")
    } finally {
      setBusyAction(null)
    }
  }

  async function paySiteVisit(bookingId: string) {
    setOpeningPayment(true)
    setPaymentError("")
    try {
      const redirected = await openSiteVisitCheckout(bookingId)
      if (!redirected) await onRatingSaved()
    } catch (error) {
      setPaymentError(error instanceof Error ? error.message : "Could not open SikatPay checkout.")
    } finally {
      setOpeningPayment(false)
    }
  }

  useEffect(() => {
    function openLinkedBooking() {
      const id = window.location.hash.slice(1)
      if (id.startsWith("booking-")) {
        setSelectedId(id.slice("booking-".length))
      }
    }
    openLinkedBooking()
    window.addEventListener("hashchange", openLinkedBooking)
    return () => window.removeEventListener("hashchange", openLinkedBooking)
  }, [])

  if (!bookings.length) return <p className="px-6 py-10 text-center text-sm text-slate-500">{emptyMessage}</p>

  return (
    <>
      <ul className="divide-y divide-slate-100 lg:hidden" aria-label="Service bookings">
        {bookings.map(booking => (
          <li key={booking.id} className="space-y-3 p-4">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-cyan-800">{booking.reference}</p>
                <p className="mt-1 break-words text-sm font-bold text-slate-900">{booking.title}</p>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800">{bookingStatus(booking)}</span>
            </div>
            <p className="break-words text-sm text-slate-700"><span className="font-semibold">Technician</span> · {technicianNames(booking)}</p>
            <Progress booking={booking} />
            <ProjectDates booking={booking} />
            <button type="button" aria-haspopup="dialog" aria-label={`View details for ${booking.reference}`} onClick={() => setSelectedId(booking.id)} className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-800 hover:bg-slate-100">View details</button>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto lg:block" role="region" aria-label="Service bookings" tabIndex={0}>
        <table className="w-full min-w-[690px] text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
            <tr>{["Booking", "Status", "Assigned technician", "Progress", "Details"].map(label => <th key={label} scope="col" className="px-4 py-3">{label}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {bookings.map(booking => (
              <tr key={booking.id} id={`booking-${booking.id}`} className="align-top hover:bg-slate-50/70">
                <th scope="row" className="min-w-44 px-4 py-4 text-slate-900">
                  <span className="block text-xs font-medium text-cyan-800">{booking.reference}</span>
                  <span className="mt-1 block break-words font-bold">{booking.title}</span>
                </th>
                <td className="px-4 py-4"><span className="inline-block rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800">{bookingStatus(booking)}</span></td>
                <td className="min-w-32 break-words px-4 py-4 text-slate-700">{technicianNames(booking)}</td>
                <td className="w-40 px-4 py-4"><Progress booking={booking} /><ProjectDates booking={booking} /></td>
                <td className="px-4 py-4"><button type="button" aria-haspopup="dialog" aria-label={`View details for ${booking.reference}`} onClick={() => setSelectedId(booking.id)} className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100">View details</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dialog ref={dialog} aria-labelledby="client-booking-title" onClose={() => {
        setSelectedId(null)
        setConfirmCancellation(false)
        setDecisionError("")
        setPaymentError("")
      }} className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[96dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-3xl bg-[#f5f5ef] p-0 text-slate-950 shadow-2xl backdrop:bg-slate-950/65 backdrop:backdrop-blur-sm sm:inset-0 sm:m-auto sm:max-h-[92dvh] sm:w-[calc(100%_-_3rem)] sm:max-w-6xl sm:rounded-3xl">
        {selected && <>
          <header className="sticky top-0 z-10 border-b-4 border-yellow-400 bg-gradient-to-br from-[#101918] to-[#173830] p-5 text-white sm:px-8 sm:py-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold tracking-wide text-yellow-300">{selected.reference}</p>
                <h2 id="client-booking-title" className="mt-1 break-words text-2xl font-black tracking-tight sm:text-3xl">{selected.title}</h2>
                <p className="mt-2 text-sm font-semibold text-emerald-100">{bookingStatus(selected, selected.awaitingClientDecision ? selectedDecision : undefined)}</p>
              </div>
              <button type="button" autoFocus onClick={() => dialog.current?.close()} className="shrink-0 rounded-xl border border-white/30 px-3 py-2 text-sm font-bold transition-colors hover:bg-white/10">Close</button>
            </div>
            {canRate && <button type="button" onClick={() => {
              ratings.current?.focus({ preventScroll: true })
              ratings.current?.scrollIntoView({ block: "start" })
            }} className="mt-3 rounded-xl bg-yellow-400 px-4 py-2.5 text-sm font-black text-slate-950 hover:bg-yellow-300">
              Rate technicians
            </button>}
          </header>
          <div className="space-y-5 p-4 sm:p-8">
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
              <aside className="min-w-0 space-y-4 lg:order-2">
            {selected.budget != null && (
              <section className="rounded-xl border border-yellow-200 bg-yellow-50 p-4">
                <h3 className="text-sm font-bold text-slate-800">Budget allocation</h3>
                <p className="mt-1 text-2xl font-black text-slate-950">{formatPeso(selected.budget, 2)}</p>
                {bookingContact && <div className="mt-3 border-t border-yellow-200 pt-3 text-sm text-slate-700">
                  <p className="font-semibold">Questions about the budget or want to request a discount? Contact Elettro admin.</p>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                    <a href={"mailto:" + bookingContact.email + "?subject=" + encodeURIComponent("Booking " + selected.reference)} className="break-all font-semibold underline">{bookingContact.email}</a>
                    <a href={"tel:" + bookingContact.phone.replace(/[^+\d]/g, "")} className="font-semibold underline">{bookingContact.phone}</a>
                    <a href={"sms:" + bookingContact.phone.replace(/[^+\d]/g, "")} className="font-semibold underline">Text admin</a>
                  </div>
                </div>}
              </section>
            )}
            {selectedDecision && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
              {selectedDecision === "CANCELLED" ? "Your booking has been cancelled." : "Budget accepted. Your project is ready for technician assignment."}
            </p>}
            {selected.awaitingClientDecision && !selectedDecision && (
              <section className="space-y-2 border-t border-slate-200 pt-4">
                {confirmCancellation ? <>
                  <p className="text-sm text-slate-700">Cancel booking {selected.reference}? Elettro will be notified that you declined the proposed budget.</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={Boolean(busyAction)} onClick={() => submitDecision("cancel")} className="rounded-lg bg-red-700 px-3 py-2 text-sm font-bold text-white hover:bg-red-800 disabled:opacity-60">{busyAction === "cancel" ? "Cancelling…" : "Confirm cancellation"}</button>
                    <button type="button" disabled={Boolean(busyAction)} onClick={() => { setConfirmCancellation(false); setDecisionError("") }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold">Keep booking</button>
                  </div>
                </> : <>
                  <p className="text-sm text-slate-700">Continue booking to accept this budget and move your booking into the project stage.</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={Boolean(busyAction)} onClick={() => submitDecision("continue")} className="rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">{busyAction === "continue" ? "Confirming?" : "Continue booking"}</button>
                    <button type="button" disabled={Boolean(busyAction)} onClick={() => setConfirmCancellation(true)} className="rounded-lg border border-red-200 px-3 py-2 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-60">Cancel booking</button>
                  </div>
                </>}
              </section>
            )}
            {decisionError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{decisionError}</p>}
            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
              <h3 className="text-base font-black">Project progress</h3>
              <Progress booking={selected} />
              {selected.latestUpdate && <p className="text-sm text-slate-600">{selected.latestUpdate.message} <time dateTime={selected.latestUpdate.createdAt}>{date(selected.latestUpdate.createdAt, true)}</time></p>}
            </section>
              </aside>
              <div className="min-w-0 space-y-4">
            <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
            <h3 className="text-base font-black">Booking overview</h3>
            <dl className="mt-4 grid gap-4 text-sm text-slate-700 sm:grid-cols-2 [&_dd]:mt-1 [&_dt]:text-slate-950">
              <div><dt className="font-bold">Booking type</dt><dd>{selected.siteVisit ? "Site visit" : selected.requestedWorkAt ? "Direct booking" : "Service booking"}</dd></div>
              {selected.siteVisit && <div>
                <dt className="font-bold">{selected.siteVisit.scheduledAt ? 'Confirmed site visit' : 'Requested site visit'}</dt>
                <dd>{visitDate.format(new Date(selected.siteVisit.scheduledAt ?? selected.siteVisit.requestedAt))} (PH time)</dd>
                {selected.siteVisit.technician && <dd>{selected.siteVisit.technician.name}</dd>}
                {!selected.siteVisit.scheduledAt && selected.status !== 'CANCELLED' && <dd>Awaiting confirmation</dd>}
              </div>}
              {selected.siteVisit?.feeSikatPayRequired && <div>
                <dt className="font-bold">Site visit fee (SikatPay)</dt>
                <dd>{selected.siteVisit.feeVerifiedAt ? "Payment confirmed" : "Awaiting payment confirmation"}</dd>
                {!selected.siteVisit.feeVerifiedAt && selected.status === "PENDING" && <dd>
                  <button type="button" disabled={openingPayment} onClick={() => void paySiteVisit(selected.id)} className="mt-2 rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">
                    {openingPayment ? "Checking SikatPay…" : "Open SikatPay checkout"}
                  </button>
                </dd>}
                {paymentError && <dd role="alert" className="mt-1 text-xs text-red-700">{paymentError}</dd>}
              </div>}
              {!selected.siteVisit?.feeSikatPayRequired && selected.siteVisit?.feePaymentReference && <div>
                <dt className="font-bold">₱{LEGACY_SITE_VISIT_FEE_PHP} site visit fee (GCash)</dt>
                <dd>{selected.siteVisit.feeVerifiedAt ? "Payment verified" : "Awaiting payment verification"}</dd>
                <dd className="break-all text-slate-600">Reference {selected.siteVisit.feePaymentReference}</dd>
              </div>}
              <div><dt className="font-bold">Project technicians</dt><dd>{technicianNames(selected)}</dd></div>
              <div><dt className="font-bold">Submitted</dt><dd>{date(selected.createdAt)}</dd></div>
              {(selected.project?.startDate || selected.project?.endDate) && <>
                <div><dt className="font-bold">Project started</dt><dd>{selected.project?.startDate ? date(selected.project.startDate, true) : 'Awaiting first progress report'}</dd></div>
                <div><dt className="font-bold">Project completed</dt><dd>{selected.project?.endDate ? date(selected.project.endDate, true) : 'In progress'}</dd></div>
              </>}
              {selected.requestedWorkAt ? <>
                <div><dt className="font-bold">Requested project start</dt><dd>{formatManilaSchedule(selected.requestedWorkAt)}</dd></div>
                {selected.startDate && <div><dt className="font-bold">{selected.status === "PENDING" && selectedDecision !== "APPROVED" ? "Proposed work schedule" : "Work schedule"}</dt><dd>{formatManilaSchedule(selected.startDate)}</dd></div>}
              </> : selected.startDate && <div><dt className="font-bold">Project start date</dt><dd>{date(selected.startDate)}</dd></div>}
              {selected.preferredProjectStartDate && <div><dt className="font-bold">Preferred project start date</dt><dd>{formatBookingDate(selected.preferredProjectStartDate)}</dd></div>}
            </dl>
            </section>
            {selected.project && <ProjectPaymentsPanel key={selected.id} bookingId={selected.id} viewer="CLIENT" />}
            {submittedDetails && <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"><h3 className="text-base font-black">Submitted details</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700">{submittedDetails}</p></section>}
            {!!selected.directWorkItems?.length && <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
              <h3 className="text-base font-black">Work checklist</h3>
              <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm text-slate-700">{selected.directWorkItems.map(item => <li key={item} className="break-words">{item}</li>)}</ol>
            </section>}
              </div>
            </div>
            {canRate && (
              <section ref={ratings} tabIndex={-1} aria-label="Rate your technicians" className="scroll-mt-56 space-y-3 rounded-2xl border border-yellow-200 bg-yellow-50 p-4 focus:outline focus:outline-2 focus:outline-yellow-500 sm:p-5">
                <h3 className="text-lg font-black">Rate your technicians</h3>
                {selected.assignedTechnicians.map(technician => <StaffRatingForm key={`${selected.id}-${technician.id}`} kind="booking" recordId={selected.id} staff={technician} rating={selected.staffRatings?.find(rating => rating.staffId === technician.id)} onSaved={onRatingSaved} />)}
              </section>
            )}
          </div>
        </>}
      </dialog>
    </>
  )
}
