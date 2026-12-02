export const SITE_VISIT_FEE_PHP = 50

export const gcashRecipient = {
  name: process.env.NEXT_PUBLIC_GCASH_ACCOUNT_NAME?.trim() || "",
  number: process.env.NEXT_PUBLIC_GCASH_ACCOUNT_NUMBER?.trim() || "",
}

export function normalizeSiteVisitPaymentReference(value: unknown) {
  const reference = typeof value === "string" ? value.trim().replace(/[\s-]+/g, "") : ""
  return /^\d{6,40}$/.test(reference) ? reference : null
}
