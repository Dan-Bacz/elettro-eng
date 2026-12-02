'use client'

import { useState, type FormEvent } from 'react'
import { manilaVisitInput } from '@/lib/site-visit'
import { SITE_VISIT_FEE_PHP } from '@/lib/site-visit-fee'

export type SiteVisitRecord = {
  bookingId: string
  requestedAt: string
  scheduledAt: string | null
  technicianId: string | null
  submittedAt: string | null
  feePaymentReference?: string | null
  feeVerifiedAt?: string | null
  feeSikatPayRequired?: boolean
  feeSikatPayPaymentId?: string | null
  findings: string | null
  materials: string | null
  tasks: string[]
  technician: { name: string } | null
  booking: { title: string; description: string | null; status: string; client: { name: string; phone: string | null } }
}

const time = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' })
const control = 'mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm'

export default function SiteVisitAudit({ visit, technicians, onSaved }: {
  visit: SiteVisitRecord
  technicians?: { id: string; name: string }[]
  onSaved: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const admin = technicians !== undefined
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    await save(admin ? 'assign' : 'submit', fields)
  }

  async function save(action: string, fields: Record<string, FormDataEntryValue> = {}) {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/site-visits', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, bookingId: visit.bookingId, action }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || 'Could not save the site visit.')
      await onSaved()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save the site visit.')
    } finally {
      setBusy(false)
    }
  }

  const closed = visit.booking.status !== 'PENDING'
  const needsFeeVerification = admin && Boolean((visit.feeSikatPayRequired || visit.feePaymentReference) && !visit.feeVerifiedAt)
  return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
    <h2 className="text-sm font-black text-slate-900">{admin ? 'Site visit and audit' : visit.booking.title}</h2>
    {!admin && <>
      <p className="text-sm">{visit.booking.client.name}{visit.booking.client.phone ? ' / ' + visit.booking.client.phone : ''}</p>
      <p className="whitespace-pre-wrap break-words text-sm text-slate-600">{visit.booking.description}</p>
    </>}
    <p className="text-sm"><strong>Requested site visit</strong> {time.format(new Date(visit.requestedAt))} (PH time)</p>
    <p className="text-sm"><strong>Confirmed site visit</strong> {visit.scheduledAt ? time.format(new Date(visit.scheduledAt)) : 'Awaiting confirmation'}</p>
    {visit.technician && <p className="text-sm"><strong>Visit technician</strong> {visit.technician.name}</p>}
    {admin && visit.feeSikatPayRequired && <div className="space-y-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm">
      <p className="font-bold">₱{SITE_VISIT_FEE_PHP} site visit fee (SikatPay)</p>
      <p>{visit.feeVerifiedAt ? 'Payment confirmed by SikatPay' : 'Awaiting SikatPay confirmation'}</p>
      {visit.feeSikatPayPaymentId && <p className="break-all">Payment ID <strong>{visit.feeSikatPayPaymentId}</strong></p>}
    </div>}
    {admin && !visit.feeSikatPayRequired && visit.feePaymentReference && <div className="space-y-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm">
      <p className="break-all">Reference <strong>{visit.feePaymentReference}</strong></p>
      {visit.feeVerifiedAt ? <p className="font-semibold text-emerald-800">Payment verified</p> : <>
        <p>Match the reference and amount against the received GCash transfer.</p>
        {!closed && <button type="button" disabled={busy} onClick={() => save('verify-fee')} className="rounded-lg bg-blue-700 px-3 py-2 font-bold text-white disabled:opacity-50">
          {busy ? 'Saving...' : 'Verify received payment'}
        </button>}
      </>}
    </div>}
    {visit.submittedAt ? <div className="space-y-2 border-t pt-3 text-sm">
      <p className="font-semibold text-emerald-800">Audit submitted {time.format(new Date(visit.submittedAt))}</p>
      <p className="whitespace-pre-wrap break-words"><strong>Findings and scope</strong><br />{visit.findings}</p>
      {visit.materials && <p className="whitespace-pre-wrap break-words"><strong>Materials and quantities</strong><br />{visit.materials}</p>}
      <h3 className="font-bold">Project work checklist</h3>
      <ol className="list-decimal space-y-1 pl-5">{visit.tasks.map(task => <li key={task}>{task}</li>)}</ol>
    </div> : closed ? <p className="text-sm text-slate-600">This visit is closed.</p> : needsFeeVerification ? <p className="text-sm text-slate-600">The fee must be confirmed before the visit can be assigned.</p> :
      <form className="space-y-3" onSubmit={submit}>
        {admin ? <>
          <label className="block text-sm font-semibold">Visit technician
            <select name="technicianId" defaultValue={visit.technicianId ?? ''} required className={control}>
              <option value="">Select a technician</option>{technicians.map(technician => <option key={technician.id} value={technician.id}>{technician.name}</option>)}
            </select>
          </label>
          <label className="block text-sm font-semibold">Confirm date and time (PH time)
            <input required type="datetime-local" name="schedule" defaultValue={manilaVisitInput(visit.scheduledAt ?? visit.requestedAt)} className={control} />
          </label>
        </> : <>
          <label className="block text-sm font-semibold">Findings, site details and recommended scope
            <textarea required name="findings" rows={4} maxLength={6000} className={control} />
          </label>
          <label className="block text-sm font-semibold">Materials, estimated quantities and price references
            <textarea name="materials" rows={3} maxLength={6000} className={control} />
          </label>
          <label className="block text-sm font-semibold">Work to be completed (one task per line)
            <textarea required name="tasks" rows={5} maxLength={15050} className={control} />
          </label>
        </>}
        <button disabled={busy} className="rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold disabled:opacity-50">
          {busy ? 'Saving...' : admin ? 'Confirm site visit assignment' : 'Submit site visit audit'}
        </button>
      </form>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </section>
}
