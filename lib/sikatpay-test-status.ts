export const SIKATPAY_TEST_PENDING = 'TEST_PENDING'
export const SIKATPAY_TEST_PAID = 'TEST_PAID'
export const SIKATPAY_LIVE_PENDING = 'SIKATPAY_PENDING'
export const SIKATPAY_LIVE_ORDER_STATUSES = ['PENDING', 'APPROVED'] as const

export function isSikatPayTestOrder(status: string) {
  return status === SIKATPAY_TEST_PENDING || status === SIKATPAY_TEST_PAID
}
