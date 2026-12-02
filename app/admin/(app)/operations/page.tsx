'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import DepartmentReportPrint, { DepartmentReportStyles, type ReportPreparer } from '@/components/sales/DepartmentReportPrint'
import { useRouter } from 'next/navigation'
import PageHeader from '../../../../components/admin/PageHeader'
import { ActivityIcon, CartIcon, CheckCircleIcon, PackageIcon, SearchIcon } from '../../../../components/admin/icons'

const operationTypes = { ALL: 'All operations', SALES: 'Sales transactions', WAREHOUSE: 'Warehouse activity', ORDERS: 'Client orders' } as const
type Tab = keyof typeof operationTypes
type Operations = {
  syncedAt: string
  preparedBy: ReportPreparer
  summary: { warehouseItems: number; warehouseUnits: number; lowStock: number; salesTransactions: number; salesRevenue: number; warehouseReleases: number; clientOrders: number; pendingOrders: number }
  inventory: { id: string; name: string; sku: string | null; quantity: number; unit: string | null; reorderLevel: number }[]
  sales: { id: string; reference: string; customerName: string | null; total: number; createdAt: string; createdBy: { name: string }; items: { name: string; quantity: number }[] }[]
  movements: { id: string; type: string; quantity: number; stockBefore: number; stockAfter: number; reason: string | null; createdAt: string; inventoryItem: { name: string; sku: string | null }; worker: { name: string; role: string }; request: { reference: string; source: string } | null; release: { receiptNumber: string } | null }[]
  releases: { id: string; receiptNumber: string; createdAt: string; releasedBy: { name: string }; salesRecipient: { name: string } | null; request: { reference: string; source: string; status: string; order: { clientName: string } | null }; items: { quantity: number; requestItem: { inventoryItem: { name: string; unit: string | null } } }[] }[]
  orders: { id: string; clientName: string; status: string; total: number; createdAt: string; items: { name: string; quantity: number }[] }[]
}

const money = (value: number) => `₱${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const dateTime = (value: string) => new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })

type RecordRow = { id: string; cells: string[] }
type RecordSection = { type: Exclude<Tab, 'ALL'>; title: string; columns: string[]; rows: RecordRow[] }

function operationSections(data: Operations): RecordSection[] {
  return [
    { type: 'SALES', title: 'Sales transactions', columns: ['Reference', 'Customer', 'Items', 'Amount', 'Recorded by', 'Date'], rows: data.sales.map(sale => ({
      id: sale.id, cells: [sale.reference, sale.customerName || 'Walk-in customer', sale.items.map(item => item.quantity + ' x ' + item.name).join(', '), money(sale.total), sale.createdBy.name, dateTime(sale.createdAt)],
    })) },
    { type: 'WAREHOUSE', title: 'Warehouse stock movements', columns: ['Date', 'Material / SKU', 'Action', 'Change / stock', 'Staff', 'Reference / reason'], rows: data.movements.map(movement => ({
      id: movement.id, cells: [dateTime(movement.createdAt), [movement.inventoryItem.name, movement.inventoryItem.sku].filter(Boolean).join(' / '), movement.type.replaceAll('_', ' '), String(movement.quantity) + ' (' + movement.stockBefore + ' to ' + movement.stockAfter + ')', movement.worker.name + ' / ' + movement.worker.role, [movement.release?.receiptNumber || movement.request?.reference, movement.reason].filter(Boolean).join(' / ')],
    })) },
    { type: 'WAREHOUSE', title: 'Warehouse releases', columns: ['Receipt', 'Request', 'Items released', 'Released by', 'Sales recipient', 'Date'], rows: data.releases.map(release => ({
      id: release.id, cells: [release.receiptNumber, release.request.reference, release.items.map(item => item.quantity + ' x ' + item.requestItem.inventoryItem.name).join(', '), release.releasedBy.name, release.salesRecipient?.name || 'Awaiting handover', dateTime(release.createdAt)],
    })) },
    { type: 'WAREHOUSE', title: 'Warehouse stock snapshot', columns: ['Material / product', 'SKU', 'Quantity', 'Unit', 'Reorder level'], rows: data.inventory.map(item => ({
      id: item.id, cells: [item.name, item.sku || 'No SKU', String(item.quantity), item.unit || 'pcs', String(item.reorderLevel)],
    })) },
    { type: 'ORDERS', title: 'Client orders', columns: ['Reference', 'Client', 'Status', 'Items', 'Amount', 'Date'], rows: data.orders.map(order => ({
      id: order.id, cells: ['ORD-' + order.id.slice(0, 8).toUpperCase(), order.clientName, order.status.replaceAll('_', ' '), order.items.map(item => item.quantity + ' x ' + item.name).join(', '), money(order.total), dateTime(order.createdAt)],
    })) },
  ]
}

function OperationTables({ sections }: { sections: RecordSection[] }) {
  return <div className="department-print-table-group space-y-4">{sections.map(({ title, columns, rows }) => (
    <section key={title} className="reports-print-card rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="department-print-table-heading mb-3 flex items-center justify-between gap-3">
        <h3 className="font-bold text-slate-900">{title}</h3><span className="text-xs text-slate-600">{rows.length} records</span>
      </div>
      {rows.length ? <div className="report-table overflow-x-auto"><table className="min-w-[640px] text-left text-xs">
        <thead><tr>{columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.id}>{row.cells.map((cell, index) => <td key={columns[index]}>{cell || '-'}</td>)}</tr>)}</tbody>
      </table></div> : <p className="text-sm text-slate-600">No matching records.</p>}
    </section>
  ))}</div>
}
export default function AdminOperationsPage() {
  const router = useRouter()
  const [data, setData] = useState<Operations | null>(null)
  const [tab, setTab] = useState<Tab>('ALL')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async (manual = false) => {
    if (manual) setSyncing(true)
    try {
      const response = await fetch('/api/admin/operations', { cache: 'no-store' })
      if (response.status === 401) { router.push('/admin/login'); return }
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error || 'Could not synchronize records')
      setData(payload)
      setError('')
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not synchronize records')
    } finally {
      setLoading(false)
      setSyncing(false)
    }
  }, [router])

  useEffect(() => { void load() }, [load])

  const [preparingPrint, setPreparingPrint] = useState(false)
  const [printReport, setPrintReport] = useState<{ title: string; preparedBy: ReportPreparer; sections: RecordSection[]; note: string } | null>(null)
  const printHeader = useRef<HTMLDivElement>(null)
  const search = query.trim().toLowerCase()
  const sections = useMemo(() => data ? operationSections(data)
    .filter(section => tab === 'ALL' || section.type === tab)
    .map(section => ({ ...section, rows: section.rows.filter(row => !search || row.cells.some(cell => cell.toLowerCase().includes(search))) })) : [], [data, search, tab])

  async function printOperations(all: boolean) {
    if (!data || preparingPrint) return
    setPreparingPrint(true)
    setError('')
    try {
      let reportData = data
      if (all) {
        const response = await fetch('/api/admin/operations?history=all', { cache: 'no-store' })
        if (response.status === 401) { router.push('/admin/login'); return }
        if (!response.ok) throw new Error('Could not load all operations for printing.')
        reportData = await response.json()
      }
      const note = [all ? 'Complete operations history' : 'Current Operations records', 'Synchronized ' + dateTime(reportData.syncedAt), !all && search ? 'Search: ' + query.trim() : ''].filter(Boolean).join(' / ')
      flushSync(() => setPrintReport({ title: (all ? 'All operations' : operationTypes[tab]) + ' report', preparedBy: reportData.preparedBy, sections: all ? operationSections(reportData) : sections, note }))
      await printHeader.current?.querySelector('img')?.decode().catch(() => {})
      window.print()
    } catch (printError) {
      setError(printError instanceof Error ? printError.message : 'Could not print operations.')
    } finally {
      setPrintReport(null)
      setPreparingPrint(false)
    }
  }

  if (loading && !data) return <div className="space-y-4"><div className="h-28 animate-pulse rounded-3xl bg-slate-200/70" /><div className="h-96 animate-pulse rounded-3xl bg-slate-200/70" /></div>

  const summary = data?.summary
  const cards = [
    { label: 'Sales revenue', value: money(summary?.salesRevenue || 0), detail: `${summary?.salesTransactions || 0} POS transactions`, tone: 'from-amber-400 to-orange-500', icon: <CartIcon className="h-5 w-5" /> },
    { label: 'Warehouse stock', value: (summary?.warehouseUnits || 0).toLocaleString(), detail: `${summary?.warehouseItems || 0} products/materials`, tone: 'from-sky-400 to-blue-600', icon: <PackageIcon className="h-5 w-5" /> },
    { label: 'Warehouse releases', value: (summary?.warehouseReleases || 0).toLocaleString(), detail: 'Audited handovers', tone: 'from-emerald-400 to-teal-600', icon: <CheckCircleIcon className="h-5 w-5" /> },
    { label: 'Client orders', value: (summary?.clientOrders || 0).toLocaleString(), detail: `${summary?.pendingOrders || 0} pending review`, tone: 'from-violet-400 to-purple-600', icon: <ActivityIcon className="h-5 w-5" /> },
  ]

  return (
    <div className="department-report-page space-y-6">
      <DepartmentReportStyles />
      <div className={printReport ? 'reports-print-hidden space-y-6' : 'space-y-6'}>
        <PageHeader icon={<ActivityIcon className="h-5 w-5" />} title="Operations command center" subtitle="One read-only view of Sales, Warehouse, and client activity." actions={<button onClick={() => void load(true)} disabled={syncing} className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 text-xs font-black text-yellow-300 shadow-lg shadow-slate-950/10 transition hover:bg-slate-800 disabled:opacity-60"><ActivityIcon className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />{syncing ? 'Syncing…' : 'Sync all records'}</button>} />
        <div className="rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-[#182b35] p-5 text-white shadow-xl shadow-slate-900/10 sm:p-7">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between"><div><div className="mb-2 inline-flex rounded-full border border-yellow-300/30 bg-yellow-300/10 px-3 py-1 text-[10px] font-black uppercase tracking-[0.18em] text-yellow-300">Live department sync</div><h2 className="max-w-2xl text-2xl font-black tracking-tight sm:text-3xl">Every sale, release, and stock movement in one place.</h2><p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">Admin has visibility across departments while inventory changes remain controlled by Warehouse and transactions remain recorded by Sales.</p></div><div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-xs text-slate-300"><span className="block font-black uppercase tracking-wide text-emerald-300">Last synchronized</span><span className="mt-1 block font-semibold">{data?.syncedAt ? dateTime(data.syncedAt) : 'Not yet synced'}</span></div></div>
        </div>
        {error && <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</div>}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{cards.map((card) => <div key={card.label} className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${card.tone}`} /><div className="flex items-start justify-between"><div><div className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">{card.label}</div><div className="mt-2 text-2xl font-black text-slate-900">{card.value}</div><div className="mt-1 text-xs font-semibold text-slate-400">{card.detail}</div></div><div className={`rounded-xl bg-gradient-to-br ${card.tone} p-3 text-white shadow-lg`}>{card.icon}</div></div></div>)}</div>
        <section aria-labelledby="operations-records" className="space-y-4">
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 id="operations-records" className="font-bold text-slate-900">Operations records</h2>
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-xs font-bold text-slate-700">Operation type
                <select value={tab} onChange={event => setTab(event.target.value as Tab)} className="mt-1 block rounded-xl border border-slate-200 px-3 py-2 text-sm">
                  {Object.entries(operationTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="min-w-48 flex-1 text-xs font-bold text-slate-700">Search records
                <span className="relative mt-1 block">
                  <SearchIcon className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input value={query} onChange={event => setQuery(event.target.value)} className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm" />
                </span>
              </label>
              <button type="button" disabled={!data || syncing || preparingPrint} onClick={() => void printOperations(false)} className="rounded-xl bg-slate-950 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Print current view</button>
              <button type="button" disabled={!data || syncing || preparingPrint} onClick={() => void printOperations(true)} className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-900 disabled:opacity-50">Print all operations</button>
            </div>
            {preparingPrint && <p role="status" className="text-sm text-slate-600">Preparing report...</p>}
          </div>
          <OperationTables sections={sections} />
        </section>
      </div>
      {printReport && <div ref={printHeader} className="hidden print:block">
        <DepartmentReportPrint title={printReport.title} preparedBy={printReport.preparedBy} period={{ startDate: "", endDate: "" }} filterNote={printReport.note} />
        <OperationTables sections={printReport.sections} />
      </div>}
    </div>
  )
}
