"use client"

import { useEffect, useId, useState } from "react"

type InventoryOption = { id: string; name: string; sku: string | null; unit: string | null }

export default function BookingMaterialsEditor({
  title, items, onChange, draftName, onDraftNameChange, searchInventory = false, disabled = false, error,
}: {
  title: string
  items: string[]
  onChange: (items: string[]) => void
  draftName: string
  onDraftNameChange: (name: string) => void
  searchInventory?: boolean
  disabled?: boolean
  error?: string
}) {
  const id = useId()
  const [quantity, setQuantity] = useState("1")
  const [unit, setUnit] = useState("")
  const [selected, setSelected] = useState<InventoryOption | null>(null)
  const [matches, setMatches] = useState<InventoryOption[]>([])
  const [searchError, setSearchError] = useState(false)
  const [itemError, setItemError] = useState("")
  const term = draftName.trim()

  useEffect(() => {
    if (!searchInventory || selected || term.length < 2) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/inventory?q=" + encodeURIComponent(term), { cache: "no-store", signal: controller.signal })
        if (!response.ok) throw new Error("Inventory search failed")
        const results: InventoryOption[] = await response.json()
        if (!controller.signal.aborted) setMatches(results)
      } catch {
        if (!controller.signal.aborted) setSearchError(true)
      }
    }, 250)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [searchInventory, selected, term])

  function addMaterial() {
    if (disabled || !term || items.length >= 50) return
    const amount = Number(quantity)
    if (!Number.isFinite(amount) || amount <= 0) {
      setItemError("Enter a quantity greater than zero.")
      return
    }
    const item = [term + (selected?.sku ? " (" + selected.sku + ")" : ""), amount + (unit.trim() ? " " + unit.trim() : "")].join(" — ")
    if (items.includes(item)) {
      setItemError("This material and quantity are already listed.")
      return
    }
    onChange([...items, item])
    onDraftNameChange("")
    setSelected(null)
    setMatches([])
    setSearchError(false)
    setItemError("")
    setQuantity("1")
    setUnit("")
  }

  return (
    <fieldset disabled={disabled} className="space-y-3 rounded-xl border border-slate-200 p-3 sm:p-4">
      <legend className="px-1 text-sm font-bold">{title}</legend>
      <p className="text-xs text-slate-600">{searchInventory ? "Choose an inventory match or add a material by name." : "Add each material with the quantity you already have."}</p>
      {items.length > 0 && <ul className="divide-y divide-slate-200">
        {items.map(item => <li key={item} className="flex items-start justify-between gap-3 py-2 text-sm">
          <span className="min-w-0 break-words">{item}</span>
          <button type="button" aria-label={"Remove " + item} onClick={() => { onChange(items.filter(entry => entry !== item)); setItemError("") }} className="shrink-0 font-semibold text-red-700">Remove</button>
        </li>)}
      </ul>}
      <div>
        <label htmlFor={id + "-name"} className="block text-sm font-semibold">Material name</label>
        <input id={id + "-name"} value={draftName} placeholder={searchInventory ? "Search by name or SKU" : "Example: 20 A single-pole circuit breaker"}
          maxLength={180} disabled={items.length >= 50} autoComplete="off" onChange={event => {
            onDraftNameChange(event.target.value)
            if (selected) setUnit("")
            setSelected(null)
            setMatches([])
            setSearchError(false)
            setItemError("")
          }} onKeyDown={event => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); addMaterial() }
          }} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
        {!selected && matches.length > 0 && <ul aria-label="Inventory matches" className="mt-2 max-h-48 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200 bg-white">
          {matches.map(match => <li key={match.id}>
            <button type="button" onClick={() => {
              setSelected(match)
              onDraftNameChange(match.name)
              setUnit(match.unit ?? "")
              setItemError("")
            }} className="block w-full break-words px-3 py-2 text-left text-sm hover:bg-slate-50">
              <strong>{match.name}</strong>{match.sku && <span className="ml-2 text-xs text-slate-600">{match.sku}</span>}
            </button>
          </li>)}
        </ul>}
        {searchError && <p className="mt-1 text-xs text-slate-600">Inventory search is unavailable. You can still add the typed material.</p>}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-24 flex-1 text-xs font-semibold">Quantity
          <input type="number" step="any" inputMode="decimal" value={quantity} onChange={event => { setQuantity(event.target.value); setItemError("") }} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
        </label>
        <label className="min-w-24 flex-1 text-xs font-semibold">Unit (optional)
          <input value={unit} maxLength={30} onChange={event => setUnit(event.target.value)} placeholder="pcs, m, roll" className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
        </label>
        <button type="button" disabled={!term || items.length >= 50} onClick={addMaterial} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold disabled:opacity-50">Add material</button>
      </div>
      {items.length >= 50 && <p className="text-xs text-slate-600">50 materials added.</p>}
      {(itemError || error) && <p role="alert" className="text-sm text-red-700">{itemError || error}</p>}
    </fieldset>
  )
}
