"use client"

import { useEffect, useRef, useState } from "react"
import StaffRatingForm, { type StaffRating } from "./StaffRatingForm"
import { formatManilaSchedule } from "@/lib/site-visit"

export type ClientBooking = {
  id: string
  reference: string
  title: string
  description: string | null
  status: string
  startDate: string | null
  requestedWorkAt?: string | null
  siteVisit?: { requestedAt: string; scheduledAt: string | null; technician: { name: string } | null } | null
  createdAt: string
  assignedTechnicians: { id: string; name: string }[]
  latestUpdate: { message: string; createdAt: string } | null
  progress: number | null
  staffRatings?: StaffRating[]
}

export const bookingLabels: Record<string, string> = {
  PENDING: "Under review", APPROVED: "Approved", ASSIGNED: "Technician assigned",
  IN_PROGRESS: "In progress", COMPLETED: "Completed", CANCELLED: "Cancelled",
}

const visitDate = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' })

function date(value: string, time = false) {
  return new Intl.DateTimeFormat(undefined, time ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" }).format(new Date(value))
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

export default function ClientBookingsTable({ bookings, emptyMessage, onRatingSaved }: { bookings: ClientBooking[]; emptyMessage: string; onRatingSaved: () => Promise<void> }) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const selected = bookings.find(booking => booking.id === selectedId)
  const submittedDetails = selected?.description?.replace(
    /^(Selected offerings:[^\r\n]*\r?\n)(?:Offering prices:[^\r\n]*\r?\n)?(?:Estimated partial amount:[^\r\n]*\r?\n)?/m,
    '$1',
  )

  useEffect(() => {
    if (selected && !dialog.current?.open) dialog.current?.showModal()
    if (!selected && dialog.current?.open) dialog.current.close()
  }, [selected])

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
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800">{bookingLabels[booking.status] || booking.status}</span>
            </div>
            <p className="break-words text-sm text-slate-700"><span className="font-semibold">Technician</span> · {technicianNames(booking)}</p>
            <Progress booking={booking} />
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
                <td className="px-4 py-4"><span className="inline-block rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800">{bookingLabels[booking.status] || booking.status}</span></td>
                <td className="min-w-32 break-words px-4 py-4 text-slate-700">{technicianNames(booking)}</td>
                <td className="w-40 px-4 py-4"><Progress booking={booking} /></td>
                <td className="px-4 py-4"><button type="button" aria-haspopup="dialog" aria-label={`View details for ${booking.reference}`} onClick={() => setSelectedId(booking.id)} className="whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100">View details</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dialog ref={dialog} aria-labelledby="client-booking-title" onClose={() => setSelectedId(null)} className="m-auto max-h-[85dvh] w-[calc(100%_-_2rem)] max-w-xl overflow-y-auto overscroll-contain rounded-2xl bg-white p-0 shadow-2xl backdrop:bg-slate-950/60">
        {selected && <>
          <header className="sticky top-0 flex items-start justify-between gap-3 border-b border-slate-200 bg-white p-4 sm:p-5">
            <div><p className="text-xs font-semibold text-cyan-800">{selected.reference}</p><h2 id="client-booking-title" className="mt-1 break-words text-lg font-black text-slate-900">{selected.title}</h2></div>
            <button type="button" onClick={() => dialog.current?.close()} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold">Close</button>
          </header>
          <div className="space-y-4 p-4 sm:p-5">
            <dl className="grid gap-3 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-2">
              <div><dt className="font-bold">Status</dt><dd>{bookingLabels[selected.status] || selected.status}</dd></div>
              {selected.siteVisit && <div>
                <dt className="font-bold">{selected.siteVisit.scheduledAt ? 'Confirmed site visit' : 'Requested site visit'}</dt>
                <dd>{visitDate.format(new Date(selected.siteVisit.scheduledAt ?? selected.siteVisit.requestedAt))} (PH time)</dd>
                {selected.siteVisit.technician && <dd>{selected.siteVisit.technician.name}</dd>}
                {!selected.siteVisit.scheduledAt && selected.status !== 'CANCELLED' && <dd>Awaiting confirmation</dd>}
              </div>}
              <div><dt className="font-bold">Assigned technician</dt><dd>{technicianNames(selected)}</dd></div>
              <div><dt className="font-bold">Submitted</dt><dd>{date(selected.createdAt)}</dd></div>
              {selected.requestedWorkAt ? <>
                <div><dt className="font-bold">Requested work schedule</dt><dd>{formatManilaSchedule(selected.requestedWorkAt)}</dd></div>
                {selected.startDate && <div><dt className="font-bold">Confirmed work schedule</dt><dd>{formatManilaSchedule(selected.startDate)}</dd></div>}
              </> : <div><dt className="font-bold">Preferred date</dt><dd>{selected.startDate ? date(selected.startDate) : "Not set"}</dd></div>}
            </dl>
            <section className="space-y-2 rounded-xl border border-slate-200 p-3">
              <h3 className="text-sm font-bold">Project progress</h3>
              <Progress booking={selected} />
              {selected.latestUpdate && <p className="text-sm text-slate-600">{selected.latestUpdate.message} <time dateTime={selected.latestUpdate.createdAt}>{date(selected.latestUpdate.createdAt, true)}</time></p>}
            </section>
            {submittedDetails && <section><h3 className="text-sm font-bold">Submitted details</h3><p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700">{submittedDetails}</p></section>}
            {selected.status === "COMPLETED" && selected.assignedTechnicians.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-sm font-bold">Rate your technicians</h3>
                {selected.assignedTechnicians.map(technician => <StaffRatingForm key={`${selected.id}-${technician.id}`} kind="booking" recordId={selected.id} staff={technician} rating={selected.staffRatings?.find(rating => rating.staffId === technician.id)} onSaved={onRatingSaved} />)}
              </section>
            )}
          </div>
        </>}
      </dialog>
    </>
  )
}
