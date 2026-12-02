export function isAwaitingClientDecision(booking: { status: string; budget: number | null; reviewedAt: Date | null }) {
  return booking.status === 'PENDING' && booking.reviewedAt !== null && booking.budget != null && booking.budget > 0
}
