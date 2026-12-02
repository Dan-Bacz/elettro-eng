import Link from 'next/link'
import type { ServiceCatalogEntry } from '@prisma/client'
import { catalogLabels, listCatalogFields, type ServiceCatalogDetails } from '@/lib/service-request-fields'

const button = 'inline-flex rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-slate-950'
const cardFields = ['options', 'propertyTypes', 'pricing', 'duration', 'inspection', 'warranty'] as const

function ServiceFacts({ details }: { details: ServiceCatalogDetails }) {
  return <dl className="space-y-2 text-sm">
    {cardFields.map(key => {
      const configured = details[key]
      if (!configured?.length) return null
      return <div key={key}><dt className="font-semibold">{catalogLabels[key]}</dt>
        <dd className="whitespace-pre-wrap text-slate-700">{Array.isArray(configured) ? configured.join(', ') : configured}</dd>
      </div>
    })}
  </dl>
}

function RequestLink({ slug, clientMode }: { slug: string; clientMode: boolean }) {
  const target = '/client/service-requests?service=' + slug
  return <Link className={button} href={clientMode ? target : '/client/login?service=' + encodeURIComponent(slug)}>Request Service</Link>
}

export function ServiceCatalog({ services, clientMode }: { services: ServiceCatalogEntry[]; clientMode: boolean }) {
  const base = clientMode ? '/client/services' : '/services'
  return <section id="service-list" className="mx-auto max-w-7xl space-y-5 px-4 py-10 text-slate-900">
    <h1 className="text-3xl font-black">Offered Services</h1>
    {!services.length && <p>No services are accepting requests right now.</p>}
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {services.map(service => {
        const details = service.details as ServiceCatalogDetails
        return <article key={service.slug} className="flex flex-col overflow-hidden rounded-2xl border bg-white shadow-sm">
          {details.imageUrl && <img src={details.imageUrl} alt="" className="h-40 w-full object-cover" />}
          <div className="flex flex-1 flex-col gap-3 p-5">
            <h2 className="text-lg font-bold">{service.title}</h2>
            <p className="text-sm text-slate-700">{details.short || service.description}</p>
            <ServiceFacts details={details} />
            <div className="mt-auto flex flex-wrap items-center gap-3 pt-2">
              <Link className="text-sm font-semibold underline" href={base + '/' + service.slug}>View Details</Link>
              <RequestLink slug={service.slug} clientMode={clientMode} />
            </div>
          </div>
        </article>
      })}
    </div>
  </section>
}

export function ServiceCatalogDetail({ service, clientMode }: { service: ServiceCatalogEntry; clientMode: boolean }) {
  const details = service.details as ServiceCatalogDetails
  return <section className="mx-auto max-w-5xl space-y-5 px-4 py-10 text-slate-900">
    <Link className="text-sm font-semibold underline" href={clientMode ? '/client/services' : '/services'}>All services</Link>
    <h1 className="text-3xl font-black">{service.title}</h1>
    {details.imageUrl && <img src={details.imageUrl} alt="" className="max-h-64 w-full rounded-xl object-cover" />}
    <p className="whitespace-pre-wrap text-slate-700">{service.description}</p>
    {service.slug === 'electrical-repair' && <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">
      For smoke, fire, sparking, or electric shock, move away from the hazard and call local emergency services from a safe location.
    </p>}
    <ServiceFacts details={details} />
    <div className="grid gap-4 sm:grid-cols-2">
      {listCatalogFields.filter(key => key !== 'options' && key !== 'propertyTypes').map(key => details[key]?.length ? <section key={key} className="rounded-xl border bg-white p-4">
        <h2 className="font-bold">{catalogLabels[key]}</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{details[key].map(value => <li key={value}>{value}</li>)}</ul>
      </section> : null)}
    </div>
    {details.terms && <section><h2 className="font-bold">Terms and conditions</h2><p className="whitespace-pre-wrap text-sm">{details.terms}</p></section>}
    <div id="booking" className="scroll-mt-24">
      {service.available ? <RequestLink slug={service.slug} clientMode={clientMode} /> : <p>This service is currently unavailable.</p>}
    </div>
  </section>
}
