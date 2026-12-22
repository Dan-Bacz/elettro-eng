export const PROJECT_PAYMENT_METHODS = {
  CASH: 'Cash',
  GCASH: 'GCash',
  BANK_TRANSFER: 'Bank transfer',
  CHEQUE: 'Cheque',
} as const

export type ProjectPaymentMethod = keyof typeof PROJECT_PAYMENT_METHODS
export type ProjectPaymentType = 'PARTIAL' | 'FULL'
export type ProjectPaymentStatus = 'PENDING' | 'RECEIVED'

export const MAX_PROJECT_PAYMENT_PHP = 10_000_000

export type ProjectPaymentRecord = {
  id: string
  amount: number
  type: ProjectPaymentType
  method: ProjectPaymentMethod
  reference: string | null
  note: string | null
  status: ProjectPaymentStatus
  receivedAt: string | null
  createdAt: string
  technician: { id: string; name: string }
  client: { id: string; name: string }
}

export type ProjectPaymentSummary = {
  projectId: string | null
  budget: number | null
  projectStatus: string
  technicians: { id: string; name: string }[]
  payments: ProjectPaymentRecord[]
  totals: { recorded: number; received: number; pending: number; balance: number | null }
  fullyPaid: boolean
}

export function toCents(value: number) {
  return Math.round(value * 100)
}

export function isProjectPaymentMethod(value: unknown): value is ProjectPaymentMethod {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PROJECT_PAYMENT_METHODS, value)
}
