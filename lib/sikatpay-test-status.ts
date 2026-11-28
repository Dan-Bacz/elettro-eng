export const SIKATPAY_TEST_PENDING = 'TEST_PENDING'
export const SIKATPAY_TEST_PAID = 'TEST_PAID'
export const SIKATPAY_LIVE_PENDING = 'SIKATPAY_PENDING'
export const SIKATPAY_CANCEL_REQUESTED = 'SIKATPAY_CANCEL_REQUESTED'
export const SIKATPAY_CANCELLED = 'SIKATPAY_CANCELLED'
export const SIKATPAY_CANCELLED_PAID = 'SIKATPAY_CANCELLED_PAID'
export const SIKATPAY_CANCELLED_STATUSES = [SIKATPAY_CANCEL_REQUESTED, SIKATPAY_CANCELLED, SIKATPAY_CANCELLED_PAID]
export const SIKATPAY_UNPLACED_STATUSES = [SIKATPAY_LIVE_PENDING, ...SIKATPAY_CANCELLED_STATUSES]
export const SIKATPAY_LIVE_ORDER_STATUSES = ['PENDING', 'APPROVED'] as const

export function sikatPayCancellationMessage(result: string) {
  if (result === 'cancelled') return 'Checkout cancelled. Your items are back in the cart.'
  if (result === 'paid') return 'SikatPay already confirmed this payment. The order is still active.'
  if (result === 'refund-review') return 'The order was cancelled, but SikatPay reported a payment. Contact Elettro about the refund.'
  return 'Checkout cancelled. Your items are back in the cart.'
}

export function isSikatPayTestOrder(status: string) {
  return status === SIKATPAY_TEST_PENDING || status === SIKATPAY_TEST_PAID
}
