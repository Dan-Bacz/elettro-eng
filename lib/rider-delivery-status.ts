export const riderDeliveryTransitions: Record<string, readonly string[]> = {
  ASSIGNED: ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED', 'CANCELLED'],
  PICKED_UP: ['OUT_FOR_DELIVERY', 'DELIVERY_FAILED', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'RESCHEDULED', 'REFUSED_BY_CUSTOMER', 'RETURNED', 'DELIVERY_FAILED', 'CANCELLED'],
  DELIVERY_FAILED: ['PICKED_UP', 'OUT_FOR_DELIVERY', 'CANCELLED', 'RETURNED'],
  RESCHEDULED: ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED', 'CANCELLED'],
  REFUSED_BY_CUSTOMER: ['RETURNED', 'DELIVERY_FAILED', 'CANCELLED'],
  RETURNED: ['CANCELLED'],
}

export function riderDeliveryNeedsReason(status: string) {
  return ['DELIVERY_FAILED', 'CANCELLED', 'RESCHEDULED', 'REFUSED_BY_CUSTOMER', 'RETURNED'].includes(status)
}

export function formatDeliveryTime(value: string | Date) {
  return new Intl.DateTimeFormat('en-PH', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila',
  }).format(new Date(value)) + ' PHT'
}

export function riderDeliveryLabel(status: string) {
  const labels: Record<string, string> = {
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
  return labels[status] || status.replaceAll('_', ' ').toLowerCase().replace(/^./, first => first.toUpperCase())
}
