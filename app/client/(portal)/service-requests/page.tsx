import Link from 'next/link'
import { randomUUID } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { requireServicePortalUser } from '@/lib/service-catalog'
import { serviceRequestReference, type RequestDetails, type ServiceCatalogDetails } from '@/lib/service-request-fields'
import ServiceRequestWizard from '@/components/client/ServiceRequestWizard'

export default async function ClientServiceRequestsPage({ searchParams }: { searchParams: Promise<{ service?: string; draft?: string }> }) {
  const user = await requireServicePortalUser('CLIENT')
  const { service, draft } = await searchParams
  const requests = await prisma.serviceRequest.findMany({
    where: { clientId: user.id }, orderBy: { updatedAt: 'desc' },
    include: { service: true, attachments: { select: { id: true, filename: true } } },
  })
  const existing = draft ? requests.find(request => request.id === draft && request.status === 'DRAFT') : undefined
  const catalogEntry = existing?.service ?? (typeof service === 'string' ? await prisma.serviceCatalogEntry.findUnique({ where: { slug: service } }) : null)
  const initial = existing?.details as RequestDetails | undefined ?? {
    answers: { name: user.name, email: user.email, phone: user.phone ?? '', address: user.address ?? '' },
    requirements: {}, termsAcknowledged: false,
  }

  return <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 text-slate-900">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-black">{catalogEntry?.available ? catalogEntry.title : 'My Service Requests'}</h1>
      <Link href={catalogEntry?.available ? '/client/service-requests' : '/client/services'} className="text-sm font-semibold underline">
        {catalogEntry?.available ? 'My Service Requests' : 'Browse services'}
      </Link>
    </div>
    {catalogEntry?.available ? <ServiceRequestWizard key={existing?.id ?? catalogEntry.slug}
      id={existing?.id ?? randomUUID()} slug={catalogEntry.slug} catalog={catalogEntry.details as ServiceCatalogDetails}
      initial={{ ...initial, termsAcknowledged: false }} initialAttachments={existing?.attachments ?? []} /> : <>
      {(service || draft) && <p role="status">This service or draft is unavailable.</p>}
      {!requests.length && <p>No service requests yet.</p>}
      {requests.map(request => <article key={request.id} className="rounded-xl border bg-white p-4">
        <h2 className="font-bold">{(request.details as RequestDetails).serviceTitle ?? request.service.title}</h2>
        <p className="break-all text-sm text-slate-600">{serviceRequestReference(request.id)}</p>
        <p className="text-sm">{request.status === 'DRAFT' ? 'Draft' : 'Submitted for review'}</p>
        {request.attachments.map(file => <a key={file.id} className="mt-1 block break-all text-sm underline"
          href={'/api/service-request-attachments/' + file.id}>{file.filename}</a>)}
        {request.status === 'DRAFT' && request.service.available && <Link className="mt-2 inline-block text-sm font-semibold underline"
          href={'/client/service-requests?draft=' + request.id}>Resume draft</Link>}
      </article>)}
    </>}
  </div>
}
