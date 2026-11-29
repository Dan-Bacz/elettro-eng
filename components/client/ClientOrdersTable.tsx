"use client"

import { useEffect, useRef, useState } from "react"
import { formatDeliveryTime, riderDeliveryLabel } from "@/lib/rider-delivery-status"
import { isSikatPayTestOrder, SIKATPAY_CANCELLED, SIKATPAY_CANCELLED_PAID, SIKATPAY_CANCEL_REQUESTED, SIKATPAY_LIVE_ORDER_STATUSES } from "@/lib/sikatpay-test-status"
import { formatPeso } from "./store/storeUtils"
import StaffRatingForm, { type StaffRating } from "./StaffRatingForm"

export type ClientOrder = {
  sikatPayLive?: boolean
  sikatPayLiveAvailable?: boolean
  id: string
  reference: string
  status: string
  paymentStatus: string
  paymentMethod: string
  paymentReference: string | null
  fulfillmentMethod: "DELIVERY" | "PICKUP"
  deliveryStatus?: string
  expectedArrivalAt?: string | null
  trackingNumber?: string | null
  fulfillmentNote?: string | null
  address?: string | null
  barangay?: string | null
  city?: string | null
  province?: string | null
  postalCode?: string | null
  rateableRider?: { id: string; name: string } | null
  staffRatings?: StaffRating[]
  total: number
  shipping: number
  shippingConfirmed: boolean
  createdAt: string
  updatedAt: string
  items: { id: string; name: string; quantity: number; unit: string | null; unitPrice: number }[]
}

export const orderLabels: Record<string, string> = {
  PENDING: "Awaiting confirmation", APPROVED: "Confirmed", PROCESSING: "Preparing",
  READY_FOR_PICKUP: "Ready for pickup", SHIPPED: "Shipped", DELIVERED: "Delivered",
  COMPLETED: "Received", CANCELLED: "Cancelled",
}

function orderStatus(order: ClientOrder) {
  if (order.status === "CANCELLED") return "Cancelled"
  if (order.deliveryStatus === "CANCELLED") return "Delivery cancelled"
  if (order.deliveryStatus === "IN_TRANSIT") return "In transit"
  return orderLabels[order.status] || order.status.replaceAll("_", " ")
}

function OrderStatus({ order }: { order: ClientOrder }) {
  const status = orderStatus(order)
  const tone = status.toLowerCase().includes("cancelled") ? "bg-red-50 text-red-800"
    : ["Delivered", "Received"].includes(status) ? "bg-emerald-50 text-emerald-800"
    : "bg-cyan-50 text-cyan-900"
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>{status}</span>
}

const date = (value: string) => new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" }).format(new Date(value))
const money = (amount: number) => formatPeso(amount, 2)

export type ClientOrderAction = "submit-payment" | "confirm-received" | "start-live-payment"

export default function ClientOrdersTable({ orders, emptyMessage, busyId, actionError, onUpdate, onRatingSaved }: {
  orders: ClientOrder[]
  emptyMessage: string
  busyId: string | null
  actionError: { orderId: string; message: string } | null
  onUpdate: (orderId: string, action: ClientOrderAction, reference?: string) => Promise<void>
  onRatingSaved: () => Promise<void>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = orders.find(order => order.id === selectedId)

  useEffect(() => {
    const modal = dialog.current
    if (selected && modal && !modal.open) {
      modal.showModal()
      modal.scrollTop = 0
    }
    if (!selected && modal?.open) modal.close()
  }, [selected])

  if (!orders.length) return <p className="px-6 py-10 text-center text-sm text-slate-500">{emptyMessage}</p>

  return (
    <>
      <ul className="divide-y divide-slate-100 lg:hidden" aria-label="Product orders">
        {orders.map(order => (
          <li key={order.id} className="space-y-3 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="break-words text-sm font-bold text-cyan-900">{order.reference}</p>
                <time className="mt-1 block text-xs text-slate-600" dateTime={order.createdAt}>{date(order.createdAt)}</time>
              </div>
              <OrderStatus order={order} />
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <span className="text-slate-700">{order.fulfillmentMethod === "PICKUP" ? "Store pickup" : "Delivery"}</span>
              <span className="font-semibold tabular-nums text-slate-900">{money(order.total + order.shipping)}</span>
            </div>
            <button type="button" aria-haspopup="dialog" aria-label={`View order ${order.reference}`} onClick={() => setSelectedId(order.id)} className="min-h-11 w-full rounded-xl border border-cyan-200 bg-white px-3 text-sm font-bold text-cyan-900 hover:bg-cyan-50">View order</button>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto lg:block" role="region" aria-label="Product orders" tabIndex={0}>
        <table className="w-full min-w-[600px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
            <tr>
              {["Order", "Status", "Fulfillment", "Total"].map(label => <th key={label} scope="col" className="px-4 py-3 font-semibold">{label}</th>)}
              <th scope="col" className="sticky right-0 border-l border-slate-200 bg-slate-50 px-3 py-3 font-semibold sm:static sm:border-l-0">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {orders.map(order => (
              <tr key={order.id} className="align-middle hover:bg-cyan-50/40">
                <th scope="row" className="px-4 py-4 text-left">
                  <span className="block font-bold text-cyan-900">{order.reference}</span>
                  <time className="mt-1 block text-xs font-normal text-slate-600" dateTime={order.createdAt}>{date(order.createdAt)}</time>
                </th>
                <td className="px-4 py-4"><OrderStatus order={order} /></td>
                <td className="px-4 py-4 text-slate-700">{order.fulfillmentMethod === "PICKUP" ? "Store pickup" : "Delivery"}</td>
                <td className="whitespace-nowrap px-4 py-4 font-semibold tabular-nums text-slate-900">{money(order.total + order.shipping)}</td>
                <td className="sticky right-0 border-l border-slate-100 bg-white px-3 py-4 sm:static sm:border-l-0"><button type="button" aria-haspopup="dialog" aria-label={`View order ${order.reference}`} onClick={() => setSelectedId(order.id)} className="whitespace-nowrap rounded-lg border border-cyan-200 bg-white px-3 py-2 text-xs font-bold text-cyan-900 hover:bg-cyan-50">View order</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dialog ref={dialog} aria-labelledby="client-order-title" onClose={() => setSelectedId(null)} className="m-auto max-h-[88dvh] w-[calc(100%_-_1.5rem)] max-w-2xl overflow-y-auto overscroll-contain rounded-2xl bg-white p-0 shadow-2xl backdrop:bg-slate-950/65">
        {selected && (
          <OrderDetails key={selected.id} order={selected} busy={busyId !== null} actionError={actionError?.orderId === selected.id ? actionError.message : ""} onUpdate={onUpdate} onRatingSaved={onRatingSaved} onClose={() => dialog.current?.close()} />
        )}
      </dialog>
    </>
  )
}

function OrderDetails({ order, busy, actionError, onUpdate, onClose, onRatingSaved }: {
  order: ClientOrder
  busy: boolean
  actionError: string
  onUpdate: (orderId: string, action: ClientOrderAction, reference?: string) => Promise<void>
  onClose: () => void
  onRatingSaved: () => Promise<void>
}) {
  const [reference, setReference] = useState(order.paymentReference ?? "")
  const delivery = order.fulfillmentMethod === "DELIVERY"
  const address = [order.address, order.barangay, order.city, order.province, order.postalCode].filter(Boolean).join(", ")
  const showArrival = delivery && order.expectedArrivalAt && order.status !== "CANCELLED" &&
    !["DELIVERED", "CANCELLED", "RETURNED"].includes(order.deliveryStatus ?? "")
  const showPayment = order.paymentMethod === "GCASH" && !isSikatPayTestOrder(order.paymentStatus) &&
    order.paymentStatus !== "PAID" && order.shippingConfirmed &&
    (order.sikatPayLive ? SIKATPAY_LIVE_ORDER_STATUSES.some(status => status === order.status) : order.status === "APPROVED")

  return (
    <>
      <header className="sticky top-0 z-10 flex items-start justify-between gap-3 bg-slate-950 px-5 py-4 text-white">
        <div><p className="text-xs font-semibold text-cyan-200">Order details</p><h2 id="client-order-title" className="mt-1 break-words text-lg font-black">{order.reference}</h2></div>
        <button type="button" onClick={onClose} className="shrink-0 rounded-lg border border-white/30 px-3 py-2 text-xs font-bold hover:bg-white/10">Close</button>
      </header>
      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2"><OrderStatus order={order} /><p className="text-xs text-slate-600">Updated {formatDeliveryTime(order.updatedAt)}</p></div>
        <section className="rounded-xl border border-slate-200 p-3 sm:p-4">
          <h3 className="text-sm font-bold text-slate-900">Items</h3>
          <ul className="mt-2 divide-y divide-slate-100">
            {order.items.map(item => (
              <li key={item.id} className="flex justify-between gap-3 py-2 text-sm">
                <div className="min-w-0"><p className="break-words font-semibold text-slate-800">{item.name}</p><p className="text-xs text-slate-600">{item.quantity} {item.unit || "pcs"} × {money(item.unitPrice)}</p></div>
                <span className="shrink-0 font-semibold text-slate-900">{money(item.quantity * item.unitPrice)}</span>
              </li>
            ))}
          </ul>
          <dl className="space-y-1 border-t border-slate-200 pt-3 text-sm text-slate-700">
            <div className="flex justify-between gap-2"><dt>Products</dt><dd>{money(order.total)}</dd></div>
            {delivery && <div className="flex justify-between gap-2"><dt>Delivery fee</dt><dd>{order.shippingConfirmed ? money(order.shipping) : "Pending confirmation"}</dd></div>}
            <div className="flex justify-between gap-2 font-bold text-slate-950"><dt>Total{delivery && !order.shippingConfirmed ? " so far" : ""}</dt><dd>{money(order.total + order.shipping)}</dd></div>
          </dl>
        </section>
        <section className="space-y-1 rounded-xl bg-slate-50 p-3 text-sm text-slate-700 sm:p-4">
          <h3 className="font-bold text-slate-900">{delivery ? "Delivery" : "Store pickup"}</h3>
          {delivery && address && <p className="break-words">{address}</p>}
          {delivery && order.trackingNumber && <p className="break-words"><strong>Tracking:</strong> {order.trackingNumber}</p>}
          {delivery && order.deliveryStatus && <p><strong>Status:</strong> {order.status === "CANCELLED" ? "Cancelled" : riderDeliveryLabel(order.deliveryStatus)}</p>}
          {showArrival && <p><strong>Expected arrival:</strong> {formatDeliveryTime(order.expectedArrivalAt!)}</p>}
          {order.fulfillmentNote && <p className="whitespace-pre-wrap break-words">{order.fulfillmentNote}</p>}
        </section>
        <section className="space-y-2 rounded-xl border border-slate-200 p-3 text-sm text-slate-700 sm:p-4">
          <h3 className="font-bold text-slate-900">Payment</h3>
          <p>{order.paymentMethod.replaceAll("_", " ")} · {order.paymentStatus.replaceAll("_", " ")}</p>
          {order.paymentReference && <p className="break-words"><strong>Reference:</strong> {order.paymentReference}</p>}
          {showPayment && order.sikatPayLive && (
            <button type="button" disabled={busy || !order.sikatPayLiveAvailable} onClick={() => void onUpdate(order.id, "start-live-payment")} className="rounded-lg bg-cyan-800 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
              {busy ? "Opening checkout…" : order.sikatPayLiveAvailable ? "Pay with SikatPay" : "Checkout unavailable"}
            </button>
          )}
          {((showPayment && order.sikatPayLive) || [SIKATPAY_CANCELLED, SIKATPAY_CANCEL_REQUESTED, SIKATPAY_CANCELLED_PAID].includes(order.paymentStatus)) && (
            <a href={"/client/products?sikatpayCancelled=" + encodeURIComponent(order.id)} className="block text-xs font-bold text-slate-800 underline">{order.status === "CANCELLED" ? "Restore items to cart" : "Cancel and return to cart"}</a>
          )}
          {showPayment && !order.sikatPayLive && <form onSubmit={event => { event.preventDefault(); void onUpdate(order.id, "submit-payment", reference.trim()) }} className="space-y-2">
            <label className="block text-xs font-semibold">GCash transaction reference
              <input value={reference} onChange={event => setReference(event.target.value)} required className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" />
            </label>
            <button type="submit" disabled={busy || !reference.trim()} className="rounded-lg bg-cyan-800 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{busy ? "Saving…" : "Submit reference"}</button>
          </form>}
        </section>
        {["DELIVERED", "READY_FOR_PICKUP"].includes(order.status) && <button type="button" disabled={busy} onClick={() => void onUpdate(order.id, "confirm-received")} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{busy ? "Saving…" : order.status === "DELIVERED" ? "Confirm order received" : "Confirm pickup received"}</button>}
        {order.rateableRider && <StaffRatingForm kind="order" recordId={order.id} staff={order.rateableRider} rating={order.staffRatings?.find(rating => rating.staffId === order.rateableRider?.id)} onSaved={onRatingSaved} />}
        {actionError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{actionError}</p>}
      </div>
    </>
  )
}
