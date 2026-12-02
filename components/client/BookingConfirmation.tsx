"use client"

import { useEffect, useRef } from "react"

export default function BookingConfirmation({ reference }: { reference: string }) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const modal = dialog.current
    if (modal && !modal.open) modal.showModal()
  }, [])

  function clearConfirmation() {
    const url = new URL(window.location.href)
    url.searchParams.delete("submitted")
    url.searchParams.delete("visitPayment")
    window.history.replaceState(window.history.state, "", url)
  }

  return (
    <dialog ref={dialog} onClose={clearConfirmation} aria-labelledby="booking-success-title" aria-describedby="booking-success-details" className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-md rounded-[1.75rem] border border-slate-200 bg-white p-6 text-slate-950 shadow-2xl backdrop:bg-slate-950/60 backdrop:backdrop-blur-sm sm:p-8">
      <span aria-hidden className="grid size-12 place-items-center rounded-full bg-emerald-100 text-xl font-black text-emerald-800">✓</span>
      <h2 id="booking-success-title" className="mt-4 text-2xl font-black tracking-tight">Booking successfully submitted</h2>
      <p id="booking-success-details" className="mt-2 text-sm leading-relaxed text-slate-600">Your request is under review. Check My Bookings for updates on your schedule.</p>
      <div className="mt-5 rounded-xl bg-[#f5f5ef] px-4 py-3">
        <p className="text-sm font-medium text-slate-600">Booking reference</p>
        <p className="mt-1 font-black tracking-wide">{reference}</p>
      </div>
      <button type="button" autoFocus onClick={() => dialog.current?.close()} className="mt-6 w-full rounded-xl bg-yellow-400 px-5 py-3 text-sm font-black text-slate-950 transition-colors hover:bg-yellow-300">Done</button>
    </dialog>
  )
}
