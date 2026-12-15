export const riderDeliveryTransitions: Record<string, readonly string[]> = {
  ASSIGNED: ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED', 'CANCELLED'],
  PICKED_UP: ['OUT_FOR_DELIVERY', 'RESCHEDULED', 'DELIVERY_FAILED', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'RESCHEDULED', 'REFUSED_BY_CUSTOMER', 'RETURNED', 'DELIVERY_FAILED', 'CANCELLED'],
  DELIVERY_FAILED: ['PICKED_UP', 'OUT_FOR_DELIVERY', 'CANCELLED', 'RETURNED'],
  RESCHEDULED: ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED', 'CANCELLED'],
  REFUSED_BY_CUSTOMER: ['RETURNED', 'DELIVERY_FAILED', 'CANCELLED'],
  RETURNED: ['CANCELLED'],
  // Keep existing records usable while they are migrated through the new labels.
  PREPARING_DISPATCH: ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED', 'CANCELLED'],
  IN_TRANSIT: ['DELIVERED', 'RESCHEDULED', 'REFUSED_BY_CUSTOMER', 'RETURNED', 'DELIVERY_FAILED', 'CANCELLED'],
}

export const riderDeliveryStatuses = [
  'ASSIGNED',
  'PICKED_UP',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'RESCHEDULED',
  'REFUSED_BY_CUSTOMER',
  'RETURNED',
  'DELIVERY_FAILED',
  'CANCELLED',
] as const

export function normalizeRiderDeliveryStatus(status: string | null | undefined) {
  if (status === 'IN_TRANSIT') return 'OUT_FOR_DELIVERY'
  if (status === 'PREPARING_DISPATCH') return 'ASSIGNED'
  return status || 'ASSIGNED'
}

export function riderDeliveryNeedsReason(status: string) {
  return status === 'DELIVERY_FAILED'
}

export function formatDeliveryTime(value: string | Date) {
  return new Intl.DateTimeFormat('en-PH', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila',
  }).format(new Date(value)) + ' PHT'
}

export function riderDeliveryLabel(status: string) {
  const labels: Record<string, string> = {
    AWAITING_ASSIGNMENT: 'Awaiting Rider',
    ASSIGNED: 'Assigned',
    PICKED_UP: 'Picked Up',
    OUT_FOR_DELIVERY: 'Out for Delivery',
    DELIVERED: 'Delivered',
    RESCHEDULED: 'Rescheduled',
    REFUSED_BY_CUSTOMER: 'Refused by Customer',
    RETURNED: 'Returned',
    DELIVERY_FAILED: 'Delivery Failed',
    CANCELLED: 'Cancelled',
  }
  const normalized = normalizeRiderDeliveryStatus(status)
  return labels[normalized] || normalized.replaceAll('_', ' ').toLowerCase().replace(/^./, first => first.toUpperCase())
}
