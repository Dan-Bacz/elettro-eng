"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import type { CartItem } from "./storeUtils"
import { sikatPayCancellationMessage } from "@/lib/sikatpay-test-status"

const CART_STORAGE_KEY = "elettro_cart_v1"

type CartContextValue = {
  items: CartItem[]
  count: number
  subtotal: number
  addItem: (item: Omit<CartItem, "quantity">, quantity?: number) => void
  removeItem: (id: string) => void
  setQuantity: (id: string, quantity: number) => void
  refreshStock: (signal: AbortSignal) => Promise<void>
  clear: () => void
  drawerOpen: boolean
  openCart: () => void
  closeCart: () => void
  checkoutOpen: boolean
  openCheckout: () => void
  closeCheckout: () => void
  checkoutReturnMessage: string
}

const CartContext = createContext<CartContextValue | null>(null)

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([])
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [hydrated, setHydrated] = useState(false)
  const [checkoutReturnMessage, setCheckoutReturnMessage] = useState("")

  // Load once from localStorage (guest persistence).
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(CART_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) {
          const cleaned = parsed.filter(
            (it) => it && typeof it.id === "string" && Number(it.unitPrice) > 0 && Math.floor(Number(it.quantity)) >= 1
          )
          setItems(cleaned)
        }
      }
    } catch {
      // ignore corrupted storage
    } finally {
      setHydrated(true)
    }
  }, [])

  useEffect(() => {
    if (!hydrated) return
    try {
      if (items.length === 0) window.localStorage.removeItem(CART_STORAGE_KEY)
      else window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items))
    } catch {
      // storage may be unavailable (private mode); cart keeps working in-memory
    }
  }, [items, hydrated])

  useEffect(() => {
    if (!hydrated) return
    const url = new URL(window.location.href)
    if (url.pathname !== "/client/products") return
    const orderId = url.searchParams.get("sikatpayCancelled")
    if (!orderId) return
    const controller = new AbortController()
    async function restoreCart() {
      try {
        const response = await fetch("/api/client/orders", {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId, action: "cancel-live-payment" }),
          signal: controller.signal,
        })
        const result = await response.json()
        if (controller.signal.aborted) return
        if (!response.ok) throw new Error(result.error || "Could not cancel checkout.")
        setCheckoutReturnMessage(sikatPayCancellationMessage(result.cancellation))
        if (result.cancellation !== "paid") {
          const restored: CartItem[] = result.cartItems ?? []
          setItems(current => {
            const merged = new Map(current.map(item => [item.id, item]))
            for (const item of restored) {
              const existing = merged.get(item.id)
              merged.set(item.id, existing ? { ...existing, quantity: Math.max(existing.quantity, item.quantity) } : item)
            }
            return [...merged.values()]
          })
        }
        url.searchParams.delete("sikatpayCancelled")
        window.history.replaceState(window.history.state, "", url.href)
      } catch (error) {
        if (controller.signal.aborted) return
        setCheckoutReturnMessage(error instanceof Error ? error.message : "Could not restore your cart.")
      }
      setDrawerOpen(true)
    }
    void restoreCart()
    return () => controller.abort()
  }, [hydrated])

  const addItem = useCallback((item: Omit<CartItem, "quantity">, quantity = 1) => {
    const qty = Math.max(1, Math.floor(Number(quantity) || 1))
    setItems((prev) => {
      const existing = prev.find((it) => it.id === item.id)
      const nextQuantity = (existing?.quantity || 0) + qty
      if (nextQuantity > (item.availableQuantity ?? 0)) return prev
      if (existing) {
        return prev.map((it) => (it.id === item.id ? { ...item, quantity: nextQuantity } : it))
      }
      return [...prev, { ...item, quantity: nextQuantity }]
    })
  }, [])

  const removeItem = useCallback((id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id))
  }, [])

  const setQuantity = useCallback((id: string, quantity: number) => {
    const qty = Math.max(1, Math.floor(Number(quantity) || 1))
    setItems((prev) => prev.map((it) => (it.id === id && (qty < it.quantity || qty <= (it.availableQuantity ?? 0)) ? { ...it, quantity: qty } : it)))
  }, [])

  const refreshStock = useCallback(async (signal: AbortSignal) => {
    const response = await fetch("/api/public/products?availability=1", { signal })
    if (!response.ok) throw new Error("Could not check Sales Stock.")
    const { products }: { products: { id: string; quantity: number }[] } = await response.json()
    if (signal.aborted) return
    const stock = new Map(products.map((product) => [product.id, product.quantity]))
    setItems((prev) => prev.map((item) => ({
      ...item,
      availableQuantity: Math.min(999, stock.get(item.id) ?? 0),
    })))
  }, [])

  const clear = useCallback(() => setItems([]), [])

  const openCart = useCallback(() => setDrawerOpen(true), [])
  const closeCart = useCallback(() => setDrawerOpen(false), [])
  const openCheckout = useCallback(() => {
    setDrawerOpen(false)
    setCheckoutOpen(true)
  }, [])
  const closeCheckout = useCallback(() => setCheckoutOpen(false), [])

  const count = useMemo(() => items.reduce((sum, it) => sum + it.quantity, 0), [items])
  const subtotal = useMemo(() => items.reduce((sum, it) => sum + Number(it.unitPrice) * it.quantity, 0), [items])

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      count,
      subtotal,
      addItem,
      removeItem,
      setQuantity,
      refreshStock,
      clear,
      drawerOpen,
      openCart,
      closeCart,
      checkoutOpen,
      openCheckout,
      closeCheckout,
      checkoutReturnMessage,
    }),
    [items, count, subtotal, addItem, removeItem, setQuantity, refreshStock, clear, drawerOpen, openCart, closeCart, checkoutOpen, openCheckout, closeCheckout, checkoutReturnMessage]
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error("useCart must be used within a CartProvider")
  return ctx
}
