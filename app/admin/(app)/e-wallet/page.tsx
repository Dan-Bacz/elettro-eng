import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import PageHeader from '@/components/admin/PageHeader'
import { WalletIcon } from '@/components/admin/icons'
import { getSessionUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { hasSikatPayLiveReadAccess, orderAmountCentavos, readSikatPayLiveCredit } from '@/lib/sikatpay-test'
import { SIKATPAY_LIVE_PENDING } from '@/lib/sikatpay-test-status'
import { SITE_VISIT_FEE_CENTAVOS, siteVisitPaymentReferences } from '@/lib/sikatpay-site-visit'

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })
const paymentDate = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' })
const syncLimit = 50

export default async function AdminEWalletPage() {
  const user = await getSessionUser((await cookies()).get('token')?.value)
  if (user?.role !== 'ADMIN' || user.status !== 'ACTIVE') redirect('/admin/login')

  const canSync = hasSikatPayLiveReadAccess()
  const candidates = canSync ? await prisma.$transaction(async tx => {
    const orders = await tx.order.findMany({
      where: {
        paymentMethod: 'GCASH',
        paymentStatus: { in: ['PAID', SIKATPAY_LIVE_PENDING] },
        status: { not: 'CANCELLED' },
        sikatPayPaymentId: { not: null },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: syncLimit,
      select: { id: true, total: true, shipping: true, sikatPayPaymentId: true, createdAt: true },
    })
    const checkouts = await tx.sikatPayCheckout.findMany({
      where: { state: 'PENDING', paymentId: { not: null } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: syncLimit,
      select: { id: true, amount: true, paymentId: true, createdAt: true },
    })
    const linkedOrders = checkouts.length ? await tx.order.findMany({
      where: { id: { in: checkouts.map(checkout => checkout.id) } },
      select: { id: true },
    }) : []
    const linkedIds = new Set(linkedOrders.map(order => order.id))
    const visits = await tx.siteVisit.findMany({
      where: { feeSikatPayRequired: true, feeVerifiedAt: { not: null }, feeSikatPayPaymentId: { not: null } },
      orderBy: [{ feeVerifiedAt: 'desc' }, { bookingId: 'desc' }],
      take: syncLimit,
      select: { bookingId: true, feeVerifiedAt: true, feeSikatPayPaymentId: true, feeCheckoutAttempt: true },
    })

    return [
      ...orders.flatMap(order => order.sikatPayPaymentId ? [{
        id: order.id, createdAt: order.createdAt, paymentId: order.sikatPayPaymentId, amount: orderAmountCentavos(order),
      }] : []),
      ...checkouts.flatMap(checkout => checkout.paymentId && !linkedIds.has(checkout.id) ? [{
        ...checkout, paymentId: checkout.paymentId, checkoutOnly: true,
      }] : []),
      ...visits.flatMap(visit => visit.feeSikatPayPaymentId && visit.feeVerifiedAt ? [{
        id: visit.bookingId,
        createdAt: visit.feeVerifiedAt,
        paymentId: visit.feeSikatPayPaymentId,
        amount: SITE_VISIT_FEE_CENTAVOS,
        siteVisitReferences: siteVisitPaymentReferences(visit.bookingId, visit.feeCheckoutAttempt),
      }] : []),
    ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, syncLimit)
  }, { isolationLevel: 'RepeatableRead' }) : []
  const results = await Promise.allSettled(candidates.map(readSikatPayLiveCredit))
  const credits = results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : [])
    .sort((a, b) => b.paidAt.getTime() - a.paidAt.getTime())
  const syncFailures = results.filter(result => result.status === 'rejected').length

  const netCollections = credits.reduce((sum, credit) => sum + credit.netAmount, 0)
  const hasSyncedAmounts = canSync && (credits.length > 0 || syncFailures === 0)

  return (
    <div className="space-y-6">
      <PageHeader
        title="E-Wallet"
        subtitle="Verified live SikatPay payments for orders and site visits"
        icon={<WalletIcon className="h-5 w-5" />}
        actions={
          <form action="/admin/e-wallet" method="get">
            <button type="submit" className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50">
              Refresh from SikatPay
            </button>
          </form>
        }
      />

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-600">Net earned</h2>
          <p className="mt-2 text-3xl font-black text-slate-950">
            {hasSyncedAmounts ? peso.format(netCollections / 100) : 'Unavailable'}
          </p>
          <p className="mt-2 text-sm text-slate-600">
            After SikatPay fees, across {credits.length} verified payments from up to {syncLimit} recent orders, checkouts, and site visits.
          </p>
          {!canSync && <p role="status" className="mt-2 text-sm text-amber-800">Live SikatPay credentials are required to sync.</p>}
          {syncFailures > 0 && <p role="status" className="mt-2 text-sm text-amber-800">Could not verify {syncFailures} payments. Reload to retry.</p>}
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-bold text-slate-950">Verified SikatPay transactions</h2>
        </div>
        {credits.length === 0 ? (
          <p className="px-5 py-6 text-sm text-slate-600">
            {!canSync
              ? 'Live payment sync is unavailable.'
              : syncFailures > 0
                ? 'SikatPay did not verify all linked payments. Refresh to retry.'
                : candidates.length === 0
                  ? 'Elettro has no eligible orders or site visits linked to a SikatPay payment.'
                  : 'SikatPay returned no live paid credits for the linked transactions.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-700">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-5 py-3">Reference</th>
                  <th scope="col" className="px-5 py-3">Paid on</th>
                  <th scope="col" className="px-5 py-3 text-right">Net credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {credits.map(credit => (
                  <tr key={(credit.siteVisit ? 'visit-' : 'order-') + credit.id}>
                    <td className="whitespace-nowrap px-5 py-3">
                      <span className="font-semibold">{credit.siteVisit ? 'ELT' : 'ORD'}-{credit.id.replaceAll('-', '').slice(0, 8).toUpperCase()}</span>
                      {credit.siteVisit && <p className="text-xs text-slate-600">Site-visit convenience fee</p>}
                      {credit.awaitingOrder && <p className="text-xs text-slate-600">Order confirmation pending</p>}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">{paymentDate.format(credit.paidAt)}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-right tabular-nums">{peso.format(credit.netAmount / 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
