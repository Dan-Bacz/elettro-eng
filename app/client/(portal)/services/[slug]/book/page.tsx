import Image from "next/image"
import Link from "next/link"
import { notFound } from "next/navigation"
import ServiceBookingSection from "@/components/client/ServiceBookingSection"
import { SERVICES } from "@/components/client/siteData"
import { canStartSikatPayLive } from "@/lib/sikatpay-test"

export const metadata = { title: "Book a service | Elettro Engineering" }

const formSections = [
  { id: "booking-work", label: "Work needed" },
  { id: "booking-project", label: "Contact and project details" },
  { id: "booking-visit", label: "Schedule" },
]

export default async function BookServicePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const service = SERVICES.find((item) => item.slug === slug)
  if (!service) notFound()

  return (
    <div className="-mx-4 -my-5 bg-[#f5f5ef] px-4 py-6 text-slate-950 sm:-mx-6 sm:-my-6 sm:px-6 lg:-mx-8 lg:px-8">
      <div className="mx-auto max-w-7xl pb-8">
        <Link href={"/client/services/" + service.slug} className="mb-5 inline-flex items-center gap-2 text-sm font-bold text-slate-700 underline decoration-slate-300 underline-offset-4 hover:text-slate-950">
          <span aria-hidden>&larr;</span> Back to {service.title}
        </Link>

        <header className="overflow-hidden rounded-[1.75rem] bg-[#101918] text-white shadow-lg shadow-slate-900/10 sm:grid sm:grid-cols-[1.3fr_1fr]">
          <div className="p-6 sm:p-9 xl:p-11">
            <p className="text-sm font-semibold text-yellow-300">{service.title}</p>
            <h1 className="mt-3 text-balance text-4xl font-black tracking-[-0.04em] lg:text-5xl">Book a service</h1>
            <p className="mt-3 max-w-md text-pretty text-sm leading-relaxed text-slate-200 sm:text-base">Request a site visit or book work directly with or without your own materials.</p>
          </div>
          <div className="relative aspect-[3/1] bg-[#1d3630] sm:aspect-auto sm:min-h-52">
            <Image src={service.image} alt="" fill loading="eager" sizes="(min-width: 1280px) 530px, (min-width: 640px) 45vw, 100vw" className="object-cover" />
            <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-[#101918]/45 to-transparent sm:bg-gradient-to-r" />
          </div>
        </header>

        <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_17rem]">
          <section aria-label="Booking form" className="min-w-0">
            <ServiceBookingSection service={service} siteVisitPaymentAvailable={canStartSikatPayLive()} />
          </section>
          <aside className="rounded-2xl border border-slate-200 bg-white p-5 xl:sticky xl:top-24">
            <nav aria-label="Booking form sections" className="hidden xl:block">
              <h2 className="text-sm font-black">On this page</h2>
              <ul className="mt-3 space-y-1">
                {formSections.map(({ id, label }) => (
                  <li key={id}>
                    <a href={"#" + id} className="block rounded-lg px-2 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-[#f5f5ef] hover:text-slate-950">{label}</a>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="xl:mt-4 xl:border-t xl:border-slate-200 xl:pt-4">
              <h2 className="text-sm font-black">After you submit</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">Elettro reviews your request and confirms the schedule. You can follow updates in My Bookings.</p>
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}
