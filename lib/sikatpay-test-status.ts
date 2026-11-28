export const SIKATPAY_TEST_PENDING = 'TEST_PENDING'
export const SIKATPAY_TEST_PAID = 'TEST_PAID'
export const SIKATPAY_LIVE_PENDING = 'SIKATPAY_PENDING'
export const SIKATPAY_CANCEL_REQUESTED = 'SIKATPAY_CANCEL_REQUESTED'
export const SIKATPAY_CANCELLED = 'SIKATPAY_CANCELLED'
export const SIKATPAY_LIVE_ORDER_STATUSES = ['PENDING', 'APPROVED'] as const

export function sikatPayCancellationMessage(result: string) {
  if (result === 'cancelled') return 'Checkout cancelled. The order will not be processed.'
  if (result === 'paid') return 'SikatPay already confirmed this payment. The order is still active.'
  return 'Checkout stopped. The order is on hold until SikatPay confirms that the payment link has expired.'
}

export function isSikatPayTestOrder(status: string) {
  return status === SIKATPAY_TEST_PENDING || status === SIKATPAY_TEST_PAID
}
