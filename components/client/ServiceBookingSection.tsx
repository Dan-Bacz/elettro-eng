"use client"
import { useEffect, useMemo, useRef, useState } from "react"
import type { Service } from "./siteData"
import { useRouter } from "next/navigation"
import ClientSessionGate from "./ClientSessionGate"
import BookingMaterialsEditor from "@/components/BookingMaterialsEditor"
import { loadMindanaoLocations, type MindanaoLocation } from "@/lib/mindanaoLocations"
import { manilaVisitInput, parseManilaVisitTime } from "@/lib/site-visit"
import { SITE_VISIT_FEE_PHP } from "@/lib/site-visit-fee"

type FormState = {
  clientName: string
  email: string
  phone: string
  province: string
  cityMunicipality: string
  barangay: string
  address: string
  buildingType: string
  preferredDate: string
  preferredTime: string
  preferredProjectStartDate: string
  description: string
}

const INITIAL_FORM: FormState = {
  clientName: "",
  email: "",
  phone: "",
  province: "",
  cityMunicipality: "",
  barangay: "",
  address: "",
  buildingType: "Residential",
  preferredDate: "",
  preferredTime: "",
  preferredProjectStartDate: "",
  description: "",
}

function ServiceBookingForm({ service, siteVisitPaymentAvailable }: { service: Service; siteVisitPaymentAvailable: boolean }) {
  const router = useRouter()
  const [bookingMode, setBookingMode] = useState<"site-visit" | "direct">("site-visit")
  const [workItems, setWorkItems] = useState<string[]>([])
  const [workItemText, setWorkItemText] = useState("")
  const [clientMaterials, setClientMaterials] = useState<string[]>([])
  const [hasMaterials, setHasMaterials] = useState<boolean | null>(null)
  const [materialName, setMaterialName] = useState("")
  const direct = bookingMode === "direct"
  const [selectedOfferings, setSelectedOfferings] = useState<string[]>([])
  const [otherSelected, setOtherSelected] = useState(false)
  const [otherSpecified, setOtherSpecified] = useState("")
  const [form, setForm] = useState<FormState>(INITIAL_FORM)
  const [attachment, setAttachment] = useState<string>("")
  const [attachmentName, setAttachmentName] = useState("")
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [sending, setSending] = useState(false)
  const [error, setError] = useState("")
  const [locations, setLocations] = useState<MindanaoLocation[]>([])
  const [locationLoading, setLocationLoading] = useState(true)
  const [locationError, setLocationError] = useState("")
  const [blackoutDates, setBlackoutDates] = useState<Set<string>>(new Set())
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const selectedProvince = useMemo(
    () => locations.find((location) => location.province === form.province),
    [locations, form.province]
  )
  const municipalityOptions = selectedProvince?.municipalities || []
  const selectedMunicipality = selectedProvince?.municipalities.find(
    (municipality) => municipality.name === form.cityMunicipality
  )
  const barangayOptions = selectedMunicipality?.barangays || []

  useEffect(() => {
    const controller = new AbortController()
    setLocationLoading(true)
    loadMindanaoLocations(controller.signal)
      .then((data) => {
        setLocations(data)
        setLocationError("")
      })
      .catch((reason) => {
        if (reason?.name !== "AbortError") setLocationError(reason?.message || "Location directory unavailable")
      })
      .finally(() => setLocationLoading(false))
    return () => controller.abort()
  }, [])

  useEffect(() => {
    fetch("/api/public/booking-availability", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : { dates: [] })
      .then((data) => setBlackoutDates(new Set((data.dates || []).map((item: { date: string }) => item.date))))
      .catch(() => setBlackoutDates(new Set()))
  }, [])

  useEffect(() => {
    let active = true
    fetch("/api/auth/me", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!active || !data?.user) return
        setForm((current) => ({
          ...current,
          clientName: data.user.name || current.clientName,
          email: data.user.email || current.email,
          phone: data.user.phone || current.phone,
        }))
      })
      .catch((reason) => console.error("Could not load client contact details:", reason))
    return () => { active = false }
  }, [])

  function toggleOffering(offering: string) {
    setSelectedOfferings((prev) =>
      prev.includes(offering) ? prev.filter((t) => t !== offering) : [...prev, offering]
    )
  }

  function selectedOfferingList(): string[] {
    const list = [...selectedOfferings]
    if (otherSelected && otherSpecified.trim()) list.push(`Other: ${otherSpecified.trim()}`)
    return list
  }

  function addWorkItem() {
    const item = workItemText.trim()
    if (!item || workItems.length >= 50) return
    if (workItems.includes(item)) {
      setErrors(current => ({ ...current, workItems: "This work item is already listed." }))
      return
    }
    setWorkItems([...workItems, item])
    setWorkItemText("")
    setErrors(current => ({ ...current, workItems: "" }))
  }

  function updateField(field: keyof FormState, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => ({ ...prev, [field]: "" }))
  }

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith("image/")) {
      setError("Please attach an image file.")
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setAttachment(String(reader.result || ""))
      setAttachmentName(file.name)
    }
    reader.readAsDataURL(file)
  }

  function validate() {
    const next: Record<string, string> = {}
    if (!form.clientName.trim()) next.clientName = "Please enter your full name."
    if (!form.email.trim()) next.email = "Please enter your email address."
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) next.email = "Please enter a valid email address."
    if (!form.phone.trim()) next.phone = "Please enter your mobile number."
    if (!form.province) next.province = "Please select a Mindanao province."
    if (!form.cityMunicipality) next.cityMunicipality = "Please select a city or municipality."
    if (!form.barangay) next.barangay = "Please select a barangay."
    if (!form.address.trim()) next.address = "Please enter your full building / project address."
    if (!form.buildingType) next.buildingType = "Please select a building type."
    if (selectedOfferings.length === 0 && !otherSelected) next.offerings = "Please select at least one offering."
    if (otherSelected && !otherSpecified.trim()) next.other = "Please specify your requirement."
    if (direct) {
      if (!form.description.trim()) next.description = "Describe what needs to be done and where the work is needed."
      if (workItemText.trim()) next.workItems = "Add the work item you typed before submitting."
      else if (!workItems.length) next.workItems = "Add at least one work item."
      if (hasMaterials === null) next.hasMaterials = "Choose whether you already have materials."
      if (hasMaterials) {
        if (materialName.trim()) next.clientMaterials = "Add the material you typed before submitting."
        else if (!clientMaterials.length) next.clientMaterials = "Add at least one material you already have."
        else if (clientMaterials.join("\n").length > 3000) next.clientMaterials = "Shorten the materials list to 3,000 characters or fewer."
      }
    }
    if (!form.preferredDate) next.preferredDate = "Please choose a preferred date."
    if (form.preferredDate) {
      const chosen = new Date(`${form.preferredDate}T00:00:00.000Z`)
      if (chosen.getUTCDay() === 0) next.preferredDate = "Bookings are unavailable every Sunday."
      if (blackoutDates.has(form.preferredDate)) next.preferredDate = "This date is fully booked. Please choose another date."
    }
    if (!direct && form.preferredProjectStartDate && (!parseManilaVisitTime(form.preferredProjectStartDate, "06:00") ||
        form.preferredProjectStartDate < form.preferredDate)) {
      next.preferredProjectStartDate = "Choose a project start date on or after your requested site visit."
    }
    if (!form.preferredTime) next.preferredTime = "Please choose a preferred time."
    else {
      const [hour, minute] = form.preferredTime.split(":").map(Number)
      if (hour < 6 || hour > 18 || (hour === 18 && minute > 0)) next.preferredTime = "Choose a time between 6:00 AM and 6:00 PM."
      else if (form.preferredDate && !next.preferredDate) {
        const visitTime = parseManilaVisitTime(form.preferredDate, form.preferredTime)
        if (!visitTime || visitTime.getTime() <= Date.now()) next.preferredTime = "Choose a future date and time."
      }
    }
    return next
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const next = validate()
    setErrors(next)
    if (Object.keys(next).length > 0) return

    setSending(true)
    setError("")
    try {
      const res = await fetch("/api/public/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientName: form.clientName,
          email: form.email,
          phone: form.phone,
          service: service.title,
          bookingMode,
          ...(direct ? {
            hasMaterials,
            clientMaterials: hasMaterials ? clientMaterials.join("\n") : undefined,
            workItems,
          } : {}),
          province: form.province,
          cityMunicipality: form.cityMunicipality,
          barangay: form.barangay,
          fullAddress: form.address,
          projectLocation: [form.province, form.cityMunicipality, form.barangay, form.address].filter(Boolean).join(", "),
          preferredDate: form.preferredDate,
          preferredTime: form.preferredTime,
          ...(!direct && form.preferredProjectStartDate ? { preferredProjectStartDate: form.preferredProjectStartDate } : {}),
          description: form.description || undefined,
          buildingType: form.buildingType,
          offerings: selectedOfferingList(),
          attachment: attachment || undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data?.error || "Failed to submit booking")
      if (direct) {
        router.replace("/client/bookings?submitted=" + encodeURIComponent(data.id))
      } else {
        window.location.assign(data.checkoutUrl)
      }
    } catch (err: any) {
      setError(err?.message || "Failed to submit booking. Please try again.")
      setSending(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="client-mobile-fields space-y-5 sm:space-y-7 [&_input]:min-w-0 [&_select]:min-w-0">
      <fieldset className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-8">
        <legend className="sr-only">Booking type</legend>
        <p className="text-xl font-black tracking-tight sm:text-2xl">How would you like to book?</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {([
            ["site-visit", "Request a site visit", "A technician assesses the work before the project is approved."],
            ["direct", "Book the service directly", "Request a work date with or without your own materials."],
          ] as const).map(([mode, title, detail]) => (
            <label key={mode} className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-4 has-[:checked]:border-yellow-500 has-[:checked]:bg-yellow-50">
              <input type="radio" name="bookingMode" value={mode} checked={bookingMode === mode} onChange={() => setBookingMode(mode)} className="mt-1 size-4 shrink-0 accent-yellow-500" />
              <span><strong className="block text-sm">{title}</strong><span className="mt-1 block text-sm text-slate-600">{detail}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <section id="booking-work" aria-labelledby="booking-work-title" className="scroll-mt-24 space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:space-y-6 sm:p-8">
        <fieldset>
          <legend id="booking-work-title" className="text-xl font-black tracking-tight sm:text-2xl">Select the work you need</legend>
          <p className="mt-1 text-xs text-gray-500">
            Choose one or multiple {service.title.toLowerCase()} offerings below.
          </p>
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {service.offerings.map((offering) => {
              const active = selectedOfferings.includes(offering.name)
              return (
                <button
                  key={offering.name}
                  type="button"
                  onClick={() => toggleOffering(offering.name)}
                  aria-pressed={active}
                  className={`inline-flex min-h-12 items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-semibold transition-colors ${
                    active
                      ? "border-yellow-500 bg-yellow-100 text-slate-950"
                      : "border-slate-200 bg-[#f5f5ef] text-slate-800 hover:border-yellow-500"
                  }`}
                >
                  <span
                    className={`flex size-5 shrink-0 items-center justify-center rounded border ${
                      active ? "border-black bg-black text-yellow-400" : "border-gray-400 text-transparent"
                    } text-[10px] font-black`}
                  >
                    ✓
                  </span>
                  <span className="text-left">{offering.name}</span>
                </button>
              )
            })}
            <button
              type="button"
              onClick={() => setOtherSelected((v) => !v)}
              aria-pressed={otherSelected}
              className={`inline-flex min-h-12 items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-semibold transition-colors ${
                otherSelected
                  ? "border-yellow-500 bg-yellow-100 text-slate-950"
                  : "border-slate-200 bg-[#f5f5ef] text-slate-800 hover:border-yellow-500"
              }`}
            >
              <span
                className={`flex size-5 shrink-0 items-center justify-center rounded border ${
                  otherSelected ? "border-black bg-black text-yellow-400" : "border-gray-400 text-transparent"
                } text-[10px] font-black`}
              >
                ✓
              </span>
              Other
            </button>
          </div>
          {otherSelected && (
            <div className="mt-4 max-w-lg">
              <label className="block text-sm font-semibold text-gray-700 mb-1.5" htmlFor="ib-other">
                Please specify your requirement
              </label>
              <input
                id="ib-other"
                value={otherSpecified}
                onChange={(e) => {
                  setOtherSpecified(e.target.value)
                  setErrors((prev) => ({ ...prev, other: "" }))
                }}
                placeholder="Describe the offering you need..."
                className="w-full px-4 py-3 rounded-lg border border-gray-300 bg-slate-50 text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 transition-colors"
              />
              {errors.other && <p className="mt-1 text-xs text-red-600">{errors.other}</p>}
            </div>
          )}
          {errors.offerings && <p className="mt-1.5 text-xs text-red-600">{errors.offerings}</p>}
        </fieldset>
      </section>

      <section id="booking-project" aria-labelledby="booking-project-title" className="scroll-mt-24 space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:space-y-6 sm:p-8">
        <div>
          <h2 id="booking-project-title" className="text-xl font-black tracking-tight sm:text-2xl">Contact and project details</h2>
          <p className="mt-1 text-sm text-slate-600">Your contact information comes from your account. Fields marked with * are required.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1.5" htmlFor="ib-name">
              Full Name <span className="text-red-500">*</span>
            </label>
            <input
              id="ib-name"
              value={form.clientName}
              readOnly
              placeholder="John Doe"
              className="w-full px-4 py-3 rounded-lg border border-gray-300 bg-slate-50 text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 transition-colors"
            />
            {errors.clientName && <p className="mt-1 text-xs text-red-600">{errors.clientName}</p>}
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1.5" htmlFor="ib-email">
              Gmail / Email <span className="text-red-500">*</span>
            </label>
            <input
              id="ib-email"
              type="email"
              value={form.email}
              readOnly
              placeholder="john@gmail.com"
              className="w-full px-4 py-3 rounded-lg border border-gray-300 bg-slate-50 text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 transition-colors"
            />
            {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email}</p>}
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1.5" htmlFor="ib-phone">
              Mobile Number <span className="text-red-500">*</span>
            </label>
            <input
              id="ib-phone"
              value={form.phone}
              readOnly
              placeholder="+63 900 000 0000"
              className="w-full px-4 py-3 rounded-lg border border-gray-300 bg-slate-50 text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 transition-colors"
            />
            {errors.phone && <p className="mt-1 text-xs text-red-600">{errors.phone}</p>}
          </div>
          <div className="sm:col-span-2">
            <div className="mb-2 flex items-end justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Project address</h3>
                <p className="mt-0.5 text-xs text-gray-500">Select a service location within Mindanao, then enter the complete address.</p>
              </div>
              {locationLoading && <span className="text-xs font-semibold text-gray-500">Loading locations…</span>}
            </div>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1.5" htmlFor="ib-province">Province <span className="text-red-500">*</span></label>
                <select
                  id="ib-province"
                  value={form.province}
                  onChange={(e) => {
                    updateField("province", e.target.value)
                    setForm((current) => ({ ...current, province: e.target.value, cityMunicipality: "", barangay: "" }))
                  }}
                  disabled={locationLoading || Boolean(locationError)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-4 py-3 text-sm focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-400 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-400"
                >
                  <option value="">{locationLoading ? "Loading provinces…" : "Select province"}</option>
                  {locations.map((location) => <option key={location.code} value={location.province}>{location.province}</option>)}
                </select>
                {errors.province && <p className="mt-1 text-xs text-red-600">{errors.province}</p>}
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1.5" htmlFor="ib-city">City / Municipality <span className="text-red-500">*</span></label>
                <select
                  id="ib-city"
                  value={form.cityMunicipality}
                  onChange={(e) => {
                    updateField("cityMunicipality", e.target.value)
                    setForm((current) => ({ ...current, cityMunicipality: e.target.value, barangay: "" }))
                  }}
                  disabled={!form.province || locationLoading}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-4 py-3 text-sm focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-400 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-400"
                >
                  <option value="">{form.province ? "Select city / municipality" : "Select province first"}</option>
                  {municipalityOptions.map((municipality) => <option key={municipality.code} value={municipality.name}>{municipality.name}</option>)}
                </select>
                {errors.cityMunicipality && <p className="mt-1 text-xs text-red-600">{errors.cityMunicipality}</p>}
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1.5" htmlFor="ib-barangay">Barangay <span className="text-red-500">*</span></label>
                <select
                  id="ib-barangay"
                  value={form.barangay}
                  onChange={(e) => updateField("barangay", e.target.value)}
                  disabled={!form.cityMunicipality || locationLoading}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-4 py-3 text-sm focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-400 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-400"
                >
                  <option value="">{form.cityMunicipality ? "Select barangay" : "Select city first"}</option>
                  {barangayOptions.map((barangay) => <option key={barangay.code} value={barangay.name}>{barangay.name}</option>)}
                </select>
                {errors.barangay && <p className="mt-1 text-xs text-red-600">{errors.barangay}</p>}
              </div>
              <div className="lg:col-span-3">
                <label className="block text-sm font-semibold text-gray-700 mb-1.5" htmlFor="ib-address">Full Address <span className="text-red-500">*</span></label>
                <input
                  id="ib-address"
                  value={form.address}
                  onChange={(e) => updateField("address", e.target.value)}
                  placeholder="House / building number, street, subdivision or purok"
                  autoComplete="street-address"
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-4 py-3 text-sm placeholder-gray-400 focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-400"
                />
                {errors.address && <p className="mt-1 text-xs text-red-600">{errors.address}</p>}
              </div>
            </div>
            {locationError && <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{locationError} Please refresh the page and try again.</p>}
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1.5" htmlFor="ib-building">
              Building Type <span className="text-red-500">*</span>
            </label>
            <select
              id="ib-building"
              value={form.buildingType}
              onChange={(e) => updateField("buildingType", e.target.value)}
              className="w-full px-4 py-3 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 transition-colors"
            >
              <option value="Residential">Residential</option>
              <option value="Commercial">Commercial</option>
            </select>
            {errors.buildingType && <p className="mt-1 text-xs text-red-600">{errors.buildingType}</p>}
          </div>

        </div>

        {/* Description */}
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1.5" htmlFor="ib-desc">
            Project Description {direct && <span className="text-red-500">*</span>}
          </label>
          <textarea
            id="ib-desc"
            value={form.description}
            onChange={(e) => updateField("description", e.target.value)}
            placeholder="Describe the work needed, special requirements, or any other details..."
            rows={4}
            maxLength={direct ? 3000 : undefined}
            className="w-full px-4 py-3 rounded-lg border border-gray-300 bg-slate-50 text-sm placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 transition-colors resize-y"
          />
          {errors.description && direct && <p className="mt-1 text-xs text-red-600">{errors.description}</p>}
        </div>
        {direct && <fieldset className="space-y-3 rounded-xl border border-slate-200 p-4">
          <legend className="px-1 text-sm font-bold">Work to be completed <span className="text-red-600">*</span></legend>
          <p className="text-sm text-slate-600">Add each task separately. Your project technician will check off these items as work is completed.</p>
          {workItems.length > 0 && <ol className="divide-y divide-slate-200">
            {workItems.map(item => <li key={item} className="flex items-start justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 break-words">{item}</span>
              <button type="button" aria-label={`Remove ${item}`} onClick={() => {
                setWorkItems(workItems.filter(workItem => workItem !== item))
                setErrors(current => ({ ...current, workItems: "" }))
              }} className="shrink-0 font-semibold text-red-700">Remove</button>
            </li>)}
          </ol>}
          <label htmlFor="direct-work-item" className="block text-sm font-bold">New work item</label>
          <div className="flex flex-wrap items-center gap-2">
            <input id="direct-work-item" value={workItemText} maxLength={300} disabled={workItems.length >= 50}
              placeholder="Example: Install two circuit breakers in the main panel"
              onChange={event => setWorkItemText(event.target.value)}
              onKeyDown={event => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  addWorkItem()
                }
              }} className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm" />
            <button type="button" disabled={!workItemText.trim() || workItems.length >= 50} onClick={addWorkItem} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold disabled:opacity-50">Add work item</button>
          </div>
          <p className="text-xs text-slate-600">{workItems.length} of 50 work items added</p>
          {errors.workItems && <p role="alert" className="text-sm text-red-700">{errors.workItems}</p>}
        </fieldset>}
        {direct && <fieldset disabled={sending} className="space-y-3 rounded-xl border border-slate-200 p-4">
          <legend className="px-1 text-sm font-bold">Do you already have materials? (required)</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {[true, false].map(value => (
              <label key={String(value)} className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 p-4 text-sm font-semibold has-[:checked]:border-yellow-500 has-[:checked]:bg-yellow-50">
                <input type="radio" name="hasMaterials" value={String(value)} checked={hasMaterials === value}
                  className="size-4 shrink-0 accent-yellow-500"
                  onChange={() => {
                    setHasMaterials(value)
                    setErrors(current => ({ ...current, hasMaterials: "", clientMaterials: "" }))
                  }} />
                {value ? "I already have some or all materials" : "I don’t have any materials"}
              </label>
            ))}
          </div>
          {errors.hasMaterials && <p role="alert" className="text-xs text-red-600">{errors.hasMaterials}</p>}
          {hasMaterials === false && <p className="text-sm text-slate-600">You can continue without adding materials.</p>}
        </fieldset>}
        {direct && hasMaterials && <BookingMaterialsEditor title="Materials you already have (required)" items={clientMaterials}
          onChange={items => { setClientMaterials(items); setErrors(current => ({ ...current, clientMaterials: "" })) }}
          draftName={materialName} onDraftNameChange={setMaterialName} disabled={sending} error={errors.clientMaterials} />}

        {/* Optional attachment */}
        <div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-3 rounded-lg border border-dashed border-gray-400 text-sm font-semibold text-gray-600 hover:border-yellow-400 hover:text-yellow-600 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
            </svg>
            {attachmentName || "Add Photo / Attachment (optional)"}
          </button>
          <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
          <p className="mt-2 text-xs text-gray-400">
            Attach photos of your project site if helpful. Images are only used by our team to prepare your quote.
          </p>
        </div>

      </section>

      <section id="booking-visit" aria-labelledby="booking-visit-title" className="scroll-mt-24 space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:space-y-6 sm:p-8">
        <div>
          <h2 id="booking-visit-title" className="text-xl font-black tracking-tight sm:text-2xl">{direct ? "Project start schedule" : "Site visit schedule"}</h2>
          <p className="mt-1 text-sm text-slate-600">Choose your preferred date and time in Philippine time. Elettro will confirm your schedule.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1.5" htmlFor="ib-date">
              {direct ? "Preferred project start date" : "Preferred site visit date"} <span className="text-red-500">*</span>
            </label>
            <input
              id="ib-date"
              type="date"
              min={manilaVisitInput(new Date()).slice(0, 10)}
              value={form.preferredDate}
              onChange={(e) => {
                const value = e.target.value
                const chosen = new Date(`${value}T00:00:00.000Z`)
                if (value && (chosen.getUTCDay() === 0 || blackoutDates.has(value))) {
                  updateField("preferredDate", "")
                  setErrors((current) => ({ ...current, preferredDate: chosen.getUTCDay() === 0 ? "Bookings are unavailable every Sunday." : "This date is fully booked. Please choose another date." }))
                  return
                }
                updateField("preferredDate", value)
              }}
              aria-invalid={Boolean(errors.preferredDate)}
              aria-describedby={errors.preferredDate ? "ib-date-error" : undefined}
              className="w-full px-4 py-3 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 transition-colors"
            />
            <p className="mt-1 text-xs font-medium text-gray-500">Available Monday–Saturday. Fully booked dates are unavailable.</p>
            {errors.preferredDate && <p id="ib-date-error" role="alert" className="mt-1 text-xs text-red-600">{errors.preferredDate}</p>}
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1.5" htmlFor="ib-time">
              {direct ? "Preferred project start time" : "Preferred site visit time"} <span className="text-red-500">*</span>
            </label>
            <input
              id="ib-time"
              type="time"
              min="06:00"
              max="18:00"
              step="1800"
              value={form.preferredTime}
              onChange={(e) => updateField("preferredTime", e.target.value)}
              className="w-full px-4 py-3 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 transition-colors"
            />
            <p className="mt-1 text-xs font-medium text-gray-500">Service hours: 6:00 AM–6:00 PM.</p>
            {errors.preferredTime && <p className="mt-1 text-xs text-red-600">{errors.preferredTime}</p>}
          </div>
        </div>
      </section>

      {!direct && <section aria-labelledby="preferred-project-start-title" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-8">
        <h2 id="preferred-project-start-title" className="text-xl font-black tracking-tight sm:text-2xl">Project start preference</h2>
        <label htmlFor="ib-project-start" className="mt-3 block text-sm font-bold">Preferred project start date <span className="font-normal text-slate-600">(optional)</span></label>
        <input id="ib-project-start" type="date"
          min={form.preferredDate || manilaVisitInput(new Date()).slice(0, 10)} value={form.preferredProjectStartDate}
          onChange={event => updateField("preferredProjectStartDate", event.target.value)}
          aria-invalid={Boolean(errors.preferredProjectStartDate)} aria-describedby="ib-project-start-help"
          className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-4 py-3 text-sm sm:max-w-xs" />
        <p id="ib-project-start-help" className="mt-2 text-xs text-slate-600">Choose when you hope to start work, on or after the requested visit. Elettro will review your preference after the survey.</p>
        {errors.preferredProjectStartDate && <p role="alert" className="mt-1 text-xs text-red-700">{errors.preferredProjectStartDate}</p>}
      </section>}

      {!direct && <section aria-labelledby="site-visit-fee-title" className="rounded-2xl border border-blue-200 bg-white p-4 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="site-visit-fee-title" className="text-xl font-black tracking-tight sm:text-2xl">Site visit fee</h2>
            <p className="mt-1 text-sm text-slate-600">Pay with GCash through SikatPay. Elettro can assign your visit once SikatPay confirms the payment.</p>
          </div>
          <span className="rounded-full bg-blue-100 px-4 py-2 text-sm font-black text-blue-900">₱{SITE_VISIT_FEE_PHP}</span>
        </div>
        {!siteVisitPaymentAvailable && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">SikatPay checkout is unavailable. Contact Elettro for help.</p>}
      </section>}

      {(error || Object.values(errors).some(Boolean)) && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error || "Review the highlighted fields before submitting your request."}
        </p>
      )}

      {/* Submit */}
      <div className="flex justify-end rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <button
          type="submit"
          disabled={sending || (!direct && !siteVisitPaymentAvailable)}
          className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-10 py-4 rounded-lg bg-yellow-400 text-black text-sm font-bold hover:bg-yellow-300 transition-colors shadow-lg shadow-yellow-400/25 disabled:opacity-60"
        >
          {sending ? (
            <>
              <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              Submitting...
            </>
          ) : (
            <>
              {direct ? "Submit Booking Request" : "Submit and Pay"}
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
              </svg>
            </>
          )}
        </button>
      </div>
    </form>
  )
}

export default function ServiceBookingSection({ service, siteVisitPaymentAvailable }: { service: Service; siteVisitPaymentAvailable: boolean }) {
  return <ClientSessionGate><ServiceBookingForm service={service} siteVisitPaymentAvailable={siteVisitPaymentAvailable} /></ClientSessionGate>
}
