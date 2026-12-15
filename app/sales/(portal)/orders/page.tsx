'use client'

import { useEffect, useState, useCallback } from 'react'
import { flushSync } from 'react-dom'
import SalesOrderPrint from '../../../../components/sales/SalesOrderPrint'
import { getReportPreparerDetails } from '@/lib/report-preparer'
import { isSikatPayTestOrder, SIKATPAY_TEST_PAID } from '../../../../lib/sikatpay-test-status'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import EmptyState from '../../../../components/admin/EmptyState'
import { CartIcon, CheckCircleIcon, SearchIcon } from '../../../../components/admin/icons'
import type { OrderObj } from '../../../../components/admin/types'
import { formatDeliveryTime, normalizeRiderDeliveryStatus, riderDeliveryLabel } from '@/lib/rider-delivery-status'
import { watchOrderUpdates } from '@/lib/order-refresh'

type Filter = 'ALL' | 'PENDING' | 'APPROVED' | 'PROCESSING' | 'READY_FOR_PICKUP' | 'SHIPPED' | 'DELIVERED' | 'COMPLETED' | 'CANCELLED' | 'AWAITING_ASSIGNMENT' | 'ASSIGNED' | 'PICKED_UP' | 'OUT_FOR_DELIVERY' | 'RESCHEDULED' | 'REFUSED_BY_CUSTOMER' | 'DELIVERY_FAILED' | 'RETURNED'

const FULFILLMENT_VIEWS = [
  { value: 'DELIVERY', label: 'Delivery', description: 'Assign riders and track deliveries.' },
  { value: 'PICKUP', label: 'Pickup', description: 'Prepare orders and confirm customer pickup.' },
] as const

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'ALL', label: 'All Orders' },
  { value: 'PENDING', label: 'New / Pending' },
  { value: 'APPROVED', label: 'Confirmed' },
  { value: 'PROCESSING', label: 'Preparing' },
  { value: 'READY_FOR_PICKUP', label: 'Ready for pickup' },
  { value: 'SHIPPED', label: 'Dispatched / In Delivery' },
  { value: 'DELIVERED', label: 'Delivered (Awaiting Receipt)' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'AWAITING_ASSIGNMENT', label: 'Awaiting rider' },
  { value: 'ASSIGNED', label: 'Assigned' },
  { value: 'PICKED_UP', label: 'Picked Up' },
  { value: 'OUT_FOR_DELIVERY', label: 'Out for Delivery' },
  { value: 'RESCHEDULED', label: 'Rescheduled' },
  { value: 'REFUSED_BY_CUSTOMER', label: 'Refused by Customer' },
  { value: 'DELIVERY_FAILED', label: 'Delivery Failed' },
  { value: 'RETURNED', label: 'Returned' },
]

const STATUS_STYLES: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-700',
  APPROVED: 'bg-blue-100 text-blue-700',
  PROCESSING: 'bg-violet-100 text-violet-700',
  SHIPPED: 'bg-indigo-100 text-indigo-700',
  READY_FOR_PICKUP: 'bg-indigo-100 text-indigo-700',
  DELIVERED: 'bg-cyan-100 text-cyan-800',
  COMPLETED: 'bg-emerald-100 text-emerald-700',
  CANCELLED: 'bg-red-100 text-red-600',
}

const DELIVERY_STATUS_STYLES: Record<string, string> = {
  AWAITING_ASSIGNMENT: 'bg-slate-100 text-slate-700 border-slate-300',
  ASSIGNED: 'bg-amber-50 text-amber-800 border-amber-300',
  PICKED_UP: 'bg-blue-50 text-blue-800 border-blue-300',
  OUT_FOR_DELIVERY: 'bg-indigo-50 text-indigo-800 border-indigo-300',
  RESCHEDULED: 'bg-amber-50 text-amber-800 border-amber-300',
  REFUSED_BY_CUSTOMER: 'bg-orange-50 text-orange-800 border-orange-300',
  PREPARING_DISPATCH: 'bg-blue-50 text-blue-800 border-blue-300',
  IN_TRANSIT: 'bg-indigo-50 text-indigo-800 border-indigo-300',
  DELIVERED: 'bg-emerald-50 text-emerald-800 border-emerald-300',
  DELIVERY_FAILED: 'bg-red-50 text-red-800 border-red-300',
  CANCELLATION_REQUESTED: 'bg-orange-50 text-orange-800 border-orange-300',
  CANCELLED: 'bg-gray-100 text-gray-700 border-gray-300',
  RETURN_REQUESTED: 'bg-purple-50 text-purple-800 border-purple-300',
  RETURNED: 'bg-purple-100 text-purple-900 border-purple-300',
}

type Rider = {
  id: string
  name: string
  email: string
  phone?: string | null
  available?: boolean
}

function formatDate(iso?: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getSalesStatus(order: OrderObj) {
  if (order.fulfillmentMethod !== 'DELIVERY') return order.status
  if (!order.riderId && !order.deliveryStatus) return 'AWAITING_ASSIGNMENT'
  return normalizeRiderDeliveryStatus(order.deliveryStatus)
}

function getSalesStatusLabel(order: OrderObj) {
  return order.fulfillmentMethod === 'DELIVERY' && order.riderId
    ? riderDeliveryLabel(getSalesStatus(order))
    : getSalesStatus(order).replace(/_/g, ' ')
}

export default function SalesOrdersPage() {
  const router = useRouter()
  const [orders, setOrders] = useState<OrderObj[]>([])
  const [riders, setRiders] = useState<Rider[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [fulfillment, setFulfillment] = useState<'DELIVERY' | 'PICKUP'>('DELIVERY')
  const [filter, setFilter] = useState<Filter>('ALL')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sort, setSort] = useState('newest')
  const [printSelection, setPrintSelection] = useState<React.ComponentProps<typeof SalesOrderPrint>['selection'] | null>(null)

  // Rider assignment state
  const [viewingOrderSnapshot, setViewingOrder] = useState<OrderObj | null>(null)
  const viewingOrder = orders.find(order => order.id === viewingOrderSnapshot?.id) ?? viewingOrderSnapshot
  const [assigningOrder, setAssigningOrder] = useState<OrderObj | null>(null)
  const [selectedRiderId, setSelectedRiderId] = useState('')
  const [assigning, setAssigning] = useState(false)
  const [assignError, setAssignError] = useState('')

  // Proof of delivery modal
  const [viewingProof, setViewingProof] = useState<OrderObj | null>(null)

  // Delivery history modal
  const [viewingHistorySnapshot, setViewingHistory] = useState<OrderObj | null>(null)
  const viewingHistory = orders.find(order => order.id === viewingHistorySnapshot?.id) ?? viewingHistorySnapshot

  // Order approval / shipping fee modal
  const [confirmingOrder, setConfirmingOrder] = useState<OrderObj | null>(null)
  const [shippingFee, setShippingFee] = useState('')
  const [pickupOrder, setPickupOrder] = useState<OrderObj | null>(null)
  const [pickupError, setPickupError] = useState('')
  const [completedPickup, setCompletedPickup] = useState('')
  const [updatingOrder, setUpdatingOrder] = useState(false)

  const load = useCallback(async () => {
    try {
      setLoading(true)
      const [ordersRes, ridersRes] = await Promise.all([
        fetch('/api/orders'),
        fetch('/api/users?role=RIDER'),
      ])
      if (ordersRes.status === 401) {
        router.push('/sales/login')
        return
      }
      if (!ordersRes.ok) throw new Error('Failed to load orders')
      const ordersData = await ordersRes.json()
      setOrders(ordersData.orders || [])

      if (ridersRes.ok) {
        const ridersData = await ridersRes.json()
        setRiders(ridersData.users || [])
      }
      setError('')
    } catch (e: any) {
      setError(e.message || 'Failed to load orders')
    } finally {
      setLoading(false)
    }
  }, [router])

  useEffect(() => {
    void load()
    return watchOrderUpdates(async () => {
      try {
        const response = await fetch('/api/orders', { cache: 'no-store' })
        if (response.ok) setOrders((await response.json()).orders || [])
      } catch { /* Keep the last loaded records and retry on the next refresh. */ }
    })
  }, [load])

  async function handleAssignRider() {
    if (!assigningOrder || !selectedRiderId) return
    setAssigning(true)
    setAssignError('')
    try {
      const res = await fetch('/api/orders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: assigningOrder.id,
          riderId: selectedRiderId,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to assign rider')
      setAssigningOrder(null)
      setSelectedRiderId('')
      await load()
    } catch (e: any) {
      setAssignError(e.message || 'Failed to assign rider')
    } finally {
      setAssigning(false)
    }
  }

  async function updateOrder(order: OrderObj, status: 'APPROVED' | 'PROCESSING' | 'READY_FOR_PICKUP' | 'COMPLETED') {
    const body: { id: string; status: string; shipping?: number } = { id: order.id, status }
    if (status === 'APPROVED' && order.fulfillmentMethod === 'DELIVERY' && !order.shippingConfirmed) {
      const fee = Number(shippingFee)
      if (!Number.isFinite(fee) || fee < 0) {
        setError('Please provide a valid delivery fee')
        return
      }
      body.shipping = fee
    }

    setUpdatingOrder(true)
    try {
      const res = await fetch('/api/orders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to update order')
      setConfirmingOrder(null)
      setPickupOrder(null)
      if (status === 'COMPLETED') setCompletedPickup(order.reference || 'Order')
      setViewingOrder(null)
      setShippingFee('')
      await load()
    } catch (e: any) {
      if (status === 'COMPLETED') setPickupError(e.message || 'Failed to complete pickup')
      else setError(e.message || 'Failed to update order')
    } finally {
      setUpdatingOrder(false)
    }
  }

  useEffect(() => {
    const clearPrint = () => setPrintSelection(null)
    window.addEventListener('afterprint', clearPrint)
    return () => window.removeEventListener('afterprint', clearPrint)
  }, [])

  async function printOrders(selection:
    | { kind: 'list'; orders: OrderObj[]; criteria: string[] }
    | { kind: 'order'; order: OrderObj }
  ) {
    const preparedBy = await getReportPreparerDetails('Sales Department', 'SALES')
    flushSync(() => setPrintSelection({ ...selection, preparedBy }))
    await document.querySelector<HTMLImageElement>('.sales-orders-print .sales-letterhead-logo')?.decode().catch(() => {})
    window.print()
  }

  const start = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : -Infinity
  const end = dateTo ? new Date(`${dateTo}T00:00:00`) : null
  const endExclusive = end ? end.setDate(end.getDate() + 1) : Infinity
  const invalidDates = Boolean(dateFrom && dateTo && dateFrom > dateTo)
  const printCriteria = [
    fulfillment === 'DELIVERY' ? 'Delivery orders' : 'Pickup orders',
    sort === 'status' ? 'Order status' : sort === 'oldest' ? 'Oldest first' : 'Newest first',
    dateFrom ? `From ${dateFrom}` : '',
    dateTo ? `Through ${dateTo}` : '',
    filter !== 'ALL' ? `Status: ${FILTERS.find((option) => option.value === filter)?.label}` : '',
    query.trim() ? `Search: ${query.trim()}` : '',
  ].filter(Boolean)

  const fulfillmentOrders = orders.filter((order) => (order.fulfillmentMethod ?? 'DELIVERY') === fulfillment)
  const statusFilters = FILTERS.filter(({ value }) => fulfillment === 'DELIVERY'
    ? value !== 'READY_FOR_PICKUP' && value !== 'COMPLETED'
    : !['SHIPPED', 'DELIVERED', 'AWAITING_ASSIGNMENT', 'ASSIGNED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'RESCHEDULED', 'REFUSED_BY_CUSTOMER', 'DELIVERY_FAILED', 'RETURNED'].includes(value))
  const visible = fulfillmentOrders.filter((o) => {
    const matchesFilter = filter === 'ALL' || getSalesStatus(o) === filter
    const q = query.trim().toLowerCase()
    const matchesQuery =
      !q ||
      (o.clientName || '').toLowerCase().includes(q) ||
      (o.email || '').toLowerCase().includes(q) ||
      (o.phone || '').toLowerCase().includes(q) ||
      (o.reference || '').toLowerCase().includes(q) ||
      (o.trackingNumber || '').toLowerCase().includes(q) ||
      (o.riderName || '').toLowerCase().includes(q) ||
      (o.items || []).some((it) => (it.name || '').toLowerCase().includes(q))
    const time = new Date(o.createdAt).getTime()
    return matchesFilter && matchesQuery && !invalidDates && time >= start && time < endExclusive
  }).sort((a, b) => {
    if (sort === 'status') {
      const statusDifference = FILTERS.findIndex(({ value }) => value === getSalesStatus(a))
        - FILTERS.findIndex(({ value }) => value === getSalesStatus(b))
      if (statusDifference !== 0) return statusDifference
    }
    const difference = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    return sort === 'oldest' ? -difference : difference
  })

  const pendingCount = orders.filter((o) => o.status === 'PENDING' && !isSikatPayTestOrder(o.paymentStatus || '')).length

  return (
    <div className="sales-orders-page space-y-5">
      <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-5 py-6 text-white shadow-xl shadow-slate-200 sm:px-7">
        <div className="absolute -right-16 -top-24 h-64 w-64 rounded-full bg-yellow-400/20 blur-3xl" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.22em] text-yellow-300"><span className="h-2 w-2 rounded-full bg-emerald-400" /> Sales operations</div>
            <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">Client orders</h1>
            <p className="mt-2 max-w-xl text-sm font-medium leading-6 text-slate-300">Review incoming orders, confirm fulfillment, coordinate delivery, and keep every customer updated.</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div className="rounded-2xl bg-white/10 p-3 ring-1 ring-white/10"><div className="text-[10px] font-black uppercase tracking-wider text-slate-400">All orders</div><div className="mt-1 text-2xl font-black">{orders.length}</div></div>
            <div className="rounded-2xl bg-white/10 p-3 ring-1 ring-white/10"><div className="text-[10px] font-black uppercase tracking-wider text-slate-400">Needs review</div><div className="mt-1 text-2xl font-black">{pendingCount}</div></div>
            <div className="col-span-2 rounded-2xl bg-yellow-400 p-3 text-slate-950 sm:col-span-1"><div className="text-[10px] font-black uppercase tracking-wider text-slate-700">Completed sales</div><div className="mt-1 text-xl font-black">₱{orders.filter((o) => o.isFullyReceived).reduce((sum, o) => sum + Number(o.total || 0), 0).toLocaleString()}</div></div>
          </div>
        </div>
      </section>
      <div role="group" aria-label="Fulfillment method" className="grid gap-3 sm:grid-cols-2">
        {FULFILLMENT_VIEWS.map(({ value, label, description }) => {
          const selected = fulfillment === value
          const count = orders.filter((order) => (order.fulfillmentMethod ?? 'DELIVERY') === value).length
          return (
            <button
              key={value}
              type="button"
              aria-pressed={selected}
              onClick={() => {
                if (selected) return
                setFulfillment(value)
                setFilter('ALL')
              }}
              className={`flex items-center gap-4 rounded-3xl border p-4 text-left shadow-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600 sm:p-5 ${
                selected ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white hover:border-amber-300'
              }`}
            >
              <span className={`grid size-11 shrink-0 place-items-center rounded-2xl ${selected ? 'bg-amber-300 text-slate-950' : 'bg-slate-100 text-slate-600'}`}>
                {value === 'PICKUP' ? <CartIcon className="size-5" /> : <span aria-hidden="true">&#8599;</span>}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-black text-slate-900">{label}</span>
                <span className="mt-1 block text-xs leading-5 text-slate-600">{description}</span>
              </span>
              <span className="rounded-full bg-white px-3 py-1 text-xs font-bold tabular-nums text-slate-700 ring-1 ring-slate-200">{count}</span>
            </button>
          )
        })}
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-bold text-slate-700">
              Status
              <select value={filter} onChange={(event) => setFilter(event.target.value as Filter)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm">
                {statusFilters.map(({ value, label }) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-bold text-slate-700">
              Sort by
              <select value={sort} onChange={(event) => setSort(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm">
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="status">Order status</option>
              </select>
            </label>
          </div>
          <div className="relative lg:w-72"><SearchIcon className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" /><input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search orders or customers..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3 text-xs font-bold text-slate-700 outline-none transition focus:border-yellow-400 focus:bg-white focus:ring-4 focus:ring-yellow-100"
          />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-4">
          <label className="text-xs font-bold text-slate-700">
            From
            <input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} className="mt-1 block rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm" />
          </label>
          <label className="text-xs font-bold text-slate-700">
            Through
            <input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} className="mt-1 block rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm" />
          </label>
          <button
            type="button"
            disabled={loading || Boolean(error) || visible.length === 0}
            onClick={() => void printOrders({ kind: 'list', orders: visible, criteria: printCriteria })}
            className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50"
          >
            Print list
          </button>
        </div>
        {invalidDates && <p role="alert" className="mt-2 text-xs font-semibold text-red-700">The end date must be on or after the start date.</p>}
      </div>

      {fulfillment === 'PICKUP' && completedPickup && (
        <p role="status" className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          <CheckCircleIcon className="size-5 shrink-0" /> Pickup completed for {completedPickup}.
        </p>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-600">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-slate-200/70" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<CartIcon className="h-6 w-6" />}
          title={fulfillmentOrders.length === 0 ? `No ${fulfillment.toLowerCase()} orders yet` : 'No orders match your filters'}
          message={fulfillmentOrders.length === 0 ? 'New orders for this fulfillment method will appear here.' : 'Try adjusting the date range, search, or status filter.'}
        />
      ) : (
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left">
              <thead className="border-b border-slate-800 bg-slate-950">
                <tr>
                  <th className="px-5 py-4 text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Order ID</th>
                  <th className="px-5 py-4 text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Customer / Client</th>
                  <th className="px-5 py-4 text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Order status</th>
                  <th className="px-5 py-4 text-right text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.map((order) => (
                  <tr key={order.id} className="transition hover:bg-yellow-50/40">
                    <td className="px-5 py-5"><div className="font-mono text-xs font-black text-slate-900">{order.reference}</div><div className="mt-1 text-[10px] font-medium text-slate-400">{formatDate(order.createdAt)}</div></td>
                    <td className="px-5 py-4">
                      <div className="text-sm font-black text-slate-800">{order.clientName || 'Unnamed client'}</div><div className="mt-1 text-[10px] font-medium text-slate-400">{order.items?.length || 0} line items · {order.fulfillmentMethod === 'DELIVERY' ? 'Delivery' : 'Pickup'}</div>
                    </td>
                    <td className="px-5 py-5">
                      <span className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-wide ${order.fulfillmentMethod === 'DELIVERY' && order.riderId ? DELIVERY_STATUS_STYLES[getSalesStatus(order)] || 'bg-slate-100 text-slate-600' : STATUS_STYLES[order.status] || 'bg-slate-100 text-slate-600'}`}>
                        {isSikatPayTestOrder(order.paymentStatus || '') ? order.paymentStatus === SIKATPAY_TEST_PAID ? 'Test paid' : 'Test pending' : getSalesStatusLabel(order)}
                      </span>
                    </td>
                    <td className="px-5 py-5 text-right">
                      <button
                        onClick={() => setViewingOrder(order)}
                        className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-black text-white shadow-sm transition hover:bg-yellow-400 hover:text-slate-900"
                      >
                        View details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {viewingOrder && (() => {
        const order = viewingOrder
        const testOrder = isSikatPayTestOrder(order.paymentStatus || '')
        const isDelivery = order.fulfillmentMethod !== 'PICKUP'
        const deliveryStatus = order.deliveryStatus || 'AWAITING_ASSIGNMENT'
        return (
          <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && setViewingOrder(null)}>
            <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white shadow-2xl">
              <div className="sticky top-0 z-10 flex items-start justify-between border-b border-slate-100 bg-white/95 px-6 py-5 backdrop-blur">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-yellow-600">Order details</p>
                  <h2 className="mt-1 font-mono text-xl font-black text-slate-900">{order.reference}</h2>
                  <p className="mt-1 text-xs text-slate-500">Placed {formatDate(order.createdAt)}</p>
                </div>
                <button onClick={() => setViewingOrder(null)} className="rounded-full px-3 py-1 text-2xl leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-800" aria-label="Close order details">×</button>
              </div>

              <div className="grid gap-4 p-6 md:grid-cols-2">
                <div className="rounded-2xl bg-slate-50 p-4">
                  <h3 className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Customer / Client</h3>
                  <p className="mt-2 text-sm font-black text-slate-900">{order.clientName || 'Unnamed client'}</p>
                  <p className="mt-1 text-xs text-slate-600">{order.email || 'No email provided'}</p>
                  <p className="text-xs text-slate-600">{order.phone || 'No phone provided'}</p>
                  {isDelivery && <p className="mt-3 rounded-xl bg-white p-3 text-xs text-slate-700"><span className="font-bold">Address: </span>{[order.address, order.barangay, order.city, order.province, order.postalCode].filter(Boolean).join(', ') || 'No address provided'}</p>}
                  {order.deliveryNotes && <p className="mt-2 text-xs italic text-slate-500">Notes: {order.deliveryNotes}</p>}
                </div>

                <div className="rounded-2xl border border-slate-200 p-4">
                  <h3 className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">{isDelivery && order.riderId ? 'Delivery status' : 'Order status'}</h3>
                  <span className={`mt-2 inline-flex rounded-full border px-2.5 py-1 text-[10px] font-black uppercase ${isDelivery && order.riderId ? DELIVERY_STATUS_STYLES[getSalesStatus(order)] || 'bg-slate-100 text-slate-600' : STATUS_STYLES[order.status] || 'bg-slate-100 text-slate-600'}`}>{isSikatPayTestOrder(order.paymentStatus || '') ? order.paymentStatus === SIKATPAY_TEST_PAID ? 'Test paid' : 'Test pending' : getSalesStatusLabel(order)}</span>
                  {testOrder && <p className="mt-2 text-xs font-semibold text-blue-800">SikatPay simulation. Fulfillment is disabled.</p>}
                  <div className="mt-3 space-y-1 text-xs text-slate-600">
                    <p><span className="font-bold">Fulfillment:</span> {isDelivery ? 'Delivery' : 'Pickup'}</p>
                    <p><span className="font-bold">Payment:</span> {(order.paymentMethod || 'Not specified').replace(/_/g, ' ')} · {order.paymentStatus || 'UNPAID'}</p>
                    {isDelivery && <p><span className="font-bold">Delivery:</span> <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${DELIVERY_STATUS_STYLES[deliveryStatus] || 'bg-slate-100 text-slate-700'}`}>{riderDeliveryLabel(deliveryStatus)}</span></p>}
                    {isDelivery && order.expectedArrivalAt && <p><span className="font-bold">Expected arrival:</span> {formatDeliveryTime(order.expectedArrivalAt)}</p>}
                    {order.trackingNumber && <p><span className="font-bold">Tracking:</span> {order.trackingNumber}</p>}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 p-4 md:col-span-2">
                  <h3 className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Items and total</h3>
                  <div className="mt-3 divide-y divide-slate-100">
                    {(order.items || []).map((item) => <div key={item.id} className="flex flex-col gap-2 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"><div><span className="font-semibold text-slate-700">{item.name}</span><div className="mt-1 flex flex-wrap items-center gap-2"><span className="text-slate-500">Requested: {item.quantity} {item.unit || 'pcs'}</span><span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wide ${item.stockSource === 'SALES_STOCK' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>{item.stockSource === 'SALES_STOCK' ? (order.usesSalesStock ? 'Allocated from Sales Stock' : 'Available in Sales Stock') : 'Warehouse fulfillment required'}</span></div></div><div className="text-left font-bold text-slate-500 sm:text-right"><div>{item.salesStockAvailable ?? 0} {item.unit || 'pcs'} in Sales Stock</div>{item.unitPrice > 0 && <div className="mt-1">· ₱{(Number(item.unitPrice) * item.quantity).toLocaleString()}</div>}</div></div>)}
                  </div>
                  <div className="mt-3 space-y-1 border-t border-slate-200 pt-3 text-xs">
                    <div className="flex justify-between text-slate-600"><span>Items subtotal</span><span>₱{Number(order.total || 0).toLocaleString()}</span></div>
                    {isDelivery && <div className="flex justify-between text-slate-600"><span>Delivery fee</span><span>₱{Number(order.shipping || 0).toLocaleString()}</span></div>}
                    <div className="flex justify-between text-sm font-black text-slate-900"><span>Grand total</span><span>₱{(Number(order.total || 0) + Number(order.shipping || 0)).toLocaleString()}</span></div>
                  </div>
                </div>

                {isDelivery && <div className="rounded-2xl bg-slate-50 p-4 md:col-span-2"><h3 className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Rider and fulfillment</h3><p className="mt-2 text-xs text-slate-700">{order.riderName ? `${order.riderName}${order.assignedRider?.phone ? ` · ${order.assignedRider.phone}` : ''}` : 'No delivery rider assigned yet.'}</p>{order.deliveryFailedReason && <p className="mt-2 text-xs text-red-600"><span className="font-bold">Failed reason:</span> {order.deliveryFailedReason}</p>}</div>}
                {order.warehouseRequest && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 md:col-span-2"><h3 className="text-[10px] font-black uppercase tracking-[0.16em] text-emerald-700">Warehouse request</h3><p className="mt-2 text-xs font-bold text-emerald-900">{order.warehouseRequest.reference}</p><p className="text-xs text-emerald-700">Status: {order.warehouseRequest.status.replace(/_/g, ' ')}</p></div>}
              </div>

              <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-6 py-4">
                <button type="button" onClick={() => void printOrders({ kind: 'order', order })} className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">Print order</button>
                {!testOrder && order.status === 'PENDING' && <button onClick={() => { setConfirmingOrder(order); setShippingFee(order.shipping ? String(order.shipping) : ''); setViewingOrder(null) }} className="rounded-xl bg-yellow-400 px-4 py-2 text-xs font-black text-black hover:bg-yellow-300">Confirm order</button>}
                {order.usesSalesStock && order.status === 'APPROVED' && (
                  <button onClick={() => void updateOrder(order, 'PROCESSING')} disabled={updatingOrder || (order.paymentMethod === 'GCASH' && order.paymentStatus !== 'PAID')} className="rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">Start preparing</button>
                )}
                {order.usesSalesStock && !isDelivery && order.status === 'PROCESSING' && (
                  <button onClick={() => void updateOrder(order, 'READY_FOR_PICKUP')} disabled={updatingOrder} className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">Mark ready for pickup</button>
                )}
                {!testOrder && !isDelivery && order.status === 'READY_FOR_PICKUP' && (
                  <button onClick={() => { setPickupError(''); setPickupOrder(order); setViewingOrder(null) }} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800">
                    <CheckCircleIcon className="size-4" /> Mark picked up
                  </button>
                )}
                {!testOrder && isDelivery && !order.riderId && !['DELIVERED', 'COMPLETED', 'CANCELLED'].includes(order.status) && <button onClick={() => { setAssigningOrder(order); setSelectedRiderId(''); setAssignError(''); setViewingOrder(null) }} className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">Assign rider</button>}
                {order.proofOfDelivery && <button onClick={() => { setViewingProof(order); setViewingOrder(null) }} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-black text-white hover:bg-emerald-500">View delivery proof</button>}
                {order.deliveryHistories && order.deliveryHistories.length > 0 && <button onClick={() => { setViewingHistory(order); setViewingOrder(null) }} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50">Delivery timeline</button>}
                <button onClick={() => setViewingOrder(null)} className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-black text-white hover:bg-slate-800">Close</button>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Assign Rider Modal */}
      {assigningOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-black text-slate-900">Assign Delivery Rider</h2>
            <p className="mt-1 text-xs text-slate-500">
              Assign an authorized ELETTRO rider to order{' '}
              <span className="font-mono font-bold text-slate-800">{assigningOrder.reference}</span>. A unique tracking
              number will be generated automatically.
            </p>

            {assignError && (
              <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-600">
                {assignError}
              </div>
            )}

            <div className="mt-4">
              <label className="block text-xs font-bold text-slate-700">Select Active Rider</label>
              {riders.length === 0 ? (
                <div className="mt-1 rounded-xl bg-amber-50 p-3 text-xs text-amber-800 font-medium">
                  No active rider accounts found. Please ensure rider users exist with role RIDER and status ACTIVE.
                </div>
              ) : (
                <select
                  value={selectedRiderId}
                  onChange={(e) => setSelectedRiderId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 p-2.5 text-xs font-bold text-slate-800 focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-400"
                >
                  <option value="">-- Choose a rider --</option>
                  {riders.map((r) => (
                    <option key={r.id} value={r.id} disabled={r.available === false}>
                      {r.name} ({r.email}) {r.phone ? `· ${r.phone}` : ''} {r.available === false ? '(Unavailable)' : '(Available)'}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAssigningOrder(null)}
                disabled={assigning}
                className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAssignRider}
                disabled={assigning || !selectedRiderId}
                className="rounded-xl bg-yellow-400 px-5 py-2 text-xs font-black text-black shadow-sm transition hover:bg-yellow-300 disabled:opacity-50"
              >
                {assigning ? 'Assigning...' : 'Confirm Assignment'}
              </button>
            </div>
          </div>
        </div>
      )}

      {pickupOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-labelledby="pickup-title" className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <div className="grid size-12 place-items-center rounded-2xl bg-emerald-100 text-emerald-800">
              <CheckCircleIcon className="size-6" />
            </div>
            <h2 id="pickup-title" className="mt-4 text-xl font-black text-slate-900">Confirm customer pickup</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Confirm that {pickupOrder.clientName || 'the customer'} collected order <strong>{pickupOrder.reference}</strong>.
            </p>
            {pickupError && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{pickupError}</p>}
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button type="button" disabled={updatingOrder} onClick={() => { setViewingOrder(pickupOrder); setPickupOrder(null) }} className="rounded-xl px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100">Back</button>
              <button type="button" disabled={updatingOrder} onClick={() => void updateOrder(pickupOrder, 'COMPLETED')} className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50">
                {updatingOrder ? 'Completing...' : 'Complete pickup'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Order / Set Shipping Fee Modal */}
      {confirmingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-black text-slate-900">Confirm Order</h2>
            <p className="mt-1 text-xs text-slate-500">
              Confirm order <span className="font-mono font-bold text-slate-800">{confirmingOrder.reference}</span> for client{' '}
              {confirmingOrder.clientName}.
            </p>

            {confirmingOrder.fulfillmentMethod === 'DELIVERY' && !confirmingOrder.shippingConfirmed && (
              <div className="mt-4">
                <label className="block text-xs font-bold text-slate-700">Delivery Fee (₱)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={shippingFee}
                  onChange={(e) => setShippingFee(e.target.value)}
                  placeholder="e.g. 150"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 p-2.5 text-xs font-bold text-slate-800 focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-400"
                />
              </div>
            )}

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmingOrder(null)}
                disabled={updatingOrder}
                className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void updateOrder(confirmingOrder, 'APPROVED')}
                disabled={updatingOrder}
                className="rounded-xl bg-yellow-400 px-5 py-2 text-xs font-black text-black shadow-sm transition hover:bg-yellow-300 disabled:opacity-50"
              >
                {updatingOrder ? 'Confirming...' : 'Confirm & Proceed'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Proof of Delivery Modal */}
      {viewingProof && viewingProof.proofOfDelivery && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900">Proof of Delivery</h3>
                <div className="font-mono text-xs text-yellow-700 font-bold">
                  Tracking: {viewingProof.trackingNumber || viewingProof.proofOfDelivery.trackingNumber}
                </div>
              </div>
              <button
                onClick={() => setViewingProof(null)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-900">
                <Image
                  src={viewingProof.proofOfDelivery.imageUrl}
                  alt="Delivery Proof Photo"
                  fill
                  className="object-contain"
                  unoptimized
                />
              </div>

              <div className="rounded-xl bg-slate-50 p-3 text-xs space-y-1">
                <div>
                  <span className="font-bold text-slate-700">Delivered At: </span>
                  <span className="text-slate-600">{formatDeliveryTime(viewingProof.proofOfDelivery.deliveredAt)}</span>
                </div>
                {viewingProof.proofOfDelivery.recipientName && (
                  <div>
                    <span className="font-bold text-slate-700">Received By: </span>
                    <span className="text-slate-600">{viewingProof.proofOfDelivery.recipientName}</span>
                  </div>
                )}
                {viewingProof.proofOfDelivery.notes && (
                  <div>
                    <span className="font-bold text-slate-700">Rider Delivery Notes: </span>
                    <span className="text-slate-600 italic">{viewingProof.proofOfDelivery.notes}</span>
                  </div>
                )}
                <div>
                  <span className="font-bold text-slate-700">Rider: </span>
                  <span className="text-slate-600">{viewingProof.riderName || 'Assigned Rider'}</span>
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                onClick={() => setViewingProof(null)}
                className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-black text-white hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delivery Timeline Modal */}
      {viewingHistory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900">Delivery History Timeline</h3>
                <div className="font-mono text-xs text-slate-500">Order: {viewingHistory.reference}</div>
              </div>
              <button
                onClick={() => setViewingHistory(null)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 max-h-80 overflow-y-auto space-y-3">
              {(viewingHistory.deliveryHistories || []).map((h) => (
                <div key={h.id} className="relative flex items-start gap-3 border-l-2 border-yellow-400 pl-4 py-1">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-black text-slate-800 uppercase">
                        {h.status.replace(/_/g, ' ')}
                      </span>
                      <span className="text-[10px] text-slate-400">{formatDate(h.createdAt)}</span>
                    </div>
                    {h.notes && <div className="mt-1 text-xs text-slate-600">{h.notes}</div>}
                    {h.actorRole && (
                      <div className="mt-0.5 text-[10px] text-slate-400">Recorded by: {h.actorRole}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 flex justify-end">
              <button
                onClick={() => setViewingHistory(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {printSelection && <SalesOrderPrint selection={printSelection} />}
    </div>
  )
}
