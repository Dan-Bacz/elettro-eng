'use client'

import { useState } from 'react'
import Link from 'next/link'
import { maxServiceAttachments, maxServiceAttachmentBytes, requiredServiceFields, serviceAttachmentTypes, serviceRequestLabels, serviceRequestSteps, type RequestDetails, type ServiceCatalogDetails, type ServiceField } from '@/lib/service-request-fields'

const fieldClass = 'mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm'
const primary = 'rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50'
const secondary = 'rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold disabled:opacity-50'
const required: readonly ServiceField[] = requiredServiceFields

type Attachment = { id: string; filename: string }

export default function ServiceRequestWizard({ id, slug, catalog, initial, initialAttachments }: {
  id: string; slug: string; catalog: ServiceCatalogDetails; initial: RequestDetails; initialAttachments: Attachment[]
}) {
  const [step, setStep] = useState(0)
  const [details, setDetails] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reference, setReference] = useState('')
  const [saved, setSaved] = useState(initialAttachments)
  const [removed, setRemoved] = useState<string[]>([])
  const [files, setFiles] = useState<{ id: string; file: File }[]>([])
  const current = serviceRequestSteps[step]
  const retained = saved.filter(file => !removed.includes(file.id))

  function attachmentPayload(id: string, file: File) {
    return new Promise<{ id: string; filename: string; mediaType: string; base64: string }>((resolve, reject) => {
      const reader = new FileReader()
      reader.onerror = () => reject(new Error('Could not read the attachment.'))
      reader.onload = () => resolve({ id, filename: file.name, mediaType: file.type, base64: String(reader.result).split(',')[1] })
      reader.readAsDataURL(file)
    })
  }

  async function save(action: 'save' | 'submit') {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const uploads = await Promise.all(files.map(({ id, file }) => attachmentPayload(id, file)))
      const response = await fetch('/api/client/service-requests', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, slug, action, files: uploads, removed, details: { ...details, acknowledgedTerms: catalog.terms ?? '' } }),
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error)
      if (payload.submitted) setReference(payload.reference)
      else {
        setSaved(payload.attachments)
        setRemoved([])
        setFiles([])
        setNotice('Draft saved. You can resume it from My Service Requests.')
      }
    } catch (failure) {
      setError(failure instanceof Error && failure.message ? failure.message : 'Could not save your request.')
    } finally {
      setBusy(false)
    }
  }

  if (reference) return <div className="rounded-xl border bg-white p-6">
    <h2 className="text-lg font-bold">Request submitted</h2>
    <p className="my-3 break-all">Reference {reference}</p>
    <Link className="font-semibold underline" href="/client/service-requests">View my service requests</Link>
  </div>

  function field(key: ServiceField) {
    const value = details.answers[key] ?? ''
    const update = (value: string) => setDetails(previous => ({ ...previous, answers: { ...previous.answers, [key]: value } }))
    const choices = key === 'option' ? catalog.options : key === 'propertyType' ? catalog.propertyTypes : key === 'priority' ? ['Routine', 'Time-sensitive'] : undefined
    const multiline = ['description', 'outcome', 'address', 'additional'].includes(key)
    const type = key.endsWith('Date') ? 'date' : key === 'inspectionTime' ? 'time' : key === 'email' ? 'email' : key === 'phone' ? 'tel' : 'text'
    const props = { value, className: fieldClass, required: required.includes(key) }
    return <label key={key} className="block text-sm font-semibold">
      {serviceRequestLabels[key]}{props.required ? ' *' : ''}
      {choices?.length ? <select {...props} onChange={event => update(event.target.value)}>
        <option value="">Select an option</option>
        {choices.map(choice => <option key={choice}>{choice}</option>)}
      </select> : multiline ? <textarea {...props} rows={3} maxLength={4000} onChange={event => update(event.target.value)} /> :
        <input {...props} type={type} maxLength={300} onChange={event => update(event.target.value)} />}
    </label>
  }

  return <form className="space-y-5 rounded-xl border bg-white p-6" onSubmit={event => {
    event.preventDefault()
    if (current) { setError(''); setStep(step + 1) }
    else void save('submit')
  }}>
    <p className="text-sm text-slate-600">Step {step + 1} of 5</p>
    <h2 className="text-xl font-bold">{current?.title ?? 'Review and submit'}</h2>
    {current ? <>
      {step === 3 && <p className="text-sm text-slate-600">Preferred times are in Asia/Manila and are subject to confirmation.</p>}
      <div className="grid gap-4 sm:grid-cols-2">{current.fields.map(field)}</div>
      {step === 2 && catalog.requirements?.map(label => <label key={label} className="block text-sm font-semibold">
        {label}
        <textarea className={fieldClass} maxLength={1500} rows={2} value={details.requirements[label] ?? ''} onChange={event => {
          const value = event.target.value
          setDetails(previous => ({ ...previous, requirements: { ...previous.requirements, [label]: value } }))
        }} />
      </label>)}
      {step === 2 && <div className="space-y-2">
        <label className="block text-sm font-semibold">Supporting photos or documents
          <input type="file" multiple accept={serviceAttachmentTypes.join(',')} disabled={busy} className={fieldClass} onChange={event => {
            const incoming = Array.from(event.currentTarget.files ?? [])
            event.currentTarget.value = ''
            if (incoming.length + retained.length + files.length > maxServiceAttachments ||
                incoming.some(file => file.name.length > 180 || file.size > maxServiceAttachmentBytes || !serviceAttachmentTypes.some(type => type === file.type))) {
              setError('Attach up to three JPEG, PNG, or PDF files of 1 MB each.')
              return
            }
            setError('')
            setFiles(previous => [...previous, ...incoming.map(file => ({ id: crypto.randomUUID(), file }))])
          }} />
        </label>
        <p className="text-xs text-slate-600">Up to three JPEG, PNG or PDF files, 1 MB each.</p>
        {retained.map(file => <div key={file.id} className="flex gap-3 text-sm">
          <a href={'/api/service-request-attachments/' + file.id} className="break-all underline">{file.filename}</a>
          <button type="button" disabled={busy} onClick={() => setRemoved(previous => [...previous, file.id])}>Remove</button>
        </div>)}
        {files.map(({ id, file }) => <div key={id} className="flex gap-3 text-sm">
          <span className="break-all">{file.name}</span>
          <button type="button" disabled={busy} onClick={() => setFiles(previous => previous.filter(item => item.id !== id))}>Remove</button>
        </div>)}
      </div>}
    </> : <>
      <dl className="grid gap-3 sm:grid-cols-2">
        {Object.entries(details.answers).filter(([, value]) => value).map(([key, value]) => <div key={key}>
          <dt className="font-semibold">{serviceRequestLabels[key as ServiceField]}</dt>
          <dd className="whitespace-pre-wrap break-words text-sm text-slate-700">{value}</dd>
        </div>)}
        {catalog.requirements?.map(label => details.requirements[label] && <div key={label}>
          <dt className="font-semibold">{label}</dt><dd className="whitespace-pre-wrap break-words text-sm">{details.requirements[label]}</dd>
        </div>)}
      </dl>
      {(retained.length > 0 || files.length > 0) && <p className="break-words text-sm">
        <strong>Attachments</strong> {[...retained.map(file => file.filename), ...files.map(({ file }) => file.name)].join(', ')}
      </p>}
      {catalog.terms && <p className="whitespace-pre-wrap text-sm">{catalog.terms}</p>}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" required checked={details.termsAcknowledged} onChange={event => {
          const checked = event.target.checked
          setDetails(previous => ({ ...previous, termsAcknowledged: checked }))
        }} />
        I reviewed my request{catalog.terms ? ' and acknowledge the service terms above' : ' and understand that any inspection time is subject to confirmation'}.
      </label>
    </>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}
    <div className="flex flex-wrap gap-2">
      {step > 0 && <button type="button" className={secondary} disabled={busy} onClick={() => setStep(step - 1)}>Back</button>}
      <button type="button" className={secondary} disabled={busy} onClick={() => void save('save')}>Save draft</button>
      <button className={primary} disabled={busy}>{current ? 'Continue' : 'Submit request'}</button>
    </div>
  </form>
}
