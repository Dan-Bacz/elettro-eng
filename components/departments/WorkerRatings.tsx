'use client'

import { useEffect, useState } from 'react'

type Rating = { id: string; stars: number; comment: string | null; reference: string; updatedAt: string }
const reviewDate = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' })

export default function WorkerRatings() {
  const [ratings, setRatings] = useState<Rating[] | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch('/api/staff/ratings', { signal: controller.signal })
        const payload = await response.json()
        if (!response.ok) throw new Error(payload.error || 'Could not load your ratings.')
        if (!controller.signal.aborted) setRatings(payload.ratings)
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Could not load your ratings.')
      }
    }
    void load()
    return () => controller.abort()
  }, [attempt])

  const average = ratings?.length
    ? (ratings.reduce((sum, rating) => sum + rating.stars, 0) / ratings.length).toFixed(1)
    : null

  return (
    <section aria-labelledby="worker-ratings" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="worker-ratings" className="text-lg font-bold text-slate-950">My ratings</h2>
          <p className="mt-1 text-sm text-slate-600">Client feedback on your completed work.</p>
        </div>
        {average && ratings && <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2">
          <p className="text-xl font-bold tabular-nums text-amber-900"><span aria-hidden="true">★ </span>{average}<span className="text-sm"> / 5</span></p>
          <p className="text-xs font-medium text-amber-900">{ratings.length} {ratings.length === 1 ? 'rating' : 'ratings'}</p>
        </div>}
      </header>
      {error ? <div className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">
        <p role="alert">{error}</p>
        <button type="button" onClick={() => { setError(''); setAttempt(current => current + 1) }} className="mt-2 font-semibold underline">Try again</button>
      </div> : ratings === null ? <p role="status" className="mt-4 text-sm text-slate-600">Loading ratings…</p>
        : ratings.length === 0 ? <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">You haven’t received any ratings yet.</p>
        : <ul className="mt-3 divide-y divide-slate-100">
          {ratings.map(rating => <li key={rating.id} className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-900">{rating.reference}</p>
              <span role="img" aria-label={`${rating.stars} out of 5 stars`} className="text-sm tracking-wider">
                <span aria-hidden="true" className="text-amber-700">{'★'.repeat(rating.stars)}</span>
                <span aria-hidden="true" className="text-slate-500">{'☆'.repeat(5 - rating.stars)}</span>
              </span>
            </div>
            <time dateTime={rating.updatedAt} className="mt-1 block text-xs text-slate-600">{reviewDate.format(new Date(rating.updatedAt))}</time>
            {rating.comment && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-800">{rating.comment}</p>}
          </li>)}
        </ul>}
    </section>
  )
}
