import Link from "next/link"
import { notFound } from "next/navigation"
import ServiceBookingSection from "@/components/client/ServiceBookingSection"
import { SERVICES } from "@/components/client/siteData"

export const metadata = { title: "Book a site visit | Elettro Engineering" }

export default async function BookServicePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const service = SERVICES.find((item) => item.slug === slug)
  if (!service) notFound()

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      <Link href={"/client/services/" + service.slug} className="inline-flex items-center gap-2 text-sm font-bold text-slate-700 underline decoration-slate-300 underline-offset-4 hover:text-slate-950">
        <span aria-hidden>&larr;</span> Back to {service.title}
      </Link>
      <header className="rounded-[1.75rem] border-b-4 border-yellow-400 bg-gradient-to-br from-[#1d3630] to-[#101918] px-5 py-7 text-white sm:px-9 sm:py-9">
        <p className="text-sm font-semibold text-yellow-300">{service.title}</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">Book a site visit</h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-200">Choose the work you need, enter your project address, and select a preferred date and time for the visit.</p>
      </header>
      <section aria-label="Booking form" className="rounded-[1.75rem] border border-slate-200 bg-[#f5f5ef] p-4 shadow-sm sm:p-8">
        <ServiceBookingSection service={service} />
      </section>
    </div>
  )
}
