'use client'

import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import { formatPeso } from '@/components/client/store/storeUtils'
import {
  PROJECT_PAYMENT_METHODS,
  type ProjectPaymentMethod,
  type ProjectPaymentRecord,
  type ProjectPaymentSummary,
  type ProjectPaymentType,
} from '@/lib/project-payments'

type Viewer = 'ADMIN' | 'CLIENT' | 'TECH'

const dateTime = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' })

function StatusPill({ payment }: { payment: ProjectPaymentRecord }) {
  return payment.status === 'RECEIVED'
    ? <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-900">Received</span>
    : <span className="inline-flex rounded-full bg-yellow-100 px-2.5 py-1 text-xs font-bold text-yellow-900">Awaiting technician</span>
}

export default function ProjectPaymentsPanel({ bookingId, viewer, currentUserId, id }: {
  bookingId: string
  viewer: Viewer
  currentUserId?: string
  id?: string
}) {
  const formId = useId()
  const [summary, setSummary] = useState<ProjectPaymentSummary | null>(null)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [technicianId, setTechnicianId] = useState('')
  const [type, setType] = useState<ProjectPaymentType>('PARTIAL')
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<ProjectPaymentMethod>('CASH')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/project-payments?bookingId=' + encodeURIComponent(bookingId), { cache: 'no-store' })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || 'Could not load payments.')
      setSummary(result)
      setLoadError('')
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load payments.')
    }
  }, [bookingId])

  useEffect(() => { void load() }, [load])

  const balance = summary?.totals.balance ?? null
  const effectiveAmount = type === 'FULL' && balance !== null ? balance.toFixed(2) : amount

  async function recordPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setActionError('')
    setNotice('')
    try {
      const response = await fetch('/api/project-payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId, technicianId, type, amount: Number(effectiveAmount), method, reference, note }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || 'Could not record the payment.')
      setSummary(result)
      setAmount('')
      setReference('')
      setNote('')
      setType('PARTIAL')
      setNotice('Payment recorded. The technician will confirm once they have received it.')
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not record the payment.')
    } finally {
      setBusy(false)
    }
  }

  async function markReceived(paymentId: string) {
    if (busy) return
    setBusy(true)
    setActionError('')
    setNotice('')
    try {
      const response = await fetch('/api/project-payments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentId, action: 'receive' }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || 'Could not confirm the payment.')
      if (result) setSummary(result)
      setNotice('Payment marked as received. The client and admin have been notified.')
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not confirm the payment.')
    } finally {
      setBusy(false)
    }
  }

  const heading = viewer === 'CLIENT' ? 'Project payments' : 'Client payments'
  const canRecord = viewer === 'CLIENT' && summary?.projectId && !summary.fullyPaid
    && summary.projectStatus !== 'CANCELLED' && summary.technicians.length > 0

  return (
    <section id={id} aria-labelledby={formId + '-title'} className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={formId + '-title'} className="text-lg font-black tracking-tight text-slate-950">{heading}</h2>
          <p className="mt-1 text-pretty text-sm leading-relaxed text-slate-600">
            {viewer === 'CLIENT' && 'Record each payment you hand to an assigned technician. They confirm once it is received.'}
            {viewer === 'TECH' && 'Confirm payments the client recorded as handed to you.'}
            {viewer === 'ADMIN' && 'Payments the client recorded and the technician confirmations for this project.'}
          </p>
        </div>
        {summary?.fullyPaid && <span className="rounded-full bg-emerald-700 px-3 py-1 text-xs font-bold text-white">Fully paid</span>}
      </div>

      {loadError && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{loadError}</p>}
      {!summary && !loadError && <div className="mt-4 h-24 animate-pulse rounded-xl bg-slate-100" />}

      {summary && <>
        <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm lg:grid-cols-4">
          <div><dt className="text-xs font-semibold text-slate-600">Budget</dt><dd className="mt-1 font-bold tabular-nums text-slate-950">{summary.budget != null ? formatPeso(summary.budget, 2) : 'Not set'}</dd></div>
          <div><dt className="text-xs font-semibold text-slate-600">Recorded by client</dt><dd className="mt-1 font-bold tabular-nums text-slate-950">{formatPeso(summary.totals.recorded, 2)}</dd></div>
          <div><dt className="text-xs font-semibold text-slate-600">Confirmed received</dt><dd className="mt-1 font-bold tabular-nums text-emerald-800">{formatPeso(summary.totals.received, 2)}</dd></div>
          <div><dt className="text-xs font-semibold text-slate-600">Remaining balance</dt><dd className="mt-1 font-bold tabular-nums text-slate-950">{summary.totals.balance != null ? formatPeso(summary.totals.balance, 2) : '—'}</dd></div>
        </dl>

        {notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}
        {actionError && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{actionError}</p>}

        {viewer === 'CLIENT' && !summary.projectId && <p className="mt-4 text-sm text-slate-600">Payments can be recorded once your booking becomes a project.</p>}
        {viewer === 'CLIENT' && summary.projectId && !summary.technicians.length && summary.projectStatus !== 'CANCELLED' && <p className="mt-4 text-sm text-slate-600">Payments can be recorded once a technician is assigned.</p>}

        {canRecord && (
          <form onSubmit={recordPayment} className="mt-4 grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
            <fieldset className="sm:col-span-2">
              <legend className="text-xs font-bold text-slate-700">Payment type</legend>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {(['PARTIAL', 'FULL'] as const).map(option => (
                  <label key={option} className={`flex cursor-pointer flex-col rounded-xl border p-3 text-sm ${type === option ? 'border-emerald-700 bg-emerald-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                    <span className="flex items-center gap-2 font-bold text-slate-950">
                      <input type="radio" name={formId + '-type'} value={option} checked={type === option} onChange={() => setType(option)} className="accent-emerald-700" />
                      {option === 'FULL' ? 'Full payment' : 'Partial payment'}
                    </span>
                    <span className="mt-1 text-xs text-slate-600">{option === 'FULL' ? (balance !== null ? `Settles the remaining ${formatPeso(balance, 2)}` : 'Settles the project in full') : 'Pay part of the balance now'}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label htmlFor={formId + '-tech'} className="text-xs font-bold text-slate-700">Technician who received it</label>
              <select id={formId + '-tech'} required value={technicianId} onChange={event => setTechnicianId(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="">Select technician</option>
                {summary.technicians.map(tech => <option key={tech.id} value={tech.id}>{tech.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor={formId + '-amount'} className="text-xs font-bold text-slate-700">Amount (PHP)</label>
              <input id={formId + '-amount'} type="number" inputMode="decimal" required min="0.01" step="0.01"
                max={balance !== null ? balance : undefined}
                readOnly={type === 'FULL' && balance !== null} value={effectiveAmount} onChange={event => setAmount(event.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums read-only:bg-slate-100" />
            </div>
            <div>
              <label htmlFor={formId + '-method'} className="text-xs font-bold text-slate-700">Method</label>
              <select id={formId + '-method'} value={method} onChange={event => setMethod(event.target.value as ProjectPaymentMethod)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                {Object.entries(PROJECT_PAYMENT_METHODS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor={formId + '-reference'} className="text-xs font-bold text-slate-700">Reference (optional)</label>
              <input id={formId + '-reference'} maxLength={80} value={reference} onChange={event => setReference(event.target.value)} placeholder="Receipt or transaction no." className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor={formId + '-note'} className="text-xs font-bold text-slate-700">Note (optional)</label>
              <textarea id={formId + '-note'} maxLength={500} rows={2} value={note} onChange={event => setNote(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
            </div>
            <button type="submit" disabled={busy || !technicianId || !effectiveAmount} className="rounded-xl bg-yellow-400 px-4 py-2.5 text-sm font-black text-slate-950 hover:bg-yellow-300 disabled:opacity-50 sm:col-span-2 sm:justify-self-start">
              {busy ? 'Recording…' : 'Record payment'}
            </button>
          </form>
        )}

        {!summary.payments.length
          ? <p className="mt-4 text-sm text-slate-600">No payments recorded yet.</p>
          : (
            <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
              {summary.payments.map(payment => {
                const canConfirm = viewer === 'TECH' && payment.status === 'PENDING' && payment.technician.id === currentUserId
                return (
                  <li key={payment.id} className="flex flex-wrap items-start justify-between gap-3 p-3 text-sm sm:p-4">
                    <div className="min-w-0">
                      <p className="font-bold tabular-nums text-slate-950">
                        {formatPeso(payment.amount, 2)}
                        <span className="ml-2 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{payment.type === 'FULL' ? 'Full' : 'Partial'}</span>
                      </p>
                      <p className="mt-1 break-words text-xs leading-relaxed text-slate-600">
                        {viewer !== 'CLIENT' && <>{payment.client.name} → </>}{payment.technician.name} · {PROJECT_PAYMENT_METHODS[payment.method]}
                        {payment.reference && <> · Ref {payment.reference}</>}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Recorded {dateTime.format(new Date(payment.createdAt))}
                        {payment.receivedAt && <> · Received {dateTime.format(new Date(payment.receivedAt))}</>}
                      </p>
                      {payment.note && <p className="mt-1 whitespace-pre-wrap break-words text-xs text-slate-700">{payment.note}</p>}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <StatusPill payment={payment} />
                      {canConfirm && (
                        <button type="button" disabled={busy} onClick={() => void markReceived(payment.id)} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50">
                          Mark received
                        </button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
      </>}
    </section>
  )
}
