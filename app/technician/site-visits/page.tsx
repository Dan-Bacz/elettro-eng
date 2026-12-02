'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import SiteVisitAudit, { type SiteVisitRecord } from '@/components/admin/SiteVisitAudit'

export default function TechnicianSiteVisitsPage() {
  const [visits, setVisits] = useState<SiteVisitRecord[] | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/site-visits', { cache: 'no-store' })
      if (!response.ok) throw new Error('Could not load assigned site visits.')
      setVisits((await response.json()).visits)
      setError('')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not load assigned site visits.')
    }
  }, [])
  useEffect(() => { void load() }, [load])

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-xl font-black">Assigned Site Visits</h1>
      <Link href="/technician/inventory" className="text-sm font-semibold underline">Material prices</Link>
    </div>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {!visits && !error && <p role="status">Loading site visits...</p>}
    {visits?.length === 0 && <p>No site visits are assigned to you.</p>}
    {visits?.map(visit => <SiteVisitAudit key={visit.bookingId} visit={visit} onSaved={load} />)}
  </div>
}
