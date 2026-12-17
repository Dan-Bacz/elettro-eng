'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { DocumentIcon, SearchIcon } from '../admin/icons'

import { openSalesReceiptWindow, printSalesReceipt, type PrintableSale } from '../../lib/print-sales-receipt'

type Sale = PrintableSale & { id: string }
const money = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format

export default function SalesReceipts() {
  const [sales, setSales] = useState<Sale[]>([])
  const [preset, setPreset] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [printingAll, setPrintingAll] = useState(false)

  useEffect(() => {
    if (!printingAll) return
    const printTimer = window.setTimeout(() => window.print(), 100)
    const finishPrinting = () => setPrintingAll(false)
    window.addEventListener('afterprint', finishPrinting, { once: true })
    return () => {
      window.clearTimeout(printTimer)
      window.removeEventListener('afterprint', finishPrinting)
    }
  }, [printingAll])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ preset })
      if (from) params.set('from', from)
      if (to) params.set('to', to)
      const response = await fetch(`/api/sales-sales?${params}`)
      if (!response.ok) throw new Error('Could not load sales receipts.')
      setSales((await response.json()).sales || [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load sales receipts.')
    } finally {
      setLoading(false)
    }
  }, [from, preset, to])

  useEffect(() => { void load() }, [load])

  const visibleSales = useMemo(() => sales.filter((sale) => {
    const value = `${sale.reference} ${sale.customerName || ''} ${sale.items.map((item) => item.name).join(' ')}`.toLowerCase()
    return value.includes(query.trim().toLowerCase())
  }), [query, sales])
  const total = visibleSales.reduce((sum, sale) => sum + Number(sale.total), 0)

  function handlePrint(sale: Sale) {
    setNotice(printSalesReceipt(sale, openSalesReceiptWindow()) ? `Receipt ${sale.reference} is ready to print.` : 'Please allow pop-ups to print the receipt.')
  }

  function handlePrintAll() {
    if (visibleSales.length > 0) setPrintingAll(true)
  }

  return <>
  <div className="sales-receipts-page space-y-7">
    <div className="flex justify-end"><button type="button" onClick={handlePrintAll} disabled={loading || visibleSales.length === 0} className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-black text-white shadow-sm transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40">Print all receipts (A4)</button></div>
    <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-6 py-7 text-white shadow-xl sm:px-8"><div className="absolute -right-20 -top-24 h-72 w-72 rounded-full bg-yellow-400/20 blur-3xl" /><div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between"><div><div className="mb-3 inline-flex items-center gap-2 rounded-full border border-yellow-400/30 bg-yellow-400/10 px-3 py-1 text-[10px] font-black uppercase tracking-[0.18em] text-yellow-300"><span className="h-1.5 w-1.5 rounded-full bg-yellow-300" /> Receipt archive</div><h1 className="text-3xl font-black tracking-tight sm:text-4xl">Sales receipts</h1><p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">Professional records of every completed counter sale, ready to search, review, and print.</p></div><Link href="/sales/pos" className="inline-flex items-center justify-center rounded-xl bg-yellow-400 px-5 py-3 text-xs font-black text-slate-900 transition hover:bg-yellow-300">New counter sale <span className="ml-2 text-base">→</span></Link></div></section>
    {error && <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-700">{error}</div>}
    {notice && <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-700">{notice}</div>}
    <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:grid-cols-[1fr_auto_auto_auto] lg:items-center"><div className="relative"><SearchIcon className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search receipt, customer, or product" className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-xs font-bold outline-none transition focus:border-yellow-400 focus:bg-white focus:ring-4 focus:ring-yellow-100" /></div><select value={preset} onChange={(event) => setPreset(event.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-black text-slate-600 outline-none"><option value="all">All dates</option><option value="today">Today</option><option value="week">Last 7 days</option><option value="month">This month</option></select><div className="flex items-center gap-2"><input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPreset('all') }} className="rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-600" /><span className="text-xs text-slate-400">to</span><input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPreset('all') }} className="rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-600" /></div><div className="rounded-xl bg-slate-900 px-4 py-2.5 text-right"><div className="text-[9px] font-black uppercase tracking-wider text-slate-400">Filtered sales</div><div className="text-sm font-black text-yellow-400">{money(total)}</div></div></section>
    <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-4"><div><h2 className="text-sm font-black text-slate-900">Completed transactions</h2><p className="mt-1 text-[11px] text-slate-500">{visibleSales.length} receipt{visibleSales.length === 1 ? '' : 's'} · Newest first</p></div><div className="rounded-full bg-emerald-100 px-3 py-1.5 text-[10px] font-black uppercase tracking-wide text-emerald-700">Paid and recorded</div></div>{loading ? <div className="space-y-3 p-5">{[1, 2, 3].map((item) => <div key={item} className="h-24 animate-pulse rounded-xl bg-slate-100" />)}</div> : visibleSales.length === 0 ? <div className="px-6 py-16 text-center"><DocumentIcon className="mx-auto h-10 w-10 text-slate-300" /><p className="mt-4 text-sm font-black text-slate-700">No sales receipts found</p><p className="mt-1 text-xs text-slate-400">Completed counter sales will appear here.</p></div> : <div className="divide-y divide-slate-100">{visibleSales.map((sale) => <article key={sale.id} className="flex flex-col gap-4 px-5 py-5 transition hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between"><div className="flex min-w-0 items-start gap-4"><div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-yellow-100 text-yellow-700"><DocumentIcon className="h-5 w-5" /></div><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-mono text-xs font-black text-slate-900">{sale.reference}</h3><span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[9px] font-black uppercase text-emerald-700">Paid</span></div><p className="mt-2 truncate text-xs text-slate-600">{sale.items.map((item) => `${item.quantity} × ${item.name}`).join(' · ')}</p><p className="mt-1 text-[10px] font-bold text-slate-400">{sale.customerName || 'Walk-in customer'} · {new Date(sale.createdAt).toLocaleString()}</p><p className="mt-1 text-[10px] font-semibold text-slate-500">Prepared by {sale.createdBy?.name || 'Sales staff'}</p><p className="mt-1 text-[10px] font-semibold text-slate-500">Cash {money(Number(sale.paymentAmount))} · Change {money(Number(sale.changeAmount))}</p></div></div><div className="flex items-center justify-between gap-5 sm:justify-end"><div className="text-right"><div className="text-[9px] font-black uppercase tracking-wider text-slate-400">Total</div><div className="text-lg font-black text-slate-900">{money(Number(sale.total))}</div></div><button type="button" onClick={() => handlePrint(sale)} className="rounded-xl bg-slate-900 px-3.5 py-2.5 text-[10px] font-black text-white shadow-sm transition hover:bg-slate-700">Print receipt</button></div></article>)}</div>}</section>
  </div>
  {printingAll && <SalesReceiptsPrintAllTable sales={visibleSales} />}
  </>
}

function SalesReceiptsPrintAll({ sales }: { sales: Sale[] }) {
  return <div className="sales-receipts-print-all hidden">
    <style jsx global>{`@media print {
      @page { size: A4; margin: 12mm; }
      html:has(.sales-receipts-print-all), body:has(.sales-receipts-print-all) { height: auto; overflow: visible; background: white; }
      body:has(.sales-receipts-print-all) .sales-receipts-page { display: none !important; }
      div:has(> div > main > .sales-receipts-page) { display: block; margin: 0 !important; min-height: 0; background: white; }
      div:has(> div > main > .sales-receipts-page) > aside { display: none !important; }
      div:has(> div > main > .sales-receipts-page) > div { display: block; margin: 0 !important; min-height: 0; }
      div:has(> div > main > .sales-receipts-page) > div > :is(header, footer) { display: none !important; }
      main:has(> .sales-receipts-page) { padding: 0 !important; }
      .sales-receipts-print-all { display: block !important; position: absolute; inset: 0; width: 100%; color: #111; background: white; font: 10pt/1.4 Arial, sans-serif; }
      .sales-receipts-print-page { display: block; min-height: 260mm; break-after: page; page-break-after: always; break-inside: avoid; page-break-inside: avoid; }
      .sales-receipts-print-page:last-child { break-after: auto; page-break-after: auto; }
      .sales-receipts-print-page header, .sales-receipts-print-page tr, .sales-receipts-print-page dl { break-inside: avoid; page-break-inside: avoid; }
      .sales-receipts-print-page .letterhead { display: flex; align-items: center; gap: 12px; border-bottom: 2px solid #222; }
      .sales-receipts-print-page .letterhead img { width: 56px; height: 56px; object-fit: contain; }
      .sales-receipts-print-page .letterhead p { font-weight: bold; }
      .sales-receipts-print-page h1 { margin: 8mm 0 5mm; font-size: 18pt; }
      .sales-receipts-print-page .meta { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2mm 5mm; margin: 0 0 5mm; }
      .sales-receipts-print-page dt { font-size: 8pt; font-weight: bold; }
      .sales-receipts-print-page dd { margin: 0; overflow-wrap: anywhere; }
      .sales-receipts-print-page table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 9pt; }
      .sales-receipts-print-page thead { display: table-header-group; }
      .sales-receipts-print-page th, .sales-receipts-print-page td { border-bottom: 1px solid #bbb; padding: 2mm 1.5mm; text-align: left; overflow-wrap: anywhere; }
      .sales-receipts-print-page thead th { border-block: 1px solid #555; }
      .sales-receipts-print-page th:first-child { width: 40%; }
      .sales-receipts-print-page .amount { text-align: right; }
      .sales-receipts-print-page .totals { margin: 5mm 0 0 auto; max-width: 70mm; }
      .sales-receipts-print-page .totals div { display: flex; justify-content: space-between; gap: 4mm; padding: 1mm 0; }
      .sales-receipts-print-page .totals .total { border-bottom: 1px solid #555; font-weight: bold; }
      .sales-receipts-print-page .prepared-by { display: flex; justify-content: flex-end; gap: 2mm; margin-top: 12mm; border-top: 1px solid #555; padding-top: 2mm; text-align: right; font-size: 8pt; }
    }`}</style>
    {sales.map((sale) => <section key={sale.id} className="sales-receipts-print-page"><header><div className="letterhead"><img src="/logo-elettro.jpg" alt="" /><p>ELETTRO Engineering Enterprises</p></div><h1>Sales Receipt</h1><dl className="meta"><div><dt>Receipt reference</dt><dd>{sale.reference}</dd></div><div><dt>Issued on</dt><dd>{new Date(sale.createdAt).toLocaleString()}</dd></div><div><dt>Customer</dt><dd>{sale.customerName || 'Walk-in customer'}</dd></div><div><dt>Recorded by</dt><dd>{sale.createdBy?.name || 'Sales staff'}</dd></div>{sale.customerContact && <div><dt>Customer contact</dt><dd>{sale.customerContact}</dd></div>}</dl></header><table><thead><tr><th>Material</th><th>Quantity</th><th className="amount">Unit price</th><th className="amount">Amount</th></tr></thead><tbody>{sale.items.map((item, index) => <tr key={`${sale.id}-${index}`}><th>{item.name}</th><td>{item.quantity} {item.unit || 'pcs'}</td><td className="amount">{money(Number(item.unitPrice))}</td><td className="amount">{money(Number(item.unitPrice) * item.quantity)}</td></tr>)}</tbody></table><dl className="totals"><div className="total"><dt>Total paid</dt><dd>{money(Number(sale.total))}</dd></div><div><dt>Cash received</dt><dd>{money(Number(sale.paymentAmount))}</dd></div><div><dt>Change</dt><dd>{money(Number(sale.changeAmount))}</dd></div></dl><footer className="prepared-by"><strong>Prepared by</strong> {sale.createdBy?.name || 'Sales staff'} — {(sale.createdBy?.role || 'SALES').replaceAll('_', ' ')}</footer></section>)}
  </div>
}

function SalesReceiptsPrintAllTable({ sales }: { sales: Sale[] }) {
  const grandTotal = sales.reduce((sum, sale) => sum + Number(sale.total || 0), 0)

  return <div className="sales-receipts-print-all hidden">
    <style jsx global>{`@media print {
      @page { size: A4; margin: 12mm; }
      html:has(.sales-receipts-print-all), body:has(.sales-receipts-print-all) { height: auto; overflow: visible; background: white; }
      body:has(.sales-receipts-print-all) .sales-receipts-page { display: none !important; }
      div:has(> div > main > .sales-receipts-page) { display: block; margin: 0 !important; min-height: 0; background: white; }
      div:has(> div > main > .sales-receipts-page) > aside { display: none !important; }
      div:has(> div > main > .sales-receipts-page) > div { display: block; margin: 0 !important; min-height: 0; }
      div:has(> div > main > .sales-receipts-page) > div > :is(header, footer) { display: none !important; }
      main:has(> .sales-receipts-page) { padding: 0 !important; }
      .sales-receipts-print-all { display: block !important; }
      .sales-receipts-print-table { display: block !important; position: absolute; inset: 0; width: 100%; color: #111; background: white; font: 9pt/1.35 Arial, sans-serif; }
      .sales-receipts-print-table .letterhead { display: flex; align-items: center; gap: 12px; border-bottom: 2px solid #222; }
      .sales-receipts-print-table .letterhead img { width: 48px; height: 48px; object-fit: contain; }
      .sales-receipts-print-table .letterhead p { font-weight: bold; }
      .sales-receipts-print-table h1 { margin: 7mm 0 2mm; font-size: 18pt; }
      .sales-receipts-print-table .subtitle { margin: 0 0 5mm; color: #444; }
      .sales-receipts-print-table table { width: 100%; border-collapse: collapse; table-layout: fixed; }
      .sales-receipts-print-table thead { display: table-header-group; }
      .sales-receipts-print-table tr { break-inside: avoid; page-break-inside: avoid; }
      .sales-receipts-print-table th, .sales-receipts-print-table td { border-bottom: 1px solid #aaa; padding: 2.5mm 1.5mm; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
      .sales-receipts-print-table thead th { border-block: 1px solid #333; font-size: 8pt; text-transform: uppercase; }
      .sales-receipts-print-table th:first-child { width: 23%; }
      .sales-receipts-print-table th:nth-child(2) { width: 16%; }
      .sales-receipts-print-table th:nth-child(3) { width: 18%; }
      .sales-receipts-print-table th:nth-child(4) { width: 29%; }
      .sales-receipts-print-table th:last-child { width: 14%; }
      .sales-receipts-print-table .amount { text-align: right; white-space: nowrap; }
      .sales-receipts-print-table .summary { display: flex; justify-content: flex-end; gap: 18mm; margin-top: 6mm; padding-top: 3mm; border-top: 2px solid #222; font-size: 11pt; font-weight: bold; }
      .sales-receipts-print-table .prepared-by { display: flex; justify-content: flex-end; gap: 2mm; margin-top: 14mm; border-top: 1px solid #555; padding-top: 2mm; font-size: 8pt; }
    }`}</style>
    <div className="sales-receipts-print-table"><div className="letterhead"><img src="/logo-elettro.jpg" alt="" /><p>ELETTRO Engineering Enterprises</p></div><h1>Sales Receipts Register</h1><p className="subtitle">{sales.length} receipt{sales.length === 1 ? '' : 's'} · Paid and recorded</p><table><thead><tr><th>Receipt reference</th><th>Date</th><th>Customer</th><th>Products</th><th className="amount">Amount</th></tr></thead><tbody>{sales.map((sale) => <tr key={sale.id}><th scope="row">{sale.reference}</th><td>{new Date(sale.createdAt).toLocaleDateString()}</td><td>{sale.customerName || 'Walk-in customer'}</td><td>{sale.items.map((item) => `${item.quantity} × ${item.name}`).join(' · ')}</td><td className="amount">{money(Number(sale.total || 0))}</td></tr>)}</tbody></table><div className="summary"><span>Grand total</span><span>{money(grandTotal)}</span></div><footer className="prepared-by"><strong>Prepared by</strong> Sales Department — SALES</footer></div>
  </div>
}

