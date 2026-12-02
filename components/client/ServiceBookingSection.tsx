"use client"
import { useEffect, useMemo, useRef, useState } from "react"
import type { Service } from "./siteData"
import ClientSessionGate from "./ClientSessionGate"
import { loadMindanaoLocations, type MindanaoLocation } from "@/lib/mindanaoLocations"
import { manilaVisitInput, parseManilaVisitTime } from "@/lib/site-visit"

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
  description: "",
}

function ServiceBookingForm({ service }: { service: Service }) {
  const [selectedOfferings, setSelectedOfferings] = useState<string[]>([])
  const [otherSelected, setOtherSelected] = useState(false)
  const [otherSpecified, setOtherSpecified] = useState("")
  const [form, setForm] = useState<FormState>(INITIAL_FORM)
  const [attachment, setAttachment] = useState<string>("")
  const [attachmentName, setAttachmentName] = useState("")
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [sending, setSending] = useState(false)
  const [error, setError] = useState("")
  const [result, setResult] = useState<{ reference: string } | null>(null)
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
    if (!form.preferredDate) next.preferredDate = "Please choose a preferred date."
    if (form.preferredDate) {
      const chosen = new Date(`${form.preferredDate}T00:00:00.000Z`)
      if (chosen.getUTCDay() === 0) next.preferredDate = "Bookings are unavailable every Sunday."
      if (blackoutDates.has(form.preferredDate)) next.preferredDate = "This date is fully booked. Please choose another date."
    }
    if (!form.preferredTime) next.preferredTime = "Please choose a preferred time."
    else {
      const [hour, minute] = form.preferredTime.split(":").map(Number)
      if (hour < 6 || hour > 18 || (hour === 18 && minute > 0)) next.preferredTime = "Choose a time between 6:00 AM and 6:00 PM."
      else if (form.preferredDate && !next.preferredDate) {
        const visitTime = parseManilaVisitTime(form.preferredDate, form.preferredTime)
        if (!visitTime || visitTime.getTime() <= Date.now()) next.preferredTime = "Choose a future site visit date and time."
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
          province: form.province,
          cityMunicipality: form.cityMunicipality,
          barangay: form.barangay,
          fullAddress: form.address,
          projectLocation: [form.province, form.cityMunicipality, form.barangay, form.address].filter(Boolean).join(", "),
          preferredDate: form.preferredDate,
          preferredTime: form.preferredTime,
          description: form.description || undefined,
          buildingType: form.buildingType,
          offerings: selectedOfferingList(),
          attachment: attachment || undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data?.error || "Failed to submit booking")
      setResult({ reference: data.reference || data.id })
    } catch (err: any) {
      setError(err?.message || "Failed to submit booking. Please try again.")
    } finally {
      setSending(false)
    }
  }

  if (result) {
    return (
      <section aria-live="polite">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 text-center sm:p-10">
          <div className="mx-auto flex items-center justify-center w-20 h-20 rounded-full bg-green-100">
            <svg className="w-10 h-10 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="mt-6 text-2xl font-black text-gray-900">Booking Request Submitted</h2>
          <p className="mt-4 text-gray-600 leading-relaxed max-w-xl mx-auto">
            Your booking is currently under review. Our team will review your request and contact
            you through your email or mobile number for confirmation.
          </p>
          <div className="mt-6 inline-block rounded-xl bg-yellow-400/10 border border-yellow-400/40 px-6 py-4">
            <div className="text-xs font-bold uppercase tracking-wider text-yellow-700">Your Reference Number</div>
            <div className="mt-1 text-2xl font-black text-black">{result.reference}</div>
          </div>
          <p className="mt-5 text-sm text-gray-500">
            Keep this reference number for any future correspondence. We may send a confirmation email to {form.email} when email delivery is available.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
            <button
              type="button"
              onClick={() => {
                setResult(null)
                setForm(INITIAL_FORM)
                setSelectedOfferings([])
                setOtherSelected(false)
                setOtherSpecified("")
                setAttachment("")
                setAttachmentName("")
              }}
              className="px-6 py-3 rounded-lg bg-yellow-400 text-black text-sm font-bold hover:bg-yellow-300 transition-colors"
            >
              Submit Another Booking
            </button>
            <a
              href="/client/dashboard"
              className="px-6 py-3 rounded-lg border border-gray-300 text-gray-700 text-sm font-bold hover:border-gray-900 transition-colors"
            >
              Back to Dashboard
            </a>
          </div>
        </div>
      </section>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="client-mobile-fields space-y-5 sm:space-y-7 [&_input]:min-w-0 [&_select]:min-w-0">
      <fieldset>
        <legend className="text-base font-black text-slate-950">Select the work you need</legend>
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
              className="w-full px-4 py-3 rounded-lg border border-gray-300 bg-white text-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 transition-colors"
            />
            {errors.other && <p className="mt-1 text-xs text-red-600">{errors.other}</p>}
          </div>
        )}
        {errors.offerings && <p className="mt-1.5 text-xs text-red-600">{errors.offerings}</p>}
      </fieldset>

      <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:space-y-6 sm:p-8">
        <p className="text-xs text-slate-600">Fields marked with * are required.</p>
        {/* Contact */}
        <h4 className="text-sm font-black tracking-tight text-slate-900">Contact Information</h4>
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
              className="w-full px-4 py-3 rounded-lg border border-gray-300 bg-white text-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 transition-colors"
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
              className="w-full px-4 py-3 rounded-lg border border-gray-300 bg-white text-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 transition-colors"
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
              className="w-full px-4 py-3 rounded-lg border border-gray-300 bg-white text-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 transition-colors"
            />
            {errors.phone && <p className="mt-1 text-xs text-red-600">{errors.phone}</p>}
          </div>
          <div className="sm:col-span-2">
            <div className="mb-2 flex items-end justify-between gap-3">
              <div>
                <h5 className="text-sm font-bold text-gray-800">Booking Address</h5>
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
                  className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-sm focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-400 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-400"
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
                  className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-sm focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-400 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-400"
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
                  className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-sm focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-400 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-400"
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
                  className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-sm placeholder-gray-400 focus:border-yellow-400 focus:outline-none focus:ring-2 focus:ring-yellow-400"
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

          {/* Selected offerings */}
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1.5">
              Selected Offerings <span className="text-red-500">*</span>
            </label>
            <div className="min-h-[46px] rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700">
              {selectedOfferingList().length === 0 ? (
                <span className="text-gray-400 font-normal">Select from the options above</span>
              ) : (
                selectedOfferingList().join(", ")
              )}
            </div>
          </div>
        </div>

        {/* Schedule */}
        <h4 className="text-sm font-black tracking-tight text-slate-900">Required Site Visit</h4>
        <p className="text-sm text-gray-600">Choose a preferred date and time in Philippine time. Elettro will confirm the visit and assign a technician to assess the work before project approval.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1.5" htmlFor="ib-date">
              Preferred site visit date <span className="text-red-500">*</span>
            </label>
            <input
              id="ib-date"
              type="date"
              min={manilaVisitInput(new Date()).slice(0, 10)}
              value={form.preferredDate}
              onChange={(e) => {
                const value = e.target.value
                const chosen = new Date(`${value}T00:00:00.000Z`)
                updateField("preferredDate", value)
                if (value && (chosen.getUTCDay() === 0 || blackoutDates.has(value))) {
                  setErrors((current) => ({ ...current, preferredDate: chosen.getUTCDay() === 0 ? "Bookings are unavailable every Sunday." : "This date is fully booked." }))
                }
              }}
              className="w-full px-4 py-3 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 transition-colors"
            />
            <p className="mt-1 text-xs font-medium text-gray-500">Available Monday–Saturday. Fully booked dates are unavailable.</p>
            {errors.preferredDate && <p className="mt-1 text-xs text-red-600">{errors.preferredDate}</p>}
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1.5" htmlFor="ib-time">
              Preferred site visit time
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

        {/* Description */}
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1.5" htmlFor="ib-desc">
            Project Description
          </label>
          <textarea
            id="ib-desc"
            value={form.description}
            onChange={(e) => updateField("description", e.target.value)}
            placeholder="Describe the work needed, special requirements, or any other details..."
            rows={4}
            className="w-full px-4 py-3 rounded-lg border border-gray-300 bg-white text-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:border-yellow-400 transition-colors resize-y"
          />
        </div>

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

      </div>

      {(error || Object.values(errors).some(Boolean)) && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error || "Review the highlighted fields before submitting your request."}
        </p>
      )}

      {/* Submit */}
      <div className="pt-4 border-t border-gray-200">
        <button
          type="submit"
          disabled={sending}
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
              Submit Booking Request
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

export default function ServiceBookingSection({ service }: { service: Service }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [opened, setOpened] = useState(false)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    function syncHash() {
      const bookingPath = "/client/services/" + service.slug
      const shouldOpen = window.location.pathname.replace(/\/$/, "") === bookingPath && window.location.hash === "#booking"
      setOpened(shouldOpen)
      if (shouldOpen) setLoaded(true)
    }

    syncHash()
    window.addEventListener("hashchange", syncHash)
    return () => window.removeEventListener("hashchange", syncHash)
  }, [service.slug])

  useEffect(() => {
    const modal = dialog.current
    if (!opened || !modal) {
      if (modal?.open) {
        modal.close()
        trigger.current?.focus({ preventScroll: true })
      }
      return
    }

    if (!modal.open) modal.showModal()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => { document.body.style.overflow = previousOverflow }
  }, [opened])

  function openBooking() {
    setLoaded(true)
    setOpened(true)
  }

  function closeBooking() {
    if (window.location.hash === "#booking") {
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search)
    }
    setOpened(false)
  }

  return (
    <>
      <button ref={trigger} type="button" aria-haspopup="dialog" onClick={openBooking} className="mt-8 inline-flex w-fit items-center gap-5 rounded-full bg-yellow-400 px-6 py-3.5 text-sm font-black text-slate-950 transition-colors hover:bg-yellow-300">
        Book this service <span aria-hidden>&rarr;</span>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="booking-dialog-title"
        aria-describedby="booking-dialog-service"
        onCancel={(event) => { event.preventDefault(); closeBooking() }}
        className="fixed inset-x-0 bottom-0 top-auto m-0 h-[97dvh] max-h-none w-full max-w-none overflow-hidden rounded-t-[1.5rem] border border-slate-200 bg-[#f5f5ef] p-0 text-slate-950 shadow-2xl backdrop:bg-slate-950/70 backdrop:backdrop-blur-sm sm:inset-0 sm:m-auto sm:h-[min(94dvh,60rem)] sm:w-[calc(100%_-_2.5rem)] sm:max-w-6xl sm:rounded-[1.75rem]"
      >
        <div className="flex h-full flex-col">
          <div className="flex shrink-0 items-start justify-between gap-4 border-b-4 border-yellow-400 bg-gradient-to-br from-[#1d3630] to-[#101918] px-5 py-5 text-white sm:px-10 sm:py-7">
            <div className="min-w-0">
              <h2 id="booking-dialog-title" className="text-2xl font-black tracking-tight sm:text-4xl">Book a site visit</h2>
              <p id="booking-dialog-service" className="mt-1 text-sm font-medium text-slate-200 sm:mt-2 sm:text-base">{service.title}</p>
            </div>
            <button type="button" autoFocus aria-label="Close booking form" onClick={closeBooking} className="grid size-11 shrink-0 place-items-center rounded-full border border-white/25 bg-white/5 text-2xl leading-none transition-colors hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400">
              <span aria-hidden>&times;</span>
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5 sm:px-10 sm:py-8">
            {loaded && <ClientSessionGate><ServiceBookingForm service={service} /></ClientSessionGate>}
          </div>
        </div>
      </dialog>
    </>
  )
}
