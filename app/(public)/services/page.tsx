import Image from "next/image"
import Link from "next/link"
import ServiceCard from "@/components/client/ServiceCard"
import { SERVICES } from "@/components/client/siteData"

export default function ServicesPage({ clientMode = false }: { clientMode?: boolean }) {
  return (
    <div className="bg-[#f5f5ef] text-slate-950">
      <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
        <header className="relative isolate overflow-hidden rounded-[2rem] bg-[#101918] text-white">
          <Image src="/engineer.png" alt="" fill loading="eager" sizes="(min-width: 1280px) 1216px, 100vw" className="-z-20 object-cover object-center opacity-60 md:object-right" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#101918] via-[#101918]/90 to-[#101918]/35" />
          <div className="px-7 py-14 sm:px-12 sm:py-20 lg:px-14">
            <span aria-hidden className="mb-7 block h-1 w-12 rounded-full bg-yellow-400" />
            <h1 className="max-w-xl text-balance text-4xl font-black tracking-[-0.045em] sm:text-6xl">Electrical services</h1>
            <p className="mt-4 max-w-md text-pretty text-base leading-relaxed text-slate-200 sm:text-lg">Explore services for your home, business, or industrial site and request a visit for your project.</p>
            <div className="mt-7 flex flex-wrap items-center gap-4">
              <Link href={clientMode ? "#service-list" : "/client/login"} className="inline-flex items-center gap-4 rounded-full bg-yellow-400 px-5 py-3 text-sm font-black text-slate-950 transition-colors hover:bg-yellow-300">
                {clientMode ? "Browse services" : "Sign in to book"} <span aria-hidden>&rarr;</span>
              </Link>
              <Link href={clientMode ? "/client/bookings" : "/client/register"} className="text-sm font-bold text-white underline decoration-white/40 underline-offset-4 hover:decoration-yellow-400">
                {clientMode ? "My bookings" : "Create client account"}
              </Link>
            </div>
          </div>
        </header>
        <section id="service-list" className="mt-10 scroll-mt-24 sm:mt-12">
          <h2 className="mb-5 text-2xl font-black tracking-tight sm:text-3xl">Choose a service</h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {SERVICES.map((service) => (
              <ServiceCard key={service.slug} service={service}
                detailsHref={clientMode ? "/client/services/" + service.slug : undefined}
                actionLabel="View service" />
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
