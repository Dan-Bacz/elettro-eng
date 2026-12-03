'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import DepartmentReportPrint, { DepartmentReportStyles, type ReportPeriod, type ReportPreparer } from '../../../../components/sales/DepartmentReportPrint'

type AdminReportData = {
  summary: Record<string, number>
  users: any[]
  bookings: any[]
  projects: any[]
  technicianReports: any[]
  activities: any[]
  materialUsages: any[]
  inventory: any[]
  lowStockItems: any[]
  orders: any[]
  sales: any[]
  requests: any[]
  releases: any[]
  movements: any[]
}

const money = (value: number) => `₱${Number(value || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const dateLabel = (value?: string) => value ? new Date(value).toLocaleDateString() : '—'
const statusTone = (value?: string) => {
  const status = String(value || '').toUpperCase()
  if (['COMPLETED', 'DELIVERED', 'FULFILLED', 'ACTIVE', 'APPROVED'].includes(status)) return 'bg-emerald-100 text-emerald-700'
  if (['PENDING', 'UNDER_REVIEW', 'IN_PROGRESS', 'PROCESSING', 'ASSIGNED'].includes(status)) return 'bg-amber-100 text-amber-700'
  if (['CANCELLED', 'REJECTED', 'FAILED', 'SUSPENDED'].includes(status)) return 'bg-red-100 text-red-700'
  return 'bg-slate-100 text-slate-600'
}

const emptyReportData: AdminReportData = {
  summary: {}, users: [], bookings: [], projects: [], technicianReports: [], activities: [], materialUsages: [], inventory: [], lowStockItems: [], orders: [], sales: [], requests: [], releases: [], movements: [],
}

const REPORTS = {
  all: 'All reports',
  sales: 'Sales & client orders',
  warehouse: 'Warehouse requests & releases',
  inventory: 'Inventory materials',
  operations: 'Projects & bookings',
  workforce: 'Workforce directory',
  technician: 'Technician progress reports',
  movement: 'Inventory movement audit',
  usage: 'Project material usage',
} as const
type ReportType = keyof typeof REPORTS

export default function AdminReportsPage() {
  const router = useRouter()
  const [data, setData] = useState<(AdminReportData & { preparedBy: ReportPreparer; period: ReportPeriod }) | null>(null)
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [query, setQuery] = useState('')
  const [report, setReport] = useState<ReportType>('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const reportPage = useRef<HTMLDivElement>(null)

  const load = useCallback(async (start: string, end: string) => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ department: 'ADMIN' })
      if (start) params.set('startDate', start)
      if (end) params.set('endDate', end)
      const response = await fetch(`/api/department-reports?${params.toString()}`)
      if (response.status === 401) { router.push('/admin/login'); return }
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'Unable to generate the report.')
      setData({ ...payload, period: { startDate: start, endDate: end } })
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to generate the report.')
    } finally {
      setLoading(false)
    }
  }, [router])

  useEffect(() => { void load('', '') }, [load])

  const filtered = useMemo(() => {
    if (!data || !query.trim()) return data || emptyReportData
    const term = query.trim().toLowerCase()
    const includes = (value: unknown) => String(value || '').toLowerCase().includes(term)
    return {
      ...data,
      users: data.users.filter(item => includes(item.name) || includes(item.email) || includes(item.role)),
      bookings: data.bookings.filter(item => includes(item.title) || includes(item.client?.name) || includes(item.status)),
      projects: data.projects.filter(item => includes(item.title) || includes(item.booking?.title) || includes(item.status)),
      technicianReports: data.technicianReports.filter(item => includes(item.content) || includes(item.author?.name) || includes(item.booking?.title)),
      activities: data.activities.filter(item => includes(item.message) || includes(item.tech?.name) || includes(item.booking?.title)),
      materialUsages: data.materialUsages.filter(item => includes(item.inventoryItem?.name || item.materialName) || includes(item.tech?.name) || includes(item.booking?.title)),
      inventory: data.inventory.filter(item => includes(item.name) || includes(item.sku) || includes(item.category)),
      orders: data.orders.filter(item => includes(item.id) || includes(item.clientName) || includes(item.status) || includes(item.fulfillmentMethod) || includes(item.deliveryStatus)),
      sales: data.sales.filter(item => includes(item.reference) || includes(item.customerName) || includes(item.createdBy?.name)),
      requests: data.requests.filter(item => includes(item.reference) || includes(item.source) || includes(item.status) || includes(item.requester?.name)),
      releases: data.releases.filter(item => includes(item.receiptNumber) || includes(item.request?.reference) || includes(item.releasedBy?.name)),
      movements: data.movements.filter(item => includes(item.inventoryItem?.name) || includes(item.worker?.name) || includes(item.type)),
    }
  }, [data, query])

  const shows = (type: Exclude<ReportType, 'all'>) => report === 'all' || report === type

  async function printReport() {
    await reportPage.current?.querySelector<HTMLImageElement>('.department-print-header img')?.decode().catch(() => {})
    window.print()
  }

  function exportCsv() {
    if (!data) return
    const rows: string[][] = [['Section', 'Reference / Name', 'Status', 'Role / Source', 'Quantity', 'Amount', 'Date']]
    if (shows('sales')) filtered.sales.forEach(item => rows.push(['Sales counter', item.reference, 'COMPLETED', item.createdBy?.name || '', String(item.items?.reduce((sum: number, line: any) => sum + line.quantity, 0) || 0), String(item.total || 0), dateLabel(item.createdAt)]))
    if (shows('sales')) filtered.orders.forEach(item => rows.push([item.fulfillmentMethod === 'PICKUP' ? 'Pickup order' : 'Delivery order', item.id, item.fulfillmentMethod === 'PICKUP' ? item.status : `${item.status} / ${item.deliveryStatus}`, item.clientName || '', String(item.items?.reduce((sum: number, line: any) => sum + line.quantity, 0) || 0), String(item.total || 0), dateLabel(item.createdAt)]))
    if (shows('inventory')) filtered.inventory.forEach(item => rows.push(['Inventory', item.name, item.quantity <= item.reorderLevel ? 'LOW STOCK' : 'IN STOCK', item.sku || '', String(item.quantity), String(item.quantity * Number(item.buyPrice || 0)), dateLabel(item.updatedAt)]))
    if (shows('warehouse')) filtered.requests.forEach(item => rows.push(['Warehouse request', item.reference, item.status, item.source, String(item.items?.reduce((sum: number, line: any) => sum + line.requestedQuantity, 0) || 0), '', dateLabel(item.createdAt)]))
    if (shows('warehouse')) filtered.releases.forEach(item => rows.push(['Warehouse release', item.receiptNumber, 'RELEASED', item.request?.source || '', String(item.items?.reduce((sum: number, line: any) => sum + line.quantity, 0) || 0), '', dateLabel(item.createdAt)]))
    if (shows('operations')) filtered.bookings.forEach(item => rows.push(['Booking', item.title, item.status, item.client?.name || '', '', '', dateLabel(item.createdAt)]))
    if (shows('operations')) filtered.projects.forEach(item => rows.push(['Project', item.title, item.status, item.assignments?.map((entry: any) => entry.tech?.name).join(', ') || '', '', '', dateLabel(item.updatedAt)]))
    if (shows('usage')) filtered.materialUsages.forEach(item => rows.push(['Material usage', item.booking?.title || '', 'USED', `${item.inventoryItem?.name || item.materialName || ''} · ${item.tech?.name || ''}`, String(item.quantity), '', dateLabel(item.createdAt)]))
    if (shows('workforce')) filtered.users.forEach(item => rows.push(['Worker', item.name, item.status, item.role, '', '', dateLabel(item.createdAt)]))
    if (shows('technician')) filtered.technicianReports.forEach(item => rows.push(['Technician progress report', item.booking?.title || '', item.progress == null ? '' : `${item.progress}%`, item.author?.name || '', '', '', dateLabel(item.createdAt)]))
    if (shows('movement')) filtered.movements.forEach(item => rows.push(['Inventory movement', item.inventoryItem?.name || '', item.type, item.worker?.name || '', String(item.quantity), '', dateLabel(item.createdAt)]))
    const csv = rows.map(row => row.map(cell => `"${String(cell || '').replaceAll('"', '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `elettro-admin-${report}-${data.period.startDate || 'all'}-${data.period.endDate || 'time'}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  const filterControl = "mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-emerald-700 focus:outline focus:outline-2 focus:outline-offset-1 focus:outline-emerald-700"
  const summary = data?.summary || {}
  const metrics = [
    ['Total sales income', money(summary.totalSalesRevenue), 'POS + successful client orders'],
    ['Client orders', summary.totalOrders || 0, `${summary.deliveredOrders || 0} delivered · ${summary.successfulPickupCount || 0} picked up`],
    ['Warehouse stock', summary.inventoryCount || 0, `${summary.lowStockCount || 0} low stock`],
    ['Projects', summary.totalProjects || 0, `${summary.completedProjects || 0} completed`],
    ['Bookings', summary.totalBookings || 0, `${summary.completedBookings || 0} completed`],
    ['Workers', summary.totalWorkers || 0, `${summary.activeWorkers || 0} active`],
  ] as const

  return (
    <div ref={reportPage} className="department-report-page space-y-6">
      <DepartmentReportStyles />

      <header className="reports-print-hidden relative isolate overflow-hidden rounded-[1.75rem] bg-[#101918] p-5 text-white shadow-lg shadow-slate-900/10 sm:p-8">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,#285249,transparent_65%)]" />
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <span aria-hidden="true" className="mb-4 block h-1 w-10 rounded-full bg-yellow-400" />
            <h1 className="text-4xl font-black tracking-tight sm:text-5xl">Reports</h1>
            <p className="mt-2 text-sm text-slate-300">Sales, warehouse, service projects, and workforce activity</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportCsv} disabled={loading || !data || Boolean(error)} className="rounded-xl border border-white/25 px-4 py-2.5 text-sm font-bold transition-colors hover:bg-white/10 disabled:opacity-50">Export CSV</button>
            <button type="button" onClick={() => void printReport()} disabled={loading || !data || Boolean(error)} className="rounded-xl bg-yellow-400 px-4 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-yellow-300 disabled:opacity-50">Print report</button>
          </div>
        </div>
        {report === 'all' && !loading && !error && data && (
          <dl className="relative mt-7 grid grid-cols-2 gap-x-5 gap-y-5 border-t border-white/20 pt-5 sm:grid-cols-3 2xl:grid-cols-6">
            {metrics.map(([label, value, note]) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs font-semibold text-cyan-100">{label}</dt>
                <dd className="mt-1 break-words text-2xl font-black tabular-nums">{value}</dd>
                <dd className="mt-1 text-xs text-slate-300">{note}</dd>
              </div>
            ))}
          </dl>
        )}
      </header>

      <form onSubmit={event => { event.preventDefault(); void load(startDate, endDate) }} className="reports-print-hidden border-b border-slate-200 pb-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-lg font-black tracking-tight text-slate-950">Report filters</h2>
          <p className="text-xs text-slate-600">Leave dates blank for all recorded time.</p>
        </div>
        <div className="mt-3 grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1.4fr)_auto]">
          <label className="min-w-0 text-xs font-bold text-slate-700">From
            <input type="date" value={startDate} onChange={event => setStartDate(event.target.value)} className={filterControl} />
          </label>
          <label className="min-w-0 text-xs font-bold text-slate-700">To
            <input type="date" value={endDate} onChange={event => setEndDate(event.target.value)} className={filterControl} />
          </label>
          <label className="min-w-0 text-xs font-bold text-slate-700">Report type
            <select value={report} onChange={event => setReport(event.target.value as ReportType)} className={filterControl}>
              {Object.entries(REPORTS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label className="min-w-0 text-xs font-bold text-slate-700">Search records
            <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Name, reference, or status" className={filterControl} />
          </label>
          <button type="submit" disabled={loading} className="min-h-11 rounded-xl bg-[#173830] px-4 py-2 text-sm font-bold text-white hover:bg-[#244b41] disabled:opacity-50 sm:col-span-2 xl:col-span-1">Generate report</button>
        </div>
      </form>

      {error && <div role="alert" className="reports-print-hidden rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</div>}
      {loading && <p role="status" className="reports-print-hidden text-sm text-slate-600">Loading report...</p>}

      {!loading && !error && data && <>
        {!error && (
          <DepartmentReportPrint
            title={report === 'all' ? 'Administration Report' : REPORTS[report]}
            preparedBy={data.preparedBy}
            period={data.period}
            filterNote={query.trim() ? `Search filter: "${query.trim()}"${report === 'all' ? '. Summary covers the full reporting period.' : ''}` : undefined}
          />
        )}
        {report === 'all' && (
          <div className="department-print-summary [@media_screen]:hidden">
            {metrics.map(([label, value, note]) => (
              <div key={label} className="reports-print-card">
                <p>{label}</p>
                <p className="font-bold">{value}</p>
                <p>{note}</p>
              </div>
            ))}
          </div>
        )}

        {report === 'all' && <section className="reports-print-card rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-4">
            <h2 className="text-xl font-black tracking-tight text-slate-950">System activity overview</h2>
            <p className="text-xs font-semibold text-slate-600">
              {data.period.startDate || data.period.endDate ? `${data.period.startDate || 'Beginning'} to ${data.period.endDate || 'Latest'}` : 'All recorded time'}
            </p>
          </div>
          <dl className="mt-5 grid grid-cols-2 gap-x-5 gap-y-4 lg:grid-cols-4">
            {([
              ['Technician reports', summary.technicianReportCount || 0],
              ['Warehouse releases', summary.releaseCount || 0],
              ['Inventory movements', summary.movementCount || 0],
              ['Inventory value at buy price', money(summary.inventoryValue)],
            ] as const).map(([label, value]) => (
              <div key={label} className="min-w-0 border-l-2 border-emerald-700/25 pl-3">
                <dt className="text-xs font-semibold text-slate-600">{label}</dt>
                <dd className="mt-1 break-words text-2xl font-black tabular-nums text-slate-950">{value}</dd>
              </div>
            ))}
          </dl>
        </section>}

        <div className="department-print-table-group grid gap-7">
          {shows('sales') && <ReportTable title="Sales & client orders" eyebrow="Sales department" count={filtered.orders.length + filtered.sales.length}><table className="w-full min-w-[700px] text-left text-xs"><thead><tr><th>Record</th><th>Status</th><th>Customer / cashier</th><th>Amount</th><th>Date</th></tr></thead><tbody>{filtered.sales.map(item => <tr key={`sale-${item.id}`}><td className="font-black">Counter · {item.reference}</td><td><Status value="COMPLETED" /></td><td>{item.customerName || item.createdBy?.name || 'Walk-in customer'}</td><td className="font-black">{money(item.total)}</td><td>{dateLabel(item.createdAt)}</td></tr>)}{filtered.orders.map(item => <tr key={`order-${item.id}`}><td className="font-black">Order · {item.id.slice(0, 8)}</td><td><Status value={item.fulfillmentMethod === 'PICKUP' ? item.status : `${item.status} / ${item.deliveryStatus}`} /></td><td>{item.clientName || item.client?.name || 'Client'}</td><td className="font-black">{money(item.total)}</td><td>{dateLabel(item.createdAt)}</td></tr>)}</tbody></table></ReportTable>}
          {shows('warehouse') && <ReportTable title="Warehouse requests & releases" eyebrow="Materials control" count={filtered.requests.length + filtered.releases.length}><table className="w-full min-w-[700px] text-left text-xs"><thead><tr><th>Reference</th><th>Type</th><th>Status</th><th>Requester / worker</th><th>Date</th></tr></thead><tbody>{filtered.requests.map(item => <tr key={`request-${item.id}`}><td className="font-black">{item.reference}</td><td>{item.source}</td><td><Status value={item.status} /></td><td>{item.requester?.name || '—'}</td><td>{dateLabel(item.createdAt)}</td></tr>)}{filtered.releases.map(item => <tr key={`release-${item.id}`}><td className="font-black">{item.receiptNumber}</td><td>RELEASE</td><td><Status value="RELEASED" /></td><td>{item.releasedBy?.name || '—'}</td><td>{dateLabel(item.createdAt)}</td></tr>)}</tbody></table></ReportTable>}
          {shows('inventory') && <ReportTable title="Inventory materials" eyebrow="Warehouse stock" count={filtered.inventory.length}><table className="w-full min-w-[720px] text-left text-xs"><thead><tr><th>Material</th><th>SKU</th><th>Category</th><th>Stock</th><th>Reorder level</th><th>Value</th></tr></thead><tbody>{filtered.inventory.map(item => <tr key={item.id}><td className="font-black">{item.name}</td><td>{item.sku || '—'}</td><td>{item.category || 'General'}</td><td><span className={`font-black ${item.quantity <= item.reorderLevel ? 'text-red-600' : 'text-emerald-700'}`}>{item.quantity} {item.unit || 'units'}</span></td><td>{item.reorderLevel}</td><td className="font-black">{money(item.quantity * Number(item.buyPrice || 0))}</td></tr>)}</tbody></table></ReportTable>}
          {shows('operations') && <ReportTable title="Projects & bookings" eyebrow="Service operations" count={filtered.projects.length + filtered.bookings.length}><table className="w-full min-w-[700px] text-left text-xs"><thead><tr><th>Project / booking</th><th>Status</th><th>Client</th><th>Team</th><th>Date</th></tr></thead><tbody>{filtered.projects.map(item => <tr key={`project-${item.id}`}><td className="font-black">Project · {item.title}</td><td><Status value={item.status} /></td><td>{item.booking?.title || '—'}</td><td>{item.assignments?.length || 0} technician(s)</td><td>{dateLabel(item.updatedAt)}</td></tr>)}{filtered.bookings.map(item => <tr key={`booking-${item.id}`}><td className="font-black">Booking · {item.title}</td><td><Status value={item.status} /></td><td>{item.client?.name || '—'}</td><td>{item.assignedTo?.name || 'Unassigned'}</td><td>{dateLabel(item.createdAt)}</td></tr>)}</tbody></table></ReportTable>}
          {shows('workforce') && <ReportTable title="Workforce directory" eyebrow="Roles & access" count={filtered.users.length}><table className="w-full min-w-[680px] text-left text-xs"><thead><tr><th>Staff member</th><th>Role</th><th>Account status</th><th>Approved</th><th>Joined</th></tr></thead><tbody>{filtered.users.map(item => <tr key={item.id}><td className="font-black">{item.name}<span className="ml-2 font-normal text-slate-400">{item.email}</span></td><td><span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-black uppercase">{item.role}</span></td><td><Status value={item.status} /></td><td>{item.approved ? 'Yes' : 'Pending'}</td><td>{dateLabel(item.createdAt)}</td></tr>)}</tbody></table></ReportTable>}
          {shows('technician') && <ReportTable title="Technician progress reports" eyebrow="Field activity" count={filtered.technicianReports.length}><table className="w-full min-w-[680px] text-left text-xs"><thead><tr><th>Project</th><th>Technician</th><th>Progress</th><th>Update</th><th>Date</th></tr></thead><tbody>{filtered.technicianReports.map(item => <tr key={item.id}><td className="max-w-[220px] truncate font-black">{item.booking?.title || '—'}</td><td>{item.author?.name || '—'}</td><td className="font-black text-cyan-700">{item.progress ?? 0}%</td><td className="max-w-[260px] truncate">{item.content}</td><td>{dateLabel(item.createdAt)}</td></tr>)}</tbody></table></ReportTable>}
          {shows('movement') && <ReportTable title="Inventory movement audit" eyebrow="Traceability" count={filtered.movements.length}><table className="w-full min-w-[680px] text-left text-xs"><thead><tr><th>Material</th><th>Movement</th><th>Quantity</th><th>Worker</th><th>Date</th></tr></thead><tbody>{filtered.movements.map(item => <tr key={item.id}><td className="font-black">{item.inventoryItem?.name || '—'}</td><td><Status value={item.type} /></td><td>{item.quantity}</td><td>{item.worker?.name || '—'}</td><td>{dateLabel(item.createdAt)}</td></tr>)}</tbody></table></ReportTable>}
          {shows('usage') && <ReportTable title="Project material usage" eyebrow="Materials consumed in the field" count={filtered.materialUsages.length}><table className="w-full min-w-[680px] text-left text-xs"><thead><tr><th>Project</th><th>Material</th><th>Quantity</th><th>Technician</th><th>Date</th></tr></thead><tbody>{filtered.materialUsages.map(item => <tr key={item.id}><td className="font-black">{item.booking?.title || '—'}</td><td>{item.inventoryItem?.name || item.materialName || '—'}</td><td className="font-black text-sky-700">{item.quantity} {item.unit || item.inventoryItem?.unit || 'pcs'}</td><td>{item.tech?.name || '—'}</td><td>{dateLabel(item.createdAt)}</td></tr>)}</tbody></table></ReportTable>}
        </div>
      </>}
    </div>
  )
}

function Status({ value }: { value?: string }) {
  return <span className={`inline-flex rounded-full px-2 py-1 text-[9px] font-black uppercase tracking-wide ${statusTone(value)}`}>{value || '—'}</span>
}

function ReportTable({ title, eyebrow, count, children }: { title: string; eyebrow: string; count: number; children: React.ReactNode }) {
  return (
    <section className="reports-print-card min-w-0 border-t border-slate-200">
      <div className="department-print-table-heading flex flex-wrap items-end justify-between gap-2 py-4">
        <div>
          <p className="text-xs font-semibold text-emerald-800">{eyebrow}</p>
          <h2 className="mt-1 text-lg font-black tracking-tight text-slate-950">{title}</h2>
        </div>
        <span className="text-xs font-semibold tabular-nums text-slate-600">{count} records</span>
      </div>
      <div tabIndex={0} role="region" aria-label={title} className="report-table overflow-x-auto rounded-xl bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700 [&_tbody_tr:hover]:bg-emerald-50/70 [&_tbody_tr:nth-child(even)]:bg-slate-50/80">
        {children}
      </div>
      {count === 0 && <p className="py-4 text-sm text-slate-600">No matching records.</p>}
    </section>
  )
}
