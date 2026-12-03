'use client'

import { useState, type FormEvent } from 'react'
import { manilaVisitInput } from '@/lib/site-visit'
import BookingMaterialsEditor from '@/components/BookingMaterialsEditor'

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
  const [tasks, setTasks] = useState<string[]>([])
  const [taskText, setTaskText] = useState('')
  const [materials, setMaterials] = useState<string[]>([])
  const [materialName, setMaterialName] = useState('')
  const [started, setStarted] = useState(false)
  const admin = technicians !== undefined

  function addTask() {
    const task = taskText.trim()
    if (!task || tasks.length >= 50) return
    if (tasks.includes(task)) {
      setError('This work item is already on the checklist.')
      return
    }
    setTasks([...tasks, task])
    setTaskText('')
    setError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    if (!admin && (!tasks.length || taskText.trim())) {
      setError(taskText.trim() ? 'Add the work item you typed before submitting.' : 'Add at least one work item before submitting.')
      return
    }
    const materialsText = materials.join('\n')
    if (!admin && (materialName.trim() || materialsText.length > 6000)) {
      setError(materialName.trim() ? 'Add the material you typed before submitting.' : 'Shorten the materials list to 6,000 characters or fewer.')
      return
    }
    await save(admin ? 'assign' : 'submit', admin ? fields : { ...fields, tasks, materials: materialsText })
  }

  async function save(action: string, fields: Record<string, FormDataEntryValue | string[]> = {}) {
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
  return <section className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-5">
    <h2 className="[overflow-wrap:anywhere] text-base font-black text-slate-900">{admin ? 'Site visit and audit' : visit.booking.title}</h2>
    {!admin && <>
      <p className="[overflow-wrap:anywhere] text-sm">{visit.booking.client.name}{visit.booking.client.phone ? ' / ' + visit.booking.client.phone : ''}</p>
      <p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-sm text-slate-600">{visit.booking.description}</p>
    </>}
    <p className="text-sm"><strong>Requested site visit</strong> {time.format(new Date(visit.requestedAt))} (PH time)</p>
    <p className="text-sm"><strong>Confirmed site visit</strong> {visit.scheduledAt ? time.format(new Date(visit.scheduledAt)) : 'Awaiting confirmation'}</p>
    {visit.technician && <p className="text-sm"><strong>Visit technician</strong> {visit.technician.name}</p>}
    {admin && visit.feeSikatPayRequired && <div className="space-y-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm">
      <p className="font-bold">Site visit fee (SikatPay)</p>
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
      <p className="whitespace-pre-wrap [overflow-wrap:anywhere]"><strong>Findings and scope</strong><br />{visit.findings}</p>
      {visit.materials && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]"><strong>Materials and quantities</strong><br />{visit.materials}</p>}
      <h3 className="font-bold">Project work checklist</h3>
      <ol className="list-decimal space-y-1 pl-5 [overflow-wrap:anywhere]">{visit.tasks.map(task => <li key={task}>{task}</li>)}</ol>
    </div> : closed ? <p className="text-sm text-slate-600">This visit is closed.</p> : needsFeeVerification ? <p className="text-sm text-slate-600">The fee must be confirmed before the visit can be assigned.</p> : !admin && !started ? (
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-slate-50 p-4">
        <div>
          <h3 className="font-bold text-slate-900">Site visit audit</h3>
          <p className="mt-1 text-sm text-slate-600">Record your findings, materials, and project checklist.</p>
        </div>
        <button type="button" onClick={() => setStarted(true)} className="min-h-11 w-full rounded-xl bg-yellow-400 px-4 py-2.5 sm:w-auto text-sm font-bold text-slate-950 hover:bg-yellow-300">Start site visit</button>
      </div>
    ) :
      <form className="space-y-3" onSubmit={submit}>
        {admin ? <>
          {visit.technicianId ? <>
            <input type="hidden" name="technicianId" value={visit.technicianId} />
            <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">Technician assignment is locked. You can update the visit schedule here.</p>
          </> : <label className="block text-sm font-semibold">Visit technician
            <select name="technicianId" defaultValue={visit.technicianId ?? ''} required className={control}>
              <option value="">Select a technician</option>{technicians.map(technician => <option key={technician.id} value={technician.id}>{technician.name}</option>)}
            </select>
          </label>}
          <label className="block text-sm font-semibold">Confirm date and time (PH time)
            <input required type="datetime-local" name="schedule" defaultValue={manilaVisitInput(visit.scheduledAt ?? visit.requestedAt)} className={control} />
          </label>
        </> : <>
          <label className="block text-sm font-semibold">Findings, site details and recommended scope
            <textarea required name="findings" rows={4} maxLength={6000} className={control} />
          </label>
          <BookingMaterialsEditor title="Materials needed" items={materials} searchInventory disabled={busy}
            draftName={materialName} onDraftNameChange={setMaterialName} onChange={items => { setMaterials(items); setError('') }} />
          <fieldset className="min-w-0 space-y-2 rounded-xl border border-slate-200 p-3">
            <legend className="px-1 text-sm font-bold">Work to be completed</legend>
            <p className="text-xs text-slate-600">Add each item separately. The project technician will check off these items in My Jobs.</p>
            {tasks.length > 0 && <ol className="divide-y divide-slate-200">
              {tasks.map((task) => <li key={task} className="flex items-start justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 break-words">{task}</span>
                <button type="button" disabled={busy} aria-label={`Remove ${task}`} onClick={() => {
                  setTasks(tasks.filter(item => item !== task))
                  setError('')
                }} className="shrink-0 font-semibold text-red-700 disabled:opacity-50">Remove</button>
              </li>)}
            </ol>}
            <label htmlFor={`visit-task-${visit.bookingId}`} className="block text-sm font-semibold">New work item</label>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input id={`visit-task-${visit.bookingId}`} value={taskText} maxLength={300} disabled={busy || tasks.length >= 50}
                onChange={event => setTaskText(event.target.value)} onKeyDown={event => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    event.preventDefault()
                    addTask()
                  }
                }} className="w-full min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <button type="button" disabled={busy || !taskText.trim() || tasks.length >= 50} onClick={addTask} className="min-h-11 rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold disabled:opacity-50">Add work item</button>
            </div>
            <p className="text-xs text-slate-600">{tasks.length} of 50 work items added</p>
          </fieldset>
        </>}
        <button disabled={busy} className="min-h-11 w-full rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold sm:w-auto disabled:opacity-50">
          {busy ? 'Saving...' : admin ? (visit.technicianId ? 'Update visit schedule' : 'Confirm site visit assignment') : 'Submit site visit audit'}
        </button>
      </form>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </section>
}
