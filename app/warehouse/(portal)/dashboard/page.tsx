'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { PackageIcon, InboxIcon, DocumentIcon, BarChartIcon } from '../../../../components/admin/icons'
import StockHealthPanel from '../../../../components/warehouse/StockHealthPanel'

type WarehouseStats = {
  totalProducts: number
  availableStockItems: number
  lowStockCount: number
  outOfStockCount: number
  totalRequests: number
  salesRequestsCount: number
  technicianRequestsCount: number
  totalRequestedQty: number
  totalReleasedQty: number
  totalMovements: number
  totalReceipts: number
}

type StockItem = { id: string; name: string; sku: string | null; quantity: number; reorderLevel: number }
type Movement = {
  id: string
  inventoryItem: Pick<StockItem, 'name' | 'sku'> & { unit: string | null }
  stockBefore: number
  stockAfter: number
  reason: string | null
  createdAt: string
}

const manilaTime = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' })

export default function WarehouseDashboardPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [summary, setSummary] = useState<WarehouseStats | null>(null)
  const [lowStockItems, setLowStockItems] = useState<any[]>([])
  const [salesRequests, setSalesRequests] = useState<any[]>([])
  const [technicianRequests, setTechnicianRequests] = useState<any[]>([])
  const [recentMovements, setRecentMovements] = useState<any[]>([])
  const [inventoryItems, setInventoryItems] = useState<StockItem[]>([])
  const [stockouts, setStockouts] = useState<Movement[]>([])
  const [releasedTodayCount, setReleasedTodayCount] = useState(0)

  useEffect(() => {
    async function loadData() {
      try {
        const res = await fetch('/api/department-reports?department=WAREHOUSE')
        if (res.status === 401) {
          router.push('/warehouse')
          return
        }
        if (!res.ok) throw new Error('Failed to load warehouse data')
        const data = await res.json()
        setSummary(data.summary)
        setLowStockItems(data.lowStockItems || [])
        setSalesRequests(data.salesRequests || [])
        setTechnicianRequests(data.technicianRequests || [])
        setRecentMovements(data.movements?.slice(0, 6) || [])
        setStockouts(data.movements.filter((m: Movement) => m.stockBefore > 0 && m.stockAfter <= 0))
        setInventoryItems(data.inventory || [])

        const day = new Intl.DateTimeFormat('en-PH', { dateStyle: 'short', timeZone: 'Asia/Manila' })
        const today = day.format(new Date())
        setReleasedTodayCount((data.receipts || []).filter((receipt: { createdAt: string }) =>
          day.format(new Date(receipt.createdAt)) === today
        ).length)
      } catch (err: any) {
        setError(err.message || 'Could not fetch warehouse dashboard metrics')
      } finally {
        setLoading(false)
      }
    }
    loadData()
  }, [router])

  return (
    <div className="mx-auto max-w-screen-2xl space-y-6">
      <header className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 px-6 py-8 text-white shadow-lg sm:px-9 sm:py-10">
        <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-28 size-80 rounded-full border-[44px] border-emerald-400/10" />
        <div className="relative flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-emerald-300/15 text-emerald-200">
              <PackageIcon className="size-6" />
            </div>
            <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Warehouse Dashboard</h1>
            <p className="mt-2 max-w-md text-sm leading-6 text-slate-300">Track inventory, review material requests, and monitor stock releases.</p>
          </div>
          <nav aria-label="Warehouse shortcuts" className="flex flex-wrap gap-2">
            <Link href="/warehouse/requests" className="rounded-xl bg-yellow-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-yellow-300">Review requests</Link>
            <Link href="/warehouse/inventory" className="rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-bold hover:bg-white/20">Open inventory</Link>
            <Link href="/warehouse/receipts" className="rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-bold hover:bg-white/20">Release receipts</Link>
          </nav>
        </div>
      </header>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">
          {error}
        </div>
      )}

      <h2 className="text-lg font-black text-slate-950">Warehouse overview</h2>
      {loading ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-slate-200/70" />
          ))}
        </div>
      ) : summary && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {/* Total Products */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Total Products</span>
              <PackageIcon className="h-5 w-5 text-slate-600" />
            </div>
            <div className="mt-3 text-3xl font-black text-slate-900">{summary?.totalProducts ?? 0}</div>
            <div className="mt-1 text-xs text-slate-500">Inventory catalog lines</div>
          </div>

          {/* Available Stock Items */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-600">Available Stock</span>
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            </div>
            <div className="mt-3 text-3xl font-black text-emerald-700">{summary?.availableStockItems ?? 0}</div>
            <div className="mt-1 text-xs text-slate-500">Products ready for release</div>
          </div>

          {/* Low Stock Items */}
          <div className={`rounded-2xl border p-5 shadow-sm ${
            (summary?.lowStockCount ?? 0) > 0 ? 'border-amber-300 bg-amber-50/60' : 'border-slate-200 bg-white'
          }`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-700">Low-Stock Items</span>
              {(summary?.lowStockCount ?? 0) > 0 && (
                <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-black text-amber-900">ALERT</span>
              )}
            </div>
            <div className="mt-3 text-3xl font-black text-amber-800">{summary?.lowStockCount ?? 0}</div>
            <div className="mt-1 text-xs text-amber-700">At or below reorder level</div>
          </div>

          <a href="#out-of-stock" className="rounded-2xl border border-red-200 bg-red-50/60 p-5 shadow-sm hover:border-red-400">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-red-700">Out of stock</span>
              <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
            </div>
            <div className="mt-3 text-3xl font-black text-red-800">{summary.outOfStockCount}</div>
            <div className="mt-1 text-xs text-red-700">View products and history →</div>
          </a>

          {/* Pending Sales Requests */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-blue-600">Pending sales</span>
              <InboxIcon className="h-5 w-5 text-blue-500" />
            </div>
            <div className="mt-3 text-3xl font-black text-blue-700">
              {salesRequests.filter((r) => r.status === 'PENDING').length}
            </div>
            <div className="mt-1 text-xs text-slate-500">{summary?.salesRequestsCount ?? 0} total sales requests</div>
          </div>

          {/* Pending Technician Requests */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-purple-600">Pending technician</span>
              <InboxIcon className="h-5 w-5 text-purple-500" />
            </div>
            <div className="mt-3 text-3xl font-black text-purple-700">
              {technicianRequests.filter((r) => r.status === 'PENDING').length}
            </div>
            <div className="mt-1 text-xs text-slate-500">{summary?.technicianRequestsCount ?? 0} total technician requests</div>
          </div>

          {/* Materials Released Today */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Releases Today</span>
              <DocumentIcon className="h-5 w-5 text-slate-600" />
            </div>
            <div className="mt-3 text-3xl font-black text-slate-900">{releasedTodayCount}</div>
            <div className="mt-1 text-xs text-slate-500">Released receipts today</div>
          </div>

          {/* Total Warehouse Releases */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Total Releases</span>
              <BarChartIcon className="h-5 w-5 text-slate-600" />
            </div>
            <div className="mt-3 text-3xl font-black text-slate-900">{summary?.totalReceipts ?? 0}</div>
            <div className="mt-1 text-xs text-slate-500">{summary?.totalReleasedQty ?? 0} units released to date</div>
          </div>
        </div>
      )}

      {!loading && summary && <>
      <StockHealthPanel items={inventoryItems} />

      {summary && (
        <section id="out-of-stock" className="grid scroll-mt-24 gap-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:grid-cols-2">
          <div>
            <h2 className="text-base font-black text-slate-900">Currently out of stock ({summary.outOfStockCount})</h2>
            {!summary.outOfStockCount && <p className="mt-3 text-sm text-emerald-700">All products have stock.</p>}
            <ul className="mt-2 max-h-72 divide-y divide-slate-100 overflow-y-auto">
              {inventoryItems.filter(item => item.quantity <= 0).map(item => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div><strong>{item.name}</strong><p className="text-xs text-slate-500">{item.sku || 'No SKU'}</p></div>
                  <Link href="/warehouse/inventory" className="font-bold text-red-700 hover:underline">Restock →</Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="text-base font-black text-slate-900">Out-of-stock history</h2>
            {!stockouts.length && <p className="mt-3 text-sm text-slate-500">No stock movements to zero recorded.</p>}
            <ul className="mt-2 max-h-72 divide-y divide-slate-100 overflow-y-auto">
              {stockouts.map(m => (
                <li key={m.id} className="py-3 text-sm">
                  <div className="flex justify-between gap-3">
                    <strong>{m.inventoryItem.name} {m.inventoryItem.sku && `(${m.inventoryItem.sku})`}</strong>
                    <span className="shrink-0 font-bold text-red-700">{m.stockBefore} → {m.stockAfter} {m.inventoryItem.unit}</span>
                  </div>
                  <p className="text-xs text-slate-500">{manilaTime.format(new Date(m.createdAt))} PHT · {m.reason || 'Inventory movement'}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
      <h2 className="text-lg font-black text-slate-950">Material requests</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Sales requests */}
        <div className="min-w-0 space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-black text-slate-900">Sales requests</h2>
              <p className="text-xs text-slate-500">Requests originating from Sales officers or confirmed orders.</p>
            </div>
            <Link href="/warehouse/requests?source=SALES" className="text-xs font-bold text-emerald-800 hover:underline">
              View all →
            </Link>
          </div>

          {salesRequests.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-600">
              No sales material requests.
            </div>
          ) : (
            <div className="space-y-3">
              {salesRequests.slice(0, 4).map((req) => (
                <div key={req.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-slate-800">{req.reference}</span>
                      <span className="rounded-md bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                        {req.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      From: {req.requester?.name || 'Sales'} · {req.items?.length || 0} line items
                    </div>
                  </div>
                  <Link
                    href={`/warehouse/requests?reference=${encodeURIComponent(req.reference)}`}
                    className="rounded-lg bg-white border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-yellow-400"
                  >
                    Review
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Technician requests */}
        <div className="min-w-0 space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-black text-slate-900">Technician requests</h2>
              <p className="text-xs text-slate-500">Requests submitted by field technicians for project jobs.</p>
            </div>
            <Link href="/warehouse/requests?source=TECHNICIAN" className="text-xs font-bold text-emerald-800 hover:underline">
              View all →
            </Link>
          </div>

          {technicianRequests.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-600">
              No technician material requests.
            </div>
          ) : (
            <div className="space-y-3">
              {technicianRequests.slice(0, 4).map((req) => (
                <div key={req.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-slate-800">{req.reference}</span>
                      <span className="rounded-md bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-700">
                        {req.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      Technician: {req.requester?.name || 'Tech'} · Project: {req.projectReference || 'Field Project'}
                    </div>
                  </div>
                  <Link
                    href={`/warehouse/requests?reference=${encodeURIComponent(req.reference)}`}
                    className="rounded-lg bg-white border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-yellow-400"
                  >
                    Review
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <h2 className="text-lg font-black text-slate-950">Stock activity</h2>
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Low-Stock Alerts */}
        <div className="min-w-0 space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-black text-slate-900">Low-Stock Alerts</h2>
              <p className="text-xs text-slate-500">Materials requiring replenishment or immediate attention.</p>
            </div>
            <Link href="/warehouse/inventory" className="text-xs font-bold text-emerald-800 hover:underline">
              Receive Stock →
            </Link>
          </div>

          {lowStockItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-emerald-600 font-semibold">
              No products with remaining stock are at or below their reorder level.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {lowStockItems.slice(0, 5).map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div>
                    <div className="text-xs font-bold text-slate-800">{item.name}</div>
                    <div className="text-[10px] text-slate-600">SKU: {item.sku || 'N/A'} · Reorder level: {item.reorderLevel} {item.unit || 'pcs'}</div>
                  </div>
                  <div className="text-right">
                    <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-black text-amber-800">
                      {item.quantity} {item.unit || 'pcs'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Inventory Movements */}
        <div className="min-w-0 space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-black text-slate-900">Recent stock movements</h2>
              <p className="text-xs text-slate-500">Audited stock receipts, releases, adjustments, and returns.</p>
            </div>
            <Link href="/warehouse/inventory" className="text-xs font-bold text-emerald-800 hover:underline">
              View inventory →
            </Link>
          </div>

          {recentMovements.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-600">
              No recent movements logged.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentMovements.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                  <div>
                    <span className={`inline-block rounded-md px-1.5 py-0.5 text-[9px] font-black uppercase mr-2 ${
                      m.type === 'STOCK_RECEIVED' ? 'bg-emerald-100 text-emerald-700' :
                      m.type === 'STOCK_RELEASED' ? 'bg-blue-100 text-blue-700' :
                      m.type === 'RETURN' ? 'bg-purple-100 text-purple-700' : 'bg-slate-100 text-slate-700'
                    }`}>
                      {m.type.replace(/_/g, ' ')}
                    </span>
                    <span className="font-bold text-slate-800">{m.inventoryItem?.name}</span>
                    <div className="text-[10px] text-slate-600 mt-0.5">
                      {m.worker?.name} · {m.reason || 'Movement'}
                    </div>
                  </div>
                  <div className="text-right font-mono font-bold text-slate-600">
                    {m.stockBefore} → <span className="text-slate-900 font-black">{m.stockAfter}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      </>}
    </div>
  )
}
