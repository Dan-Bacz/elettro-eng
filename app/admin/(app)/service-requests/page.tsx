import { prisma } from '@/lib/prisma'
import { requireServicePortalUser } from '@/lib/service-catalog'
import { serviceRequestLabels, serviceRequestReference, type RequestDetails, type ServiceField } from '@/lib/service-request-fields'

export default async function AdminServiceRequestsPage() {
  await requireServicePortalUser('ADMIN')
  const requests = await prisma.serviceRequest.findMany({
    where: { status: 'SUBMITTED' }, orderBy: { submittedAt: 'desc' },
    include: { service: { select: { title: true } }, attachments: { select: { id: true, filename: true } } },
  })
  return <div className="space-y-4">
    <h1 className="text-2xl font-black">Service Requests</h1>
    {!requests.length && <p>No submitted service requests.</p>}
    {requests.map(request => {
      const details = request.details as RequestDetails
      return <details key={request.id} id={request.id} className="rounded-xl border bg-white p-4">
        <summary className="cursor-pointer font-semibold">
          {details.serviceTitle ?? request.service.title} / {details.answers.name} / {serviceRequestReference(request.id)}
        </summary>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          {Object.entries(details.answers).filter(([, value]) => value).map(([key, value]) => <div key={key}>
            <dt className="font-semibold">{serviceRequestLabels[key as ServiceField]}</dt>
            <dd className="whitespace-pre-wrap break-words text-sm">{value}</dd>
          </div>)}
          {Object.entries(details.requirements).filter(([, value]) => value).map(([key, value]) => <div key={key}>
            <dt className="font-semibold">{key}</dt><dd className="whitespace-pre-wrap break-words text-sm">{value}</dd>
          </div>)}
        </dl>
        {request.attachments.map(file => <a key={file.id} className="mt-2 block break-all text-sm underline"
          href={'/api/service-request-attachments/' + file.id}>{file.filename}</a>)}
      </details>
    })}
  </div>
}
