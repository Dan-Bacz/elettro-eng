'use client'

import { useEffect, useState, type FormEvent } from 'react'
import AccountSettings from '../departments/AccountSettings'
import type { StaffProfile } from '../../lib/staff-profile'
import { settingsBackupFormat, systemFields } from '../../lib/system-settings'
import { GearIcon } from './icons'

const sections = [
  { id: 'profile', label: 'My profile' },
  { id: 'system', label: 'System information' },
  { id: 'maintenance', label: 'Maintenance' },
  { id: 'backup', label: 'Backup & recovery' },
] as const

const card = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7'
const input = 'mt-2 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-200'
const primary = 'inline-flex items-center justify-center rounded-xl bg-amber-300 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-200 disabled:opacity-50'
const secondary = 'inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50'

type SettingsState = { settings: Record<string, string>; maintenance: boolean }
type Backup = { format: string; createdAt: string; settings: Record<string, string> }

async function settingsRequest(signal?: AbortSignal, method = 'GET', body?: object) {
  const response = await fetch('/api/settings', {
    signal, method,
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error || 'Could not complete the settings operation.')
  return payload
}

export default function AdminSettings({ profile }: { profile: StaffProfile }) {
  const [section, setSection] = useState<(typeof sections)[number]['id']>('profile')
  const [data, setData] = useState<SettingsState | null>(null)
  const [form, setForm] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ error?: string; notice?: string }>({})
  const [pendingMode, setPendingMode] = useState<boolean | null>(null)
  const [backup, setBackup] = useState<{ name: string; file: Backup } | null>(null)
  const [loadAttempt, setLoadAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    settingsRequest(controller.signal).then(payload => {
      if (controller.signal.aborted) return
      setData(payload)
      setForm(payload.settings)
      setFeedback({})
    }).catch(error => {
      if (!controller.signal.aborted) setFeedback({ error: error.message })
    })
    return () => controller.abort()
  }, [loadAttempt])

  async function update(method: 'PUT' | 'POST', body: object, notice: string) {
    setBusy(true)
    setFeedback({})
    try {
      const payload = await settingsRequest(undefined, method, body)
      setData(current => current ? { ...current, ...payload } : current)
      if (payload.settings) setForm(payload.settings)
      setFeedback({ notice })
      setBackup(null)
      setPendingMode(null)
    } catch (error) {
      setFeedback({ error: error instanceof Error ? error.message : 'Could not save changes.' })
    } finally {
      setBusy(false)
    }
  }

  function saveInformation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void update('PUT', { settings: form }, 'System information saved.')
  }

  async function chooseBackup(file?: File) {
    if (!file) return
    setBackup(null)
    setFeedback({})
    try {
      if (file.size > 64 * 1024) throw new Error()
      const value = JSON.parse(await file.text())
      if (value?.format !== settingsBackupFormat || !systemFields.every(({ key }) => typeof value.settings?.[key] === 'string')) throw new Error()
      setBackup({ name: file.name, file: value })
    } catch {
      setFeedback({ error: 'Choose a valid Elettro settings backup JSON file.' })
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="overflow-hidden rounded-3xl border border-slate-800 bg-gradient-to-br from-slate-950 via-slate-900 to-cyan-950 px-6 py-7 text-white shadow-sm sm:px-8 sm:py-9">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-white/10 text-amber-300"><GearIcon className="h-6 w-6" /></span>
            <h1 className="mt-4 text-3xl font-black tracking-tight sm:text-4xl">Settings</h1>
            <p className="mt-2 text-sm text-slate-300">Manage your admin profile, company information, and system access.</p>
          </div>
          {data && <span className={`rounded-full border px-3 py-1.5 text-xs font-bold ${data.maintenance ? 'border-amber-300/30 bg-amber-300/10 text-amber-200' : 'border-emerald-300/30 bg-emerald-300/10 text-emerald-200'}`}>{data.maintenance ? 'Maintenance active' : 'Maintenance off'}</span>}
        </div>
      </header>

      <nav aria-label="Settings sections" className="grid grid-cols-2 gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm sm:grid-cols-4">
        {sections.map(({ id, label }) => <button key={id} type="button" disabled={busy} aria-pressed={section === id} onClick={() => {
          setSection(id)
          setPendingMode(null)
          setBackup(null)
          if (data) setFeedback({})
        }} className={`rounded-xl px-2 py-2.5 text-sm font-bold transition ${section === id ? 'bg-slate-950 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{label}</button>)}
      </nav>

      {section === 'profile' && <AccountSettings department="Admin" initialProfile={profile} />}

      {section !== 'profile' && <>
        {feedback.error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{feedback.error} {!data && <button type="button" className="font-bold underline" onClick={() => { setFeedback({}); setLoadAttempt(value => value + 1) }}>Retry</button>}</p>}
        {feedback.notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{feedback.notice}</p>}
        {!data && !feedback.error && <p role="status" className={card}>Loading system settings…</p>}
      </>}

      {section === 'system' && data && <form onSubmit={saveInformation} className={card}>
        <h2 className="text-lg font-black">System information</h2>
        <p className="mt-1 text-sm text-slate-600">Edit the organization details, support contacts, and admin dashboard stock alerts.</p>
        <fieldset disabled={busy} className="mt-6 grid gap-5 sm:grid-cols-2">
          {systemFields.map(({ key, label, max, type }) => <label key={key} className="block min-w-0 text-sm font-bold text-slate-800">
            {label}
            <input type={type} value={form[key] ?? ''} maxLength={type === 'number' ? undefined : max} min={type === 'number' ? 0 : undefined} max={type === 'number' ? 9999999 : undefined} step={type === 'number' ? 1 : undefined} required={type === 'number'} onChange={event => setForm(previous => ({ ...previous, [key]: event.target.value }))} className={input} />
          </label>)}
        </fieldset>
        <div className="mt-6 flex justify-end"><button type="submit" className={primary} disabled={busy}>{busy ? 'Saving…' : 'Save system information'}</button></div>
      </form>}

      {section === 'maintenance' && data && <section className={card}>
        <h2 className="text-lg font-black">Maintenance mode</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Pause access to the public website and staff and client portals. Administrators can still sign in and manage the system. Payment webhooks continue to process.</p>
        {pendingMode === null ? <button type="button" className={`${data.maintenance ? secondary : primary} mt-5`} onClick={() => setPendingMode(!data.maintenance)}>{data.maintenance ? 'End maintenance' : 'Enable maintenance'}</button> : <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm font-semibold">{pendingMode ? 'Enable maintenance and pause public and staff access?' : 'End maintenance and reopen access to the system?'}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={busy} className={primary} onClick={() => void update('PUT', { maintenance: pendingMode }, pendingMode ? 'Maintenance mode enabled.' : 'Maintenance mode ended.')}>{busy ? 'Saving…' : 'Confirm'}</button>
            <button type="button" disabled={busy} className={secondary} onClick={() => setPendingMode(null)}>Cancel</button>
          </div>
        </div>}
      </section>}

      {section === 'backup' && data && <div className="grid gap-4 lg:grid-cols-2">
        <section className={card}>
          <h2 className="text-lg font-black">System settings backup</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">Download a JSON copy of the saved organization details and stock alert threshold, or restore those settings from an earlier copy.</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <a href="/api/settings?backup=settings" className={primary}>Download settings</a>
            <label className={`${secondary} cursor-pointer focus-within:ring-2 focus-within:ring-amber-400`}>Choose backup file
              <input type="file" className="sr-only" accept=".json,application/json" disabled={busy} onChange={event => { void chooseBackup(event.target.files?.[0]); event.target.value = '' }} />
            </label>
          </div>
          {backup && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <p className="break-words text-sm font-semibold">{backup.name}</p>
            <p className="mt-1 text-sm text-slate-600">Restore will replace the currently saved values for the six system information fields.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={primary} disabled={busy} onClick={() => void update('POST', backup.file, 'System settings restored.')}>{busy ? 'Restoring…' : 'Restore settings'}</button>
              <button type="button" className={secondary} disabled={busy} onClick={() => setBackup(null)}>Cancel</button>
            </div>
          </div>}
        </section>
        <section className={card}>
          <h2 className="text-lg font-black">Database backup and recovery</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">Use your Neon project to view available recovery points and create a recovery branch for database records such as accounts, orders, and bookings.</p>
          <a href="https://console.neon.tech/" target="_blank" rel="noreferrer" className={`${secondary} mt-5`}>Open Neon Console</a>
        </section>
      </div>}
    </div>
  )
}
