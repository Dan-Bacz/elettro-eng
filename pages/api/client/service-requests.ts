import type { NextApiRequest, NextApiResponse } from 'next'
import { requireVerifiedClient } from '@/lib/client-auth'
import { prisma } from '@/lib/prisma'
import { maxServiceAttachments, maxServiceAttachmentBytes, requiredServiceFields, serviceAttachmentTypes, serviceRequestLabels, serviceRequestReference, type RequestDetails, type ServiceCatalogDetails, type ServiceField } from '@/lib/service-request-fields'

export const config = { api: { bodyParser: { sizeLimit: '4.4mb' } } }

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
const longFields = new Set(['description', 'outcome', 'additional', 'address'])

function parseAttachments(input: unknown) {
  if (!Array.isArray(input) || input.length > maxServiceAttachments) throw new Error('Attach up to three files.')
  return input.map(file => {
    if (typeof file?.id !== 'string' || !uuid.test(file.id) ||
        typeof file.filename !== 'string' || !file.filename.trim() || file.filename.length > 180 ||
        !serviceAttachmentTypes.includes(file.mediaType) || typeof file.base64 !== 'string' ||
        file.base64.length > 4 * Math.ceil(maxServiceAttachmentBytes / 3) || !/^[A-Za-z0-9+/]+={0,2}$/.test(file.base64)) {
      throw new Error('Use a JPEG, PNG or PDF up to 1 MB per file.')
    }
    const contents = Buffer.from(file.base64, 'base64')
    const signature = contents.subarray(0, 8).toString('hex')
    const correctType = file.mediaType === 'image/jpeg' ? signature.startsWith('ffd8ff') :
      file.mediaType === 'image/png' ? signature === '89504e470d0a1a0a' : signature.startsWith('255044462d')
    if (!correctType || contents.length > maxServiceAttachmentBytes) throw new Error('An attachment does not match its file type or exceeds 1 MB.')
    return { id: file.id, filename: file.filename.trim(), mediaType: file.mediaType as string, contents }
  })
}

function parseDetails(input: Partial<RequestDetails> | undefined): RequestDetails {
  const answers: RequestDetails['answers'] = {}
  for (const key of Object.keys(serviceRequestLabels) as ServiceField[]) {
    const value = input?.answers?.[key]
    if (typeof value === 'string') answers[key] = value.trim().slice(0, longFields.has(key) ? 4000 : 300)
  }
  const requirements = Object.fromEntries(Object.entries(input?.requirements ?? {})
    .filter(([key, value]) => key.length > 0 && key.length <= 300 && typeof value === 'string')
    .slice(0, 30)
    .map(([key, value]) => [key, value.trim().slice(0, 1500)]))
  return { answers, requirements, termsAcknowledged: input?.termsAcknowledged === true }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed.' })
  }
  const client = await requireVerifiedClient(req, res)
  if (!client) return
  const { id, slug, action, details: input, files = [], removed = [] } = req.body ?? {}
  if (typeof id !== 'string' || !uuid.test(id) || typeof slug !== 'string' || !/^[a-z0-9-]{1,80}$/.test(slug) ||
      (action !== 'save' && action !== 'submit')) return res.status(400).json({ error: 'Invalid service request.' })
  const details = parseDetails(input)
  const submitting = action === 'submit'
  let attachments: ReturnType<typeof parseAttachments>
  try {
    attachments = parseAttachments(files)
    if (new Set(attachments.map(file => file.id)).size !== attachments.length ||
        !Array.isArray(removed) || removed.length > maxServiceAttachments ||
        removed.some(value => typeof value !== 'string' || !uuid.test(value))) throw new Error('Invalid attachment list.')
  } catch (error) {
    return res.status(400).json({ error: (error as Error).message })
  }

  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const result = await prisma.$transaction(async tx => {
          const existing = await tx.serviceRequest.findUnique({ where: { id } })
          if (existing && (existing.clientId !== client.id || existing.serviceSlug !== slug)) {
            return { status: 404, error: 'Service request not found.' }
          }
          if (existing?.status === 'SUBMITTED') return { status: 200, reference: serviceRequestReference(id), submitted: true }
          const service = await tx.serviceCatalogEntry.findUnique({ where: { slug } })
          if (!service?.available) return { status: 409, error: 'This service is no longer accepting requests.' }
          const catalog = service.details as ServiceCatalogDetails
          if (submitting) {
            const missing = requiredServiceFields.find(field => !details.answers[field])
            if (missing) return { status: 400, error: serviceRequestLabels[missing] + ' is required.' }
            if (!(catalog.options ?? []).includes(details.answers.option ?? '') ||
                (catalog.propertyTypes?.length && !catalog.propertyTypes.includes(details.answers.propertyType ?? ''))) {
              return { status: 400, error: 'Select an available service option and supported property type.' }
            }
            const { email, budget, inspectionDate, inspectionTime, alternativeDate, completionDate, priority } = details.answers
            const validDate = (value?: string) => !value || (/^\d{4}-\d{2}-\d{2}$/.test(value) &&
              Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value)
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email ?? '') || (budget && !/^\d{1,12}(?:\.\d{1,2})?$/.test(budget)) ||
                !['Routine', 'Time-sensitive'].includes(priority ?? '') ||
                ![inspectionDate, alternativeDate, completionDate].every(validDate) ||
                Boolean(inspectionDate) !== Boolean(inspectionTime) ||
                (inspectionTime && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(inspectionTime))) {
              return { status: 400, error: 'Check the email, priority, estimated budget and preferred dates.' }
            }
            if (!details.termsAcknowledged || input?.acknowledgedTerms !== (catalog.terms ?? '')) {
              return { status: 400, error: 'Review and acknowledge the current service terms before submitting.' }
            }
          }
          const requirements = Object.fromEntries((catalog.requirements ?? []).map(label => [label, details.requirements[label] ?? '']))
          const savedDetails = {
            ...details,
            requirements,
            serviceTitle: service.title,
            acknowledgedTerms: submitting ? catalog.terms ?? '' : '',
          }
          const payload = {
            details: savedDetails,
            status: submitting ? 'SUBMITTED' as const : 'DRAFT' as const,
            submittedAt: submitting ? new Date() : null,
          }
          if (existing) await tx.serviceRequest.update({ where: { id }, data: payload })
          else await tx.serviceRequest.create({ data: { id, clientId: client.id, serviceSlug: slug, ...payload } })
          const previousFiles = await tx.serviceRequestAttachment.findMany({ where: { requestId: id }, select: { id: true } })
          const stored = new Set(previousFiles.filter(file => !removed.includes(file.id)).map(file => file.id))
          const newFiles = attachments.filter(file => !stored.has(file.id))
          if (stored.size + newFiles.length > maxServiceAttachments) throw new Error('ATTACHMENT_LIMIT')
          if (removed.length) await tx.serviceRequestAttachment.deleteMany({ where: { requestId: id, id: { in: removed } } })
          if (newFiles.length) await tx.serviceRequestAttachment.createMany({ data: newFiles.map(file => ({ ...file, requestId: id })) })
          const savedFiles = await tx.serviceRequestAttachment.findMany({ where: { requestId: id }, select: { id: true, filename: true } })

          if (submitting) {
            const admins = await tx.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true } })
            if (admins.length) await tx.notification.createMany({ data: admins.map(admin => ({
              userId: admin.id, type: 'BOOKING', title: 'New service request',
              message: service.title + ' request received.', link: '/admin/service-requests#' + id,
            })) })
          }
          return { status: existing ? 200 : 201, reference: serviceRequestReference(id), submitted: submitting, attachments: savedFiles }
        }, { isolationLevel: 'Serializable' })
        return res.status(result.status).json(result.error ? { error: result.error } : {
          reference: result.reference, submitted: result.submitted, attachments: result.attachments,
        })
      } catch (error) {
        if ((error as Error).message === 'ATTACHMENT_LIMIT') return res.status(400).json({ error: 'Attach up to three files.' })
        const code = (error as { code?: string }).code
        if (code !== 'P2034' && code !== 'P2002') throw error
        if (attempt === 2) return res.status(409).json({ error: 'This request changed during saving. Please try again.' })
      }
    }
  } catch {
    return res.status(500).json({ error: 'Could not save the service request.' })
  }
}
