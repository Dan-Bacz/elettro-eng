export const SIKATPAY_TEST_PENDING = 'TEST_PENDING'
export const SIKATPAY_TEST_PAID = 'TEST_PAID'
export const SIKATPAY_LIVE_PENDING = 'SIKATPAY_PENDING'

export function isSikatPayTestOrder(status: string) {
  return status === SIKATPAY_TEST_PENDING || status === SIKATPAY_TEST_PAID
}
