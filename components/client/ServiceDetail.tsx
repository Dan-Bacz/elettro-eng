import Image from "next/image"
import Link from "next/link"
import ServiceBookingSection from "./ServiceBookingSection"
import { SERVICES, type Service } from "./siteData"

export default function ServiceDetail({ service, clientMode = false }: { service: Service; clientMode?: boolean }) {
  const catalog = clientMode ? "/client/services" : "/services"
  const related = SERVICES.filter((item) => item.slug !== service.slug).slice(0, 3)

  return (
    <div className="isolate bg-[#f5f5ef] text-slate-950">
      <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
        <nav aria-label="Breadcrumb" className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <Link href={catalog} className="font-bold underline decoration-slate-300 underline-offset-4 hover:decoration-yellow-500">All services</Link>
          <span aria-hidden className="text-slate-400">/</span>
          <span aria-current="page" className="text-slate-600">{service.title}</span>
        </nav>

        <header className="overflow-hidden rounded-[2rem] bg-[#101918] text-white shadow-xl shadow-slate-900/10 lg:grid lg:grid-cols-[1.05fr_1fr]">
          <div className="flex flex-col justify-center p-7 sm:p-12 lg:p-14">
            <span aria-hidden className="mb-7 h-1 w-12 rounded-full bg-yellow-400" />
            <h1 className="max-w-2xl text-balance text-4xl font-black leading-[1.03] tracking-[-0.045em] sm:text-6xl">{service.title}</h1>
            <p className="mt-5 max-w-md text-pretty text-base leading-relaxed text-slate-300 sm:text-lg">{service.short}</p>
            <Link href={clientMode ? "#booking" : "/client/services/" + service.slug + "#booking"} className="mt-8 inline-flex w-fit items-center gap-5 rounded-full bg-yellow-400 px-6 py-3.5 text-sm font-black text-slate-950 transition-colors hover:bg-yellow-300">
              Book this service <span aria-hidden>&rarr;</span>
            </Link>
          </div>
          <div className="relative aspect-[16/9] min-h-52 bg-slate-800 lg:aspect-auto lg:min-h-[26rem]">
            <Image src={service.image} alt="" fill loading="eager" sizes="(min-width: 1280px) 590px, (min-width: 1024px) 50vw, 100vw" className="object-cover" />
          </div>
        </header>

        <div className="mt-8 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 space-y-6">
            <section className="rounded-[1.75rem] border border-slate-200 bg-white p-6 sm:p-9">
              <h2 className="text-2xl font-black tracking-tight sm:text-3xl">What’s included</h2>
              <p className="mt-3 max-w-3xl text-pretty leading-relaxed text-slate-600">{service.description}</p>
              <ul className="mt-6 grid gap-2 sm:grid-cols-2">
                {(clientMode ? service.features : service.offerings.map((offering) => offering.name)).map((item) => (
                  <li key={item} className="flex items-start gap-3 rounded-xl bg-[#f5f5ef] px-4 py-3 text-sm font-semibold">
                    <span aria-hidden className="font-black text-emerald-800">✓</span>{item}
                  </li>
                ))}
              </ul>
            </section>
            {clientMode && (
              <section id="booking" className="scroll-mt-24 rounded-[1.75rem] border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
                <h2 className="text-2xl font-black tracking-tight sm:text-3xl">Book a site visit</h2>
                <ServiceBookingSection key={service.slug} service={service} />
              </section>
            )}
          </div>

          <aside className="rounded-[1.75rem] bg-[#172522] p-6 text-white sm:p-7 xl:sticky xl:top-24">
            <h2 className="text-lg font-black">What happens next</h2>
            <ol className="mt-4 space-y-4 text-sm leading-relaxed text-slate-300">
              <li className="border-l-2 border-yellow-400 pl-4"><strong className="block text-white">Request a visit</strong>Choose the work you need and your preferred time.</li>
              <li className="border-l-2 border-white/25 pl-4"><strong className="block text-white">Meet your technician</strong>We confirm the schedule and assess the project on site.</li>
              <li className="border-l-2 border-white/25 pl-4"><strong className="block text-white">Project review</strong>Elettro reviews the scope before approving the work.</li>
            </ol>
          </aside>
        </div>

        <section className="mt-12">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-2xl font-black tracking-tight sm:text-3xl">Explore other services</h2>
            <Link href={catalog} className="text-sm font-bold underline decoration-slate-400 underline-offset-4 hover:decoration-yellow-500">View all services</Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {related.map((item) => (
              <Link key={item.slug} href={catalog + "/" + item.slug} className="group overflow-hidden rounded-2xl border border-slate-200 bg-white transition-colors hover:border-slate-500">
                <div className="relative aspect-[2/1] overflow-hidden bg-slate-800">
                  <Image src={item.image} alt="" fill sizes="(min-width: 640px) 33vw, 100vw" className="object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105" />
                </div>
                <div className="flex items-center justify-between gap-3 p-4 text-sm font-black">{item.title}<span aria-hidden>&rarr;</span></div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
