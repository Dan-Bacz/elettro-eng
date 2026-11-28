import type { Prisma } from '@prisma/client'
import { getSalesStock } from './sales-stock'

export type CheckoutPayload = {
  order: Omit<Prisma.OrderUncheckedCreateInput, 'items'>
  items: { inventoryItemId: string; name: string; unit: string; unitPrice: number; quantity: number }[]
}

export async function completeSikatPayCheckout(tx: Prisma.TransactionClient, id: string, paymentId: string, amount: number) {
  const draft = await tx.sikatPayCheckout.findUnique({ where: { id } })
  if (!draft || draft.amount !== amount || ['COMPLETED', 'REVIEW'].includes(draft.state)) return
  if (draft.paymentId !== paymentId) throw new Error('Payment has not been linked to this checkout.')

  const payload = draft.payload as unknown as CheckoutPayload
  const expired = draft.expiresAt.getTime() <= Date.now()
  const stock = expired && draft.state === 'PENDING' ? new Map((await getSalesStock(tx)).map(item => [item.id, item.availableQuantity])) : null
  const needsReview = draft.state === 'CANCELLED' || !!stock && payload.items.some(item => (stock.get(item.inventoryItemId) ?? 0) < item.quantity)
  const updated = await tx.sikatPayCheckout.updateMany({
    where: { id, state: draft.state, paymentId },
    data: { state: needsReview ? 'REVIEW' : 'COMPLETED' },
  })
  if (!updated.count) throw new Error('Checkout changed during payment confirmation.')

  const reference = `ORD-${id.replaceAll('-', '').slice(0, 8).toUpperCase()}`
  const staff = await tx.user.findMany({ where: { role: { in: ['ADMIN', 'SALES'] }, status: 'ACTIVE' }, select: { id: true, role: true } })
  if (!needsReview) {
    await tx.order.create({
      data: {
        ...payload.order, id, clientId: draft.clientId, paymentStatus: 'PAID', paymentReference: paymentId, sikatPayPaymentId: paymentId,
        items: { create: payload.items },
      },
    })
    await tx.notification.create({ data: {
      userId: draft.clientId, type: 'ORDER', title: 'Order placed and paid',
      message: `SikatPay confirmed payment for ${reference}. Your order was received.`, link: '/client/dashboard#orders',
    } })
  }
  if (staff.length) await tx.notification.createMany({ data: staff.map(user => ({
    userId: user.id, type: 'ORDER',
    title: needsReview ? 'SikatPay payment needs refund review' : 'New paid product order',
    message: needsReview
      ? `SikatPay reported payment ${paymentId} for checkout ${reference}, which could not be fulfilled. Review it for a refund.`
      : `SikatPay confirmed payment for ${reference}.`,
    link: user.role === 'SALES' ? '/sales/orders' : '/admin/sales/orders',
  })) })
}
