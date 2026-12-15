'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import DepartmentReportPrint, { DepartmentReportStyles } from '@/components/sales/DepartmentReportPrint'
import { formatPeso } from '@/components/client/store/storeUtils'
import { formatDeliveryTime, normalizeRiderDeliveryStatus, riderDeliveryLabel } from '@/lib/rider-delivery-status'
import { watchOrderUpdates } from '@/lib/order-refresh'
import type { OrderObj } from './types'

type View = 'orders' | 'completed' | 'receipts' | 'payments' | 'warehouse-requests' | 'stock'
type Sale = { id: string; reference: string; customerName: string | null; total: number; paymentAmount: number; changeAmount: number; createdAt: string; createdBy?: { name: string } | null; items: { name: string; quantity: number }[] }
type Request = { id: string; reference: string; status: string; customerReference?: string | null; createdAt: string; items?: { requestedQuantity: number; releasedQuantity: number; inventoryItem?: { name: string } }[] }
type Stock = { id: string; name: string; sku: string | null; category: string | null; unit: string | null; sellPrice: number | null; availableQuantity: number; releasedQuantity: number; soldQuantity: number }

const money = (value: number) => formatPeso(value, 2)
const recordsDate = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' })
const dateLabel = (date: string) => recordsDate.format(new Date(date))
const statusLabel = (value: string) => value.replaceAll('_', ' ').toLowerCase().replace(/^./, letter => letter.toUpperCase())

type Row = { id: string; label: string; date?: string; cells: string[]; proofUrl?: string | null }
const titles: Record<View, { title: string; subtitle: string }> = {
  orders: { title: 'Client orders', subtitle: 'All customer orders received by the Sales department.' },
  completed: { title: 'Completed orders', subtitle: 'Customer orders confirmed as received or completed.' },
  receipts: { title: 'Counter receipts', subtitle: 'Live POS receipts created by Sales staff.' },
  payments: { title: 'Payment records', subtitle: 'Cash received and change recorded for counter sales.' },
  'warehouse-requests': { title: 'Warehouse requests', subtitle: 'Materials and products requested by Sales from Warehouse.' },
  stock: { title: 'Sales stock', subtitle: 'Materials received by Sales and available for counter selling.' },
}

export default function AdminSalesView({ view }: { view: View }) {
  const [orders, setOrders] = useState<OrderObj[]>([])
  const [sales, setSales] = useState<Sale[]>([])
  const [requests, setRequests] = useState<Request[]>([])
  const [stock, setStock] = useState<Stock[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('newest')
  const [preparingPrint, setPreparingPrint] = useState(false)
  const [printState, setPrintState] = useState<{ preparer: string; headers: string[]; rows: Row[]; note: string } | null>(null)
  const printHeader = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    async function load(background = false) {
      if (!background) { setLoading(true); setError('') }
      try {
        const endpoint = view === 'warehouse-requests' ? '/api/warehouse-requests?source=SALES' : view === 'stock' || view === 'receipts' || view === 'payments' ? '/api/sales-sales' : '/api/orders'
        const response = await fetch(endpoint, { cache: 'no-store' })
        if (!response.ok) throw new Error('Could not load this sales record.')
        const data = await response.json()
        if (!active) return
        if (view === 'warehouse-requests') setRequests(data.requests || [])
        else if (view === 'stock') setStock(data.stock || [])
        else if (view === 'receipts' || view === 'payments') setSales(data.sales || [])
        else setOrders(data.orders || [])
      } catch (err) { if (active && !background) setError(err instanceof Error ? err.message : 'Could not load this sales record.') }
      finally { if (active && !background) setLoading(false) }
    }
    void load()
    const stop = watchOrderUpdates(() => load(true))
    return () => { active = false; stop() }
  }, [view])

  useEffect(() => {
    const clear = () => setPrintState(null)
    window.addEventListener('afterprint', clear)
    return () => window.removeEventListener('afterprint', clear)
  }, [])

  const title = titles[view]
  const sortOptions = view === 'stock'
    ? [{ value: 'name', label: 'Name A–Z' }, { value: 'name-desc', label: 'Name Z–A' }]
    : [{ value: 'newest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }, { value: 'name', label: 'Name A–Z' }]
  const selectedSort = sortOptions.find(option => option.value === sort) ?? sortOptions[0]
  const table = useMemo<{ headers: string[]; rows: Row[] }>(() => {
    if (view === 'stock') return {
      headers: ['Product', 'SKU', 'Category', 'Available', 'Stock value'],
      rows: stock.map(item => ({
        id: item.id, label: item.name,
        cells: [item.name, item.sku || '—', item.category || '—', `${item.availableQuantity} ${item.unit || 'pcs'}`, money(item.availableQuantity * Number(item.sellPrice || 0))],
      })),
    }
    if (view === 'warehouse-requests') return {
      headers: ['Reference', 'Status', 'Materials', 'Submitted'],
      rows: requests.map(request => ({
        id: request.id, label: request.reference, date: request.createdAt,
        cells: [request.reference, statusLabel(request.status), request.items?.map(item => `${item.requestedQuantity} × ${item.inventoryItem?.name || 'Material'}`).join(' · ') || '—', dateLabel(request.createdAt)],
      })),
    }
    if (view === 'receipts' || view === 'payments') return {
      headers: ['Receipt', 'Customer', view === 'payments' ? 'Received / Change' : 'Items', 'Total', 'Recorded by', 'Created'],
      rows: sales.map(sale => ({
        id: sale.id, label: sale.customerName || 'Walk-in customer', date: sale.createdAt,
        cells: [
          sale.reference, sale.customerName || 'Walk-in customer',
          view === 'payments' ? `${money(sale.paymentAmount)} / ${money(sale.changeAmount)}` : sale.items.map(item => `${item.quantity} × ${item.name}`).join(' · '),
          money(sale.total), sale.createdBy?.name || 'Sales staff', dateLabel(sale.createdAt),
        ],
      })),
    }
    const matchingOrders = view === 'completed'
      ? orders.filter(order => order.isFullyReceived ?? (order.status === 'COMPLETED'))
      : orders
    return {
      headers: ['Order', 'Client', 'Status', 'Items', 'Total', 'Created'],
      rows: matchingOrders.map(order => ({
        id: order.id, label: order.clientName || order.reference, date: order.createdAt, proofUrl: order.proofOfDelivery?.imageUrl,
        cells: [
          order.reference, order.clientName || 'Client',
          [
            statusLabel(order.status),
            order.fulfillmentMethod === 'DELIVERY' && order.deliveryStatus ? riderDeliveryLabel(normalizeRiderDeliveryStatus(order.deliveryStatus)) : '',
            order.expectedArrivalAt && !['CANCELLED', 'DELIVERED', 'RETURNED'].includes(order.deliveryStatus || '') && order.status !== 'CANCELLED'
              ? `Expected ${formatDeliveryTime(order.expectedArrivalAt)}` : '',
          ].filter(Boolean).join(' · '),
          order.items.map(item => `${item.quantity} × ${item.name}`).join(' · '),
          money(Number(order.total) + Number(order.shipping || 0)), dateLabel(order.createdAt),
        ],
      })),
    }
  }, [view, orders, sales, requests, stock])

  const term = query.trim().toLowerCase()
  const rows = table.rows.filter(row => !term || row.cells.some(cell => cell.toLowerCase().includes(term))).sort((a, b) => {
    if (selectedSort.value === 'name' || selectedSort.value === 'name-desc') {
      return (selectedSort.value === 'name-desc' ? -1 : 1) * a.label.localeCompare(b.label)
    }
    return (selectedSort.value === 'oldest' ? 1 : -1) * (a.date || '').localeCompare(b.date || '')
  })
  const visibleRows = printState?.rows ?? rows
  const headers = printState?.headers ?? table.headers

  async function printList() {
    const note = [`${rows.length} ${rows.length === 1 ? 'record' : 'records'}`, selectedSort.label, term ? `Search: ${query.trim()}` : ''].filter(Boolean).join(' · ')
    setPreparingPrint(true)
    let preparer = 'Administration'
    try {
      const response = await fetch('/api/auth/me', { cache: 'no-store' })
      if (response.ok) preparer = (await response.json()).user?.name || preparer
    } catch { /* Use the department name if the account is unavailable. */ }
    try {
      flushSync(() => setPrintState({ preparer, headers: table.headers, rows, note }))
      await printHeader.current?.querySelector('img')?.decode().catch(() => {})
      window.print()
    } finally {
      setPreparingPrint(false)
    }
  }

  return (
    <div className={`space-y-5 ${printState ? 'department-report-page' : ''}`}>
      <DepartmentReportStyles />
      <header className="reports-print-hidden rounded-2xl bg-gradient-to-br from-slate-950 to-cyan-950 p-5 text-white sm:p-7">
        <Link href="/admin/sales" className="text-xs font-semibold text-cyan-200 hover:underline">← Sales overview</Link>
        <h1 className="mt-2 text-2xl font-bold sm:text-4xl">{title.title}</h1>
        <p className="mt-2 text-sm text-slate-300">{title.subtitle}</p>
      </header>
      <nav aria-label="Sales records" className="reports-print-hidden flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2">
        {(Object.entries(titles) as [View, typeof title][]).map(([key, item]) => (
          <Link key={key} href={`/admin/sales/${key}`} aria-current={key === view ? 'page' : undefined} className={`rounded-lg px-3 py-2 text-xs font-bold ${key === view ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}>{item.title}</Link>
        ))}
      </nav>
      <div className="reports-print-hidden flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <label className="min-w-0 flex-1 text-xs font-semibold text-slate-700">Search
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={`Search ${title.title.toLowerCase()}`} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" />
        </label>
        <label className="text-xs font-semibold text-slate-700">Sort by
          <select value={selectedSort.value} onChange={event => setSort(event.target.value)} className="mt-1 block rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            {sortOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <button type="button" onClick={() => void printList()} disabled={loading || preparingPrint || !rows.length || !!error} className="rounded-lg bg-cyan-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{preparingPrint ? 'Preparing…' : 'Print list'}</button>
      </div>
      {printState && <div ref={printHeader} className="hidden print:block">
        <DepartmentReportPrint title={`${title.title} register`} preparedBy={{ name: printState.preparer, role: 'ADMIN' }} period={{ startDate: '', endDate: '' }} filterNote={printState.note} />
      </div>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}
      {loading ? <p role="status" className="p-4 text-sm text-slate-600">Loading records…</p> : !visibleRows.length ? (
        !error && <p className="rounded-xl bg-white p-4 text-sm text-slate-600">{term ? 'No records match your search.' : 'No records found for this view.'}</p>
      ) : (
        <section className="report-table overflow-x-auto rounded-xl border border-slate-200 bg-white print:rounded-none print:border-0">
          <table className="w-full min-w-[620px] text-left text-xs">
            <thead className="bg-slate-900 text-white"><tr>{headers.map(label => <th key={label} scope="col" className="px-3 py-3">{label}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {visibleRows.map(row => (
                <tr key={row.id} className="align-top">
                  {row.cells.map((cell, index) => (
                    <td key={index} className="break-words px-3 py-3">
                      {index === 0 ? <strong>{cell}</strong> : cell}
                      {index === 0 && row.proofUrl && <a className="reports-print-hidden mt-1 block font-semibold text-cyan-800 underline" href={row.proofUrl} target="_blank" rel="noreferrer">View delivery proof</a>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  )
}
