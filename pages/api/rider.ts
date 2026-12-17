import { PrismaClient, DeliveryStatus, OrderStatus } from '@prisma/client'
import type { NextApiRequest, NextApiResponse } from 'next'
import { getSessionUser, getTokenFromRequest } from '../../lib/auth'
import { uploadToCloudinary } from '../../lib/cloudinary'
import { isProfilePhotoDataUrl } from '../../lib/profile-photo-data'
import { formatDeliveryTime, riderDeliveryLabel, riderDeliveryNeedsReason, riderDeliveryTransitions } from '../../lib/rider-delivery-status'
import { sendTextbeeSms } from '../../lib/textbee'

const prisma = new PrismaClient()

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '12mb',
    },
    responseLimit: '12mb',
  },
}

function withOrderDetails(order: any) {
  const reference = `ORD-${order.id.replace(/-/g, '').slice(0, 8).toUpperCase()}`
  return {
    ...order,
    reference,
    trackingNumber: order.trackingNumber || `ELE-DLV-${new Date(order.createdAt).getFullYear()}-${order.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`,
    deliveryStatus: order.deliveryStatus || 'AWAITING_ASSIGNMENT',
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const token = getTokenFromRequest(req)
  if (!token) return res.status(401).json({ error: 'Authentication required' })

  const user = await getSessionUser(token)
  if (!user || user.status !== 'ACTIVE') return res.status(401).json({ error: 'Invalid or inactive session' })

  if (user.role !== 'RIDER') {
    return res.status(403).json({ error: 'Forbidden: Rider access only' })
  }

  // GET: Load assigned deliveries for authenticated rider
  if (req.method === 'GET') {
    try {
      const orders = await prisma.order.findMany({
        where: { riderId: user.id, fulfillmentMethod: 'DELIVERY' },
        orderBy: { updatedAt: 'desc' },
        include: {
          items: {
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              name: true,
              quantity: true,
              unit: true,
              unitPrice: true,
            },
          },
          proofOfDelivery: true,
          deliveryHistories: {
            orderBy: { createdAt: 'desc' },
            ...(req.query.view === 'reports' ? {} : { take: 10 }),
          },
        },
      })

      const detailedOrders = orders.map(withOrderDetails)

      // Calculate statistics
      const today = new Date()
      today.setHours(0, 0, 0, 0)

      let todayCount = 0
      let pendingCount = 0
      let inTransitCount = 0
      let completedCount = 0
      let failedCount = 0

      for (const ord of detailedOrders) {
        const isToday = new Date(ord.updatedAt) >= today
        const status = ord.deliveryStatus

        if (isToday) todayCount++
        if (['ASSIGNED', 'PICKED_UP', 'RESCHEDULED', 'PREPARING_DISPATCH'].includes(status)) pendingCount++
        if (['PICKED_UP', 'OUT_FOR_DELIVERY', 'IN_TRANSIT'].includes(status)) inTransitCount++
        if (status === 'DELIVERED') completedCount++
        if (['DELIVERY_FAILED', 'CANCELLED', 'RETURNED'].includes(status)) failedCount++
      }

      return res.status(200).json({
        ok: true,
        rider: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          available: user.available !== false,
        },
        orders: detailedOrders,
        stats: {
          today: todayCount,
          pending: pendingCount,
          inTransit: inTransitCount,
          completed: completedCount,
          failed: failedCount,
        },
      })
    } catch (error: any) {
      console.error('Rider GET error:', error)
      return res.status(500).json({ error: error.message || 'Failed to fetch deliveries' })
    }
  }

  // PATCH: Update delivery status after Sales assigns the rider.
  if (req.method === 'PATCH') {
    const { orderId, status, reason, notes, expectedArrivalAt } = req.body || {}
    const hasSchedule = expectedArrivalAt !== undefined
    const scheduled = typeof expectedArrivalAt === 'string' ? new Date(expectedArrivalAt) : null

    if (typeof req.body?.available === 'boolean') {
      const updatedRider = await prisma.user.update({ where: { id: user.id }, data: { available: req.body.available }, select: { id: true, available: true } })
      return res.status(200).json({ ok: true, available: updatedRider.available })
    }

    if (!orderId || (!status && !hasSchedule)) {
      return res.status(400).json({ error: 'Choose a delivery status or set an expected arrival time.' })
    }
    if (hasSchedule && (!scheduled || !Number.isFinite(scheduled.getTime()) ||
        scheduled.toISOString() !== expectedArrivalAt || scheduled.getTime() <= Date.now())) {
      return res.status(400).json({ error: 'Enter a future expected arrival date and time.' })
    }

    if (status === 'DELIVERED') {
      return res.status(400).json({
        error: 'Orders can only be marked DELIVERED by uploading a photo proof of delivery via POST.',
      })
    }

    try {
      const order = await prisma.order.findUnique({
        where: { id: String(orderId) },
        include: { items: true, client: { select: { phone: true } } },
      })

      if (!order) return res.status(404).json({ error: 'Order not found' })

      if (order.fulfillmentMethod !== 'DELIVERY' || order.riderId !== user.id) {
        return res.status(403).json({ error: 'Forbidden: You are not assigned to this delivery' })
      }
      if (order.paymentMethod === 'GCASH' && order.paymentStatus !== 'PAID') {
        return res.status(409).json({ error: 'Confirm GCash payment before proceeding with delivery.' })
      }
      if ([OrderStatus.CANCELLED, OrderStatus.COMPLETED, OrderStatus.DELIVERED].some(status => status === order.status)) {
        return res.status(409).json({ error: 'This order is closed.' })
      }

      const currentDeliveryStatus = order.deliveryStatus || DeliveryStatus.ASSIGNED
      const allowedNext = riderDeliveryTransitions[currentDeliveryStatus] || []

      if (status && !allowedNext.includes(status)) {
        return res.status(409).json({
          error: `Cannot transition delivery from ${currentDeliveryStatus} to ${status}`,
        })
      }
      if (hasSchedule && (!['ASSIGNED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'PREPARING_DISPATCH', 'IN_TRANSIT', 'DELIVERY_FAILED'].includes(currentDeliveryStatus) ||
          (status && !['PICKED_UP', 'OUT_FOR_DELIVERY', 'PREPARING_DISPATCH', 'IN_TRANSIT'].includes(status)))) {
        return res.status(409).json({ error: 'Expected arrival can only be scheduled for an active delivery.' })
      }

      if (riderDeliveryNeedsReason(String(status)) && (!reason || !String(reason).trim())) {
        return res.status(400).json({ error: 'A specific reason is required for failed delivery, cancellation, or return.' })
      }

      const trackingNumber = order.trackingNumber || `ELE-DLV-${new Date(order.createdAt).getFullYear()}-${order.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`
      const nextStatus = (status || currentDeliveryStatus) as DeliveryStatus
      const scheduleChanged = scheduled && scheduled.getTime() !== order.expectedArrivalAt?.getTime()
      if (!status && !scheduleChanged) return res.status(200).json({ ok: true, order: withOrderDetails(order) })
      const scheduleMessage = scheduleChanged ? `Expected arrival: ${formatDeliveryTime(scheduled)}.` : ''
      const statusMessage = status ? `Delivery status: ${riderDeliveryLabel(nextStatus)}.` : ''

      const updated = await prisma.$transaction(async (tx) => {
        const ord = await tx.order.update({
          where: { id: order.id, riderId: user.id, deliveryStatus: currentDeliveryStatus, updatedAt: order.updatedAt },
          data: {
            deliveryStatus: nextStatus,
            trackingNumber,
            ...(scheduleChanged ? { expectedArrivalAt: scheduled } : {}),
            deliveryFailedReason: reason ? String(reason).trim() : order.deliveryFailedReason,
            status: status === DeliveryStatus.OUT_FOR_DELIVERY || status === DeliveryStatus.IN_TRANSIT
              ? OrderStatus.SHIPPED
              : order.status,
            updatedAt: new Date(),
          },
        })

        await tx.deliveryHistory.create({
          data: {
            orderId: order.id,
            trackingNumber,
            status: nextStatus,
            actorId: user.id,
            actorRole: 'RIDER',
            notes: [scheduleMessage, reason, notes].filter(Boolean).join(' · ') || null,
          },
        })

        const staff = await tx.user.findMany({
          where: { role: { in: ['SALES', 'ADMIN'] }, status: 'ACTIVE' },
          select: { id: true, role: true },
        })
        const reference = withOrderDetails(order).reference
        const message = [`Order ${reference}.`, statusMessage, scheduleMessage].filter(Boolean).join(' ')
        const title = scheduleChanged ? 'Expected Parcel Arrival Updated' : `Delivery ${riderDeliveryLabel(nextStatus)}`
        await tx.notification.createMany({
          data: [
            { userId: order.clientId, type: 'DELIVERY_UPDATE', title, message, link: `/client/dashboard#order-${order.id}` },
            ...staff.map(person => ({
              userId: person.id, type: 'DELIVERY_UPDATE', title,
              message: [message, reason ? `Reason: ${reason}` : ''].filter(Boolean).join(' '),
              link: person.role === 'ADMIN' ? '/admin/sales' : '/sales/orders',
            })),
          ],
        })

        return ord
      })

      if (status) {
        const smsMessage = [
          `Elettro Engineering: Order ${withOrderDetails(order).reference} is now ${riderDeliveryLabel(nextStatus)}.`,
          reason ? `Reason: ${String(reason).trim()}` : '',
        ].filter(Boolean).join(' ')
        const smsResult = await sendTextbeeSms(order.phone || order.client?.phone, smsMessage)
        if (!smsResult.ok) console.error('Delivery status SMS failed', { orderId: order.id, error: smsResult.error })
      }

      return res.status(200).json({ ok: true, order: withOrderDetails(updated) })
    } catch (error: any) {
      if (error.code === 'P2025') return res.status(409).json({ error: 'This delivery changed. Refresh and try again.' })
      console.error('Rider PATCH error:', error)
      return res.status(500).json({ error: error.message || 'Failed to update delivery status' })
    }
  }

  // POST: Photo Proof of Delivery submission and completion
  if (req.method === 'POST') {
    const { orderId, imageData, recipientName, notes } = req.body || {}

    if (!orderId || !isProfilePhotoDataUrl(imageData)) {
      return res.status(400).json({ error: 'Capture a valid proof-of-delivery selfie.' })
    }

    try {
      const order = await prisma.order.findUnique({
        where: { id: String(orderId) },
        include: { items: true, proofOfDelivery: true, client: { select: { phone: true } } },
      })

      if (!order) return res.status(404).json({ error: 'Order not found' })

      if (order.fulfillmentMethod !== 'DELIVERY' || order.riderId !== user.id) {
        return res.status(403).json({ error: 'Forbidden: You are not assigned to this delivery' })
      }

      if ((order.deliveryStatus !== DeliveryStatus.OUT_FOR_DELIVERY && order.deliveryStatus !== DeliveryStatus.IN_TRANSIT) || order.status === OrderStatus.CANCELLED) {
        return res.status(409).json({ error: 'Only an out-for-delivery delivery can be completed.' })
      }
      if (order.paymentMethod === 'GCASH' && order.paymentStatus !== 'PAID') {
        return res.status(409).json({ error: 'Confirm GCash payment before completing delivery.' })
      }

      // Upload photo proof to Cloudinary
      const uploadResult = await uploadToCloudinary(String(imageData).trim(), 'elettro-delivery-proof')
      if (!uploadResult || !uploadResult.secure_url) {
        return res.status(500).json({
          error: 'Failed to securely upload proof photograph to Cloudinary. Please try again.',
        })
      }

      const trackingNumber = order.trackingNumber || `ELE-DLV-${new Date(order.createdAt).getFullYear()}-${order.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`

      const result = await prisma.$transaction(async (tx) => {
        const arrivedAt = new Date()
        const updatedOrder = await tx.order.update({
          where: { id: order.id, riderId: user.id, deliveryStatus: order.deliveryStatus, updatedAt: order.updatedAt },
          data: {
            deliveryStatus: DeliveryStatus.DELIVERED,
            status: OrderStatus.DELIVERED,
            trackingNumber,
          },
        })
        // Create or update ProofOfDelivery
        const proof = await tx.proofOfDelivery.upsert({
          where: { orderId: order.id },
          create: {
            orderId: order.id,
            trackingNumber,
            riderId: user.id,
            imageUrl: uploadResult.secure_url,
            imagePublicId: uploadResult.public_id,
            notes: notes ? String(notes).trim() : null,
            recipientName: recipientName ? String(recipientName).trim() : order.clientName,
            deliveredAt: arrivedAt,
          },
          update: {
            imageUrl: uploadResult.secure_url,
            imagePublicId: uploadResult.public_id,
            riderId: user.id,
            trackingNumber,
            notes: notes ? String(notes).trim() : null,
            recipientName: recipientName ? String(recipientName).trim() : order.clientName,
            deliveredAt: arrivedAt,
          },
        })

        // Log DeliveryHistory
        await tx.deliveryHistory.create({
          data: {
            orderId: order.id,
            trackingNumber,
            status: DeliveryStatus.DELIVERED,
            actorId: user.id,
            actorRole: 'RIDER',
            notes: notes ? `Delivered with photo proof. Notes: ${notes}` : 'Delivered with photo proof.',
          },
        })

        // Notify client
        await tx.notification.create({
          data: {
            userId: order.clientId,
            type: 'ORDER_DELIVERED',
            title: 'Order Delivered',
            message: `Your order ${withOrderDetails(order).reference} has been delivered by rider ${user.name}.`,
            link: `/client/dashboard#order-${order.id}`,
          },
        }).catch(() => {})

        // Notify sales officers
        const salesWorkers = await tx.user.findMany({
          where: { role: { in: ['SALES', 'ADMIN'] }, status: 'ACTIVE' },
          select: { id: true, role: true },
        })

        if (salesWorkers.length) {
          await tx.notification.createMany({
            data: salesWorkers.map((sales) => ({
              userId: sales.id,
              type: 'DELIVERY_COMPLETED',
              title: 'Delivery Completed',
              message: `Order ${withOrderDetails(order).reference} was delivered by ${user.name}. Proof photo is available for review.`,
              link: sales.role === 'ADMIN' ? '/admin/sales' : '/sales/orders',
            })),
          }).catch(() => {})
        }

        return { order: updatedOrder, proof }
      })

      const smsResult = await sendTextbeeSms(
        order.phone || order.client?.phone,
        `Elettro Engineering: Order ${withOrderDetails(order).reference} is now Delivered.`,
      )
      if (!smsResult.ok) console.error('Delivery completion SMS failed', { orderId: order.id, error: smsResult.error })

      return res.status(200).json({
        ok: true,
        order: withOrderDetails(result.order),
        proof: result.proof,
      })
    } catch (error: any) {
      if (error.code === 'P2025') return res.status(409).json({ error: 'This delivery changed. Refresh and try again.' })
      console.error('Rider POST error:', error)
      return res.status(500).json({ error: error.message || 'Failed to complete delivery with proof' })
    }
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
