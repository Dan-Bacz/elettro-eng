"use client"

import { useId, useState, type FormEvent } from "react"

export type StaffRating = { staffId: string; stars: number; comment: string | null }

export default function StaffRatingForm({ kind, recordId, staff, rating, onSaved }: {
  kind: "booking" | "order"
  recordId: string
  staff: { id: string; name: string }
  rating?: StaffRating
  onSaved: () => Promise<void>
}) {
  const id = useId()
  const [saved, setSaved] = useState(rating)
  const [stars, setStars] = useState(rating?.stars ?? 0)
  const [comment, setComment] = useState(rating?.comment ?? "")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!stars || busy) return
    setBusy(true)
    setMessage("")
    setError("")
    try {
      const response = await fetch("/api/client/staff-ratings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, recordId, staffId: staff.id, stars, comment }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || "Unable to save your rating.")
      setSaved(data.rating)
      setMessage("Your rating was saved.")
      await onSaved()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save your rating.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <details className="rounded-xl border border-slate-200 bg-white p-3">
      <summary className="cursor-pointer text-sm font-semibold text-slate-900">
        {saved ? "Edit rating for" : "Rate"} {staff.name}
        {saved && <span className="ml-2 whitespace-nowrap text-amber-800">{saved.stars}/5</span>}
      </summary>
      <form onSubmit={submit} className="mt-3 space-y-3">
        <fieldset disabled={busy} className="space-y-2">
          <legend className="text-xs font-semibold text-slate-700">Performance rating</legend>
          <div className="flex flex-wrap gap-1">
            {[1, 2, 3, 4, 5].map(value => (
              <label key={value} className="cursor-pointer">
                <input type="radio" name={id} value={value} checked={stars === value} onChange={() => setStars(value)} className="peer sr-only" />
                <span className={`flex h-9 w-9 items-center justify-center rounded-lg border text-xl peer-focus-visible:ring-2 peer-focus-visible:ring-cyan-700 ${value <= stars ? "border-amber-300 bg-amber-50 text-amber-700" : "border-slate-200 text-slate-500"}`} aria-hidden="true">★</span>
                <span className="sr-only">{value} {value === 1 ? "star" : "stars"}</span>
              </label>
            ))}
          </div>
          <label className="block text-xs font-semibold text-slate-700">
            Comment (optional)
            <textarea value={comment} onChange={event => setComment(event.target.value)} maxLength={500} rows={2} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" />
          </label>
        </fieldset>
        <button type="submit" disabled={busy || !stars} className="rounded-lg bg-cyan-800 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{busy ? "Saving…" : "Save rating"}</button>
        {message && <p role="status" className="text-xs text-emerald-800">{message}</p>}
        {error && <p role="alert" className="text-xs text-red-800">{error}</p>}
      </form>
    </details>
  )
}
