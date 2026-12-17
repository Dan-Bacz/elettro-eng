import { PrismaClient } from '@prisma/client'
import { uploadToCloudinary } from '../../../lib/cloudinary'
import { sendBookingSubmittedNotification } from '../../../lib/email'
import { sendTextbeeSms, BOOKING_SUBMITTED_SMS_MESSAGE } from '../../../lib/textbee'
import { requireVerifiedClient } from '../../../lib/client-auth'
import { parseManilaVisitTime } from '@/lib/site-visit'
import { createSiteVisitCheckout } from '@/lib/sikatpay-site-visit'
import { canStartSikatPayLive } from '@/lib/sikatpay-test'

const prisma = new PrismaClient()

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '12mb',
    },
  },
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const {
    service,
    preferredDate,
    preferredTime,
    preferredProjectStartDate,
    province,
    cityMunicipality,
    barangay,
    fullAddress,
    projectLocation,
    bookingQuestions,
    description,
    buildingType,
    installations,
    offerings,
    attachment,
    bookingMode = 'site-visit',
    clientMaterials,
    hasMaterials: materialChoice,
    workItems,
  } = req.body || {}

  if (bookingMode !== 'site-visit' && bookingMode !== 'direct') {
    return res.status(400).json({ error: 'Choose a booking type.' })
  }
  const direct = bookingMode === 'direct'
  const scope = typeof description === 'string' ? description.trim() : ''
  const materials = typeof clientMaterials === 'string' ? clientMaterials.trim() : ''
  const hasMaterials = materialChoice === undefined && materials ? true : materialChoice
  const directWorkItems: string[] = Array.isArray(workItems)
    ? workItems.map((item: unknown) => typeof item === 'string' ? item.trim() : '')
    : []
  if (direct && (!directWorkItems.length || directWorkItems.length > 50 ||
    directWorkItems.some(item => !item || item.length > 300 || /[\r\n]/.test(item)) ||
    new Set(directWorkItems).size !== directWorkItems.length)) {
    return res.status(400).json({ error: 'Add 1 to 50 distinct work items, with up to 300 characters per item.' })
  }
  if (direct && (!scope || scope.length > 3000)) {
    return res.status(400).json({ error: 'Enter the project scope in up to 3,000 characters.' })
  }
  if (direct && typeof hasMaterials !== 'boolean') {
    return res.status(400).json({ error: 'Choose whether you already have materials.' })
  }
  if (direct && hasMaterials && (!materials || materials.length > 3000)) {
    return res.status(400).json({ error: 'List the materials you already have in up to 3,000 characters.' })
  }

  if (!service || !String(service).trim()) {
    return res.status(400).json({ error: 'Please select a service' })
  }

  const cleanDate = String(preferredDate || '').trim()
  const cleanTime = String(preferredTime || '').trim()
  const requestedAt = parseManilaVisitTime(cleanDate, cleanTime)
  if (!requestedAt || requestedAt.getTime() <= Date.now()) return res.status(400).json({ error: 'Choose a future date and time in Philippine time.' })
  const bookingDay = new Date(`${cleanDate}T00:00:00.000Z`)
  const projectStart = typeof preferredProjectStartDate === 'string' ? preferredProjectStartDate.trim() : ''
  if (!direct && preferredProjectStartDate != null && typeof preferredProjectStartDate !== 'string') {
    return res.status(400).json({ error: 'Choose a valid preferred project start date.' })
  }
  if (!direct && projectStart && (!parseManilaVisitTime(projectStart, '06:00') || projectStart < cleanDate)) {
    return res.status(400).json({ error: 'Choose a preferred project start date on or after your requested site visit.' })
  }
  const [hour, minute] = cleanTime.split(':').map(Number)
  if (bookingDay.getUTCDay() === 0) return res.status(400).json({ error: 'Bookings are unavailable every Sunday.' })
  if (hour < 6 || hour > 18 || (hour === 18 && minute > 0)) return res.status(400).json({ error: 'Bookings are available from 6:00 AM to 6:00 PM.' })

  try {
    const client = await requireVerifiedClient(req, res)
    if (!client) return
    const blackout = await prisma.bookingBlackoutDate.findUnique({ where: { date: bookingDay }, select: { reason: true } })
    if (blackout) return res.status(400).json({ error: blackout.reason || 'This date is fully booked. Please choose another date.' })

    if (!direct && !canStartSikatPayLive()) {
      return res.status(503).json({ error: 'SikatPay checkout for site visits is unavailable. Contact Elettro for help.' })
    }

    const cleanName = client.name
    const cleanEmail = client.email
    const phone = client.phone

    // Optional project photo -> Cloudinary
    let attachmentUrl: string | null = null
    const rawAttachment = attachment ? String(attachment).trim() : ''
    if (rawAttachment && rawAttachment.startsWith('data:')) {
      const uploaded = await uploadToCloudinary(rawAttachment, 'elettro-bookings')
      if (uploaded) attachmentUrl = uploaded.secure_url
    }

    const title = String(service).trim()
    const locationParts = [province, cityMunicipality, barangay, fullAddress]
      .map((value) => String(value || '').trim())
      .filter(Boolean)
    const cleanProjectLocation = locationParts.length
      ? locationParts.join(', ')
      : String(projectLocation || '').trim()

    if (!cleanProjectLocation || (direct && locationParts.length !== 4)) {
      return res.status(400).json({ error: 'Please provide the complete Mindanao booking address.' })
    }

    const cleanQuestions = Array.isArray(bookingQuestions)
      ? bookingQuestions
        .map((item: any) => ({
          offering: String(item?.offering || '').trim(),
          question: String(item?.question || '').trim(),
          answer: String(item?.answer || '').trim(),
        }))
        .filter((item: { offering: string; question: string; answer: string }) => item.question && item.answer)
      : []

    const selectedOffers = Array.isArray(offerings) && offerings.length
      ? offerings.map((i: string) => String(i).trim()).filter(Boolean)
      : Array.isArray(installations) && installations.length
        ? installations.map((i: string) => String(i).trim()).filter(Boolean)
        : []
    if (direct && (!selectedOffers.length || selectedOffers.length > 30 || selectedOffers.some((name: string) => name.length > 300) ||
      new Set(selectedOffers).size !== selectedOffers.length)) {
      return res.status(400).json({ error: 'Choose 1 to 30 distinct service offerings.' })
    }

    const details = [
      cleanName ? `Client name: ${cleanName}` : '',
      cleanEmail ? `Client email: ${cleanEmail}` : '',
      phone ? `Client phone: ${String(phone).trim()}` : '',
      direct ? 'Booking type: Direct service' : '',
      selectedOffers.length ? `Selected offerings: ${selectedOffers.join(', ')}` : '',
      buildingType ? `Building type: ${String(buildingType).trim()}` : '',
      `Location: ${cleanProjectLocation}`,
      preferredDate ? `Preferred date: ${String(preferredDate).trim()}` : '',
      preferredTime ? `Preferred time: ${String(preferredTime).trim()}` : '',
      cleanQuestions.length ? `Booking questions:\n${cleanQuestions.map((item: { offering: string; question: string; answer: string }) => `- ${item.offering}: ${item.question}\n  Answer: ${item.answer}`).join('\n')}` : '',
      direct ? `Project scope:\n${scope}\nClient-supplied materials:\n${hasMaterials ? materials : 'None'}` : scope,
      attachmentUrl ? `Attachment: ${attachmentUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n')

    if (!direct) {
      const checkoutUrl = await createSiteVisitCheckout(client.id, {
        title, description: details, requestedAt: requestedAt.toISOString(), preferredProjectStartDate: projectStart || undefined,
      })
      return res.status(200).json({ checkoutUrl })
    }

    const booking = await prisma.$transaction(async (tx) => {
      const created = await tx.booking.create({
        data: {
          clientId: client.id,
          title,
          description: details || null,
          status: 'PENDING',
          requestedWorkAt: requestedAt,
          directWorkItems,
        },
      })

      const reference = `ELT-${created.id.replace(/-/g, '').slice(0, 8).toUpperCase()}`

      await tx.notification.create({
        data: {
          userId: client.id,
          type: 'BOOKING',
          title: 'Service Booking Submitted',
          message: `Your booking ${reference} was received and is under review.`,
          link: `/client/dashboard#booking-${created.id}`,
        },
      })

      return created
    })

    const reference = `ELT-${booking.id.replace(/-/g, '').slice(0, 8).toUpperCase()}`

    // Notify the client by email (non-blocking failure)
    void sendBookingSubmittedNotification({
      name: cleanName,
      email: cleanEmail,
      service: title,
      reference,
      buildingType: buildingType ? String(buildingType).trim() : undefined,
      offerings: selectedOffers,
      preferredDate: cleanDate,
      preferredTime: cleanTime,
      address: cleanProjectLocation,
    })

    // Await the gateway request so serverless execution cannot end before TextBee receives it.
    const smsResult = await sendTextbeeSms(phone ? String(phone).trim() : null, BOOKING_SUBMITTED_SMS_MESSAGE)
    if (!smsResult.ok) console.error('Booking submission SMS failed', { phone: smsResult.phone, error: smsResult.error })

    return res.status(201).json({
      ok: true,
      id: booking.id,
      reference,
      message: `Booking submitted successfully. Your reference number is ${reference}.`,
    })
  } catch (error: any) {
    console.error('Public booking API error', error)
    return res.status(500).json({ error: error?.message || 'Failed to submit booking' })
  }
}
