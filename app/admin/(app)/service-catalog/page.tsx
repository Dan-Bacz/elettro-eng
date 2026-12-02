import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { requireServicePortalUser } from '@/lib/service-catalog'
import { catalogLabels, listCatalogFields, textCatalogFields, type ServiceCatalogDetails } from '@/lib/service-request-fields'

async function saveService(slug: string, form: FormData) {
  'use server'
  await requireServicePortalUser('ADMIN')
  const text = (key: string, max: number) => String(form.get(key) ?? '').trim().slice(0, max)
  const title = text('title', 120)
  const description = text('description', 5000)
  const details: ServiceCatalogDetails = {}
  for (const key of textCatalogFields) details[key] = text(key, key === 'terms' ? 6000 : 1000)
  for (const key of listCatalogFields) {
    details[key] = [...new Set(text(key, 6000).split(/\r?\n/).map(line => line.trim().slice(0, 300)).filter(Boolean))].slice(0, 30)
  }
  const available = form.get('available') === 'on'
  if (!title || !description || (available && !details.options?.length) ||
      (details.imageUrl && !/^\/(?!\/)[\w./-]+$|^https:\/\//i.test(details.imageUrl))) {
    redirect('/admin/service-catalog?error=invalid#' + encodeURIComponent(slug))
  }
  await prisma.serviceCatalogEntry.update({ where: { slug }, data: { title, description, available, details } })
  revalidatePath('/client/services')
  revalidatePath('/client/services/' + slug)
  revalidatePath('/services')
  revalidatePath('/services/' + slug)
  redirect('/admin/service-catalog?saved=1#' + encodeURIComponent(slug))
}

export default async function AdminServiceCatalogPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  await requireServicePortalUser('ADMIN')
  const { saved, error } = await searchParams
  const services = await prisma.serviceCatalogEntry.findMany({ orderBy: { title: 'asc' } })
  const input = 'mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm'
  return <div className="space-y-4">
    <h1 className="text-2xl font-black">Service Catalog</h1>
    {saved && <p role="status" className="text-emerald-800">Service saved.</p>}
    {error && <p role="alert" className="text-red-700">Check the service description, image URL and options. Available services require at least one option.</p>}
    {services.map(service => {
      const details = service.details as ServiceCatalogDetails
      return <details key={service.slug} id={service.slug} className="rounded-xl border bg-white p-5">
        <summary className="cursor-pointer font-semibold">{service.title}{service.available ? '' : ' (unavailable)'}</summary>
        <form action={saveService.bind(null, service.slug)} className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="text-sm font-semibold">Service name<input name="title" required maxLength={120} defaultValue={service.title} className={input} /></label>
          <label className="text-sm font-semibold md:col-span-2">Service overview
            <textarea name="description" required maxLength={5000} rows={3} defaultValue={service.description} className={input} />
          </label>
          {textCatalogFields.map(key => <label key={key} className="text-sm font-semibold">
            {catalogLabels[key]}<textarea name={key} rows={key === 'terms' ? 4 : 2} maxLength={key === 'terms' ? 6000 : 1000} defaultValue={details[key]} className={input} />
          </label>)}
          {listCatalogFields.map(key => <label key={key} className="text-sm font-semibold">
            {catalogLabels[key]} (one per line)
            <textarea name={key} rows={4} maxLength={6000} defaultValue={details[key]?.join('\n')} className={input} />
          </label>)}
          <label className="flex items-center gap-2 text-sm"><input name="available" type="checkbox" defaultChecked={service.available} />Accept requests</label>
          <div><button className="rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white">Save service</button></div>
        </form>
      </details>
    })}
  </div>
}
