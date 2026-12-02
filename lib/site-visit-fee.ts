export const SITE_VISIT_FEE_PHP = 20
export const LEGACY_SITE_VISIT_FEE_PHP = 50

// Older checkout code inserted a booking before the fee was paid.
export const visibleBookingFilter = {
  NOT: { siteVisit: { is: { feeSikatPayRequired: true, feeVerifiedAt: null } } },
}

export async function openSiteVisitCheckout(bookingId: string) {
  const response = await fetch("/api/client/site-visit-payment", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bookingId }),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || "Could not open SikatPay checkout.")
  if (!result.checkoutUrl) return false
  window.location.assign(result.checkoutUrl)
  return true
}
