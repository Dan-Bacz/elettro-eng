"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useCart } from "./CartContext"
import ProductImage from "./ProductImage"
import { CartIcon, CloseIcon, MinusIcon, PlusIcon, TrashIcon } from "./storeIcons"
import { formatPeso } from "./storeUtils"

export default function CartDrawer() {
  const router = useRouter()
  const { items, count, subtotal, drawerOpen, closeCart, removeItem, setQuantity, refreshStock, openCheckout, checkoutReturnMessage } = useCart()
  const [checkingSession, setCheckingSession] = useState(false)

  useEffect(() => {
    document.body.style.overflow = drawerOpen ? "hidden" : ""
    return () => {
      document.body.style.overflow = ""
    }
  }, [drawerOpen])

  const [checkingStock, setCheckingStock] = useState(false)
  const [stockError, setStockError] = useState("")
  const exceedsStock = items.some((item) => item.quantity > (item.availableQuantity ?? 0))

  useEffect(() => {
    if (!drawerOpen) return
    const controller = new AbortController()
    setCheckingStock(true)
    setStockError("")
    refreshStock(controller.signal)
      .catch(() => {
        if (!controller.signal.aborted) setStockError("Could not check Sales Stock. Reopen your cart to try again.")
      })
      .finally(() => {
        if (!controller.signal.aborted) setCheckingStock(false)
      })
    return () => controller.abort()
  }, [drawerOpen, refreshStock])

  async function proceedToCheckout() {
    if (checkingSession || checkingStock || stockError || exceedsStock) return
    setCheckingSession(true)
    try {
      const response = await fetch("/api/auth/me", { cache: "no-store" })
      const data = response.ok ? await response.json() : null
      const user = data?.user
      const canCheckout = user?.role === "CLIENT" && user.status === "ACTIVE" && user.emailVerifiedAt
      if (canCheckout) openCheckout()
      else router.push("/client/login?reason=checkout")
    } catch {
      router.push("/client/login?reason=checkout")
    } finally {
      setCheckingSession(false)
    }
  }

  return (
    <div
      className={`fixed inset-0 z-[70] ${drawerOpen ? "" : "pointer-events-none"}`}
      aria-hidden={!drawerOpen}
    >
      {/* Backdrop */}
      <div
        onClick={closeCart}
        className={`absolute inset-0 bg-black/50 transition-opacity duration-300 ${drawerOpen ? "opacity-100" : "opacity-0"}`}
      />

      {/* Panel */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Shopping cart"
        className={`absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-white shadow-2xl transition-transform duration-300 ease-out ${
          drawerOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {checkoutReturnMessage && <p role="status" className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">{checkoutReturnMessage}</p>}
        <header className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <h2 className="flex items-center gap-2 text-base font-black text-gray-900">
            <span className="flex items-center justify-center rounded-lg bg-yellow-400 p-1.5 text-black">
              <CartIcon className="w-4 h-4" />
            </span>
            Your Cart ({count})
          </h2>
          <button
            type="button"
            onClick={closeCart}
            aria-label="Close cart"
            className="flex h-9 w-9 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </header>

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gray-100 text-gray-300">
              <CartIcon className="w-8 h-8" />
            </div>
            <p className="text-sm font-bold text-gray-700">Your cart is empty</p>
            <p className="text-xs text-gray-500">Browse our products and add items to get started.</p>
            <button
              type="button"
              onClick={closeCart}
              className="mt-2 rounded-lg bg-yellow-400 px-5 py-2.5 text-sm font-bold text-black transition-colors hover:bg-yellow-300"
            >
              Continue Shopping
            </button>
          </div>
        ) : (
          <>
            <ul className="flex-1 overflow-y-auto px-4 py-3">
              {items.map((item) => (
                <li key={item.id} className="mb-3 flex gap-3 rounded-xl border border-gray-100 p-3">
                  <div className="h-[68px] w-[68px] shrink-0 overflow-hidden rounded-lg bg-white">
                    <ProductImage src={item.image} alt={item.name} className="h-full w-full" iconSize={32} />
                  </div>

                  <div className="relative flex min-w-0 flex-1 flex-col">
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      aria-label={`Remove ${item.name}`}
                      className="absolute right-0 top-0 flex h-7 w-7 items-center justify-center rounded-full text-gray-300 transition-colors hover:bg-red-50 hover:text-red-600"
                    >
                      <TrashIcon className="w-4 h-4" />
                    </button>

                    <p className="pr-7 text-sm font-bold leading-snug text-gray-900 line-clamp-1">{item.name}</p>
                    {item.model && <p className="text-xs text-gray-500">{item.model}</p>}
                    <p className="mt-0.5 text-xs font-semibold text-gray-600">{formatPeso(item.unitPrice, 2)} / {item.unit || "pc"}</p>

                    <div className="mt-auto flex items-center justify-between">
                      <div className="flex items-center rounded-lg border border-gray-200">
                        <button
                          type="button"
                          onClick={() => setQuantity(item.id, item.quantity - 1)}
                          aria-label="Decrease quantity"
                          className="flex h-8 w-8 items-center justify-center text-gray-600 transition-colors hover:bg-gray-50 disabled:text-gray-300"
                          disabled={item.quantity <= 1}
                        >
                          <MinusIcon className="w-3.5 h-3.5" />
                        </button>
                        <span className="min-w-[2rem] text-center text-sm font-bold text-gray-900">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => setQuantity(item.id, item.quantity + 1)}
                          aria-label="Increase quantity"
                          disabled={checkingStock || item.quantity >= (item.availableQuantity ?? 0)}
                          className="flex h-8 w-8 items-center justify-center text-gray-600 transition-colors hover:bg-gray-50 disabled:text-gray-300"
                        >
                          <PlusIcon className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <span className="text-sm font-black text-gray-900">
                        {formatPeso(Number(item.unitPrice) * item.quantity, 2)}
                      </span>
                    </div>
                    {!checkingStock && !stockError && item.quantity > (item.availableQuantity ?? 0) && (
                      <p className="mt-1 text-xs font-semibold text-red-700">
                        {item.availableQuantity ? `Only ${item.availableQuantity} available. Reduce the quantity to continue.` : "Unavailable in Sales Stock. Remove this item to continue."}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>

            <footer className="border-t border-gray-100 px-5 py-4">
              <dl className="space-y-2 text-sm">
                <div className="flex items-center justify-between text-gray-600">
                  <dt>Subtotal</dt>
                  <dd className="font-bold text-gray-900">{formatPeso(subtotal, 2)}</dd>
                </div>
                <div className="flex items-center justify-between text-gray-600">
                  <dt>Shipping</dt>
                  <dd className="text-xs font-semibold text-gray-400">To be calculated</dd>
                </div>
                <div className="flex items-center justify-between border-t border-gray-100 pt-3 text-base">
                  <dt className="font-black text-gray-900">Total</dt>
                  <dd className="font-black text-gray-900">{formatPeso(subtotal, 2)}</dd>
                </div>
              </dl>

              {stockError && <p role="alert" className="mt-3 text-xs font-semibold text-red-700">{stockError}</p>}
              <button
                type="button"
                onClick={() => void proceedToCheckout()}
                disabled={checkingSession || checkingStock || Boolean(stockError) || exceedsStock}
                className="mt-4 w-full rounded-xl bg-yellow-400 px-4 py-3.5 text-sm font-black text-black shadow-lg shadow-yellow-400/25 transition-all hover:bg-yellow-300 active:scale-[0.99] disabled:cursor-wait disabled:opacity-70"
              >
                {checkingSession ? "Checking client account..." : checkingStock ? "Checking Sales Stock..." : "Proceed to Checkout"}
              </button>
              <p className="mt-2 text-center text-[10px] text-gray-400">
                Shipping fee and payment confirmation handled by our team after you place the order.
              </p>
            </footer>
          </>
        )}
      </aside>
    </div>
  )
}
