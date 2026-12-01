import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import PageHeader from '@/components/admin/PageHeader'
import { WalletIcon } from '@/components/admin/icons'
import { getSessionUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { hasSikatPayLiveReadAccess, orderAmountCentavos, readSikatPayLiveCredit } from '@/lib/sikatpay-test'
import { SIKATPAY_LIVE_PENDING } from '@/lib/sikatpay-test-status'

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })
const paymentDate = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' })
const syncLimit = 50
const payoutMinimum = 500
const holdingPeriodDays = 3
const holdingPeriodMs = holdingPeriodDays * 24 * 60 * 60 * 1000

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

    return [
      ...orders.flatMap(order => order.sikatPayPaymentId ? [{
        id: order.id, createdAt: order.createdAt, paymentId: order.sikatPayPaymentId, amount: orderAmountCentavos(order),
      }] : []),
      ...checkouts.flatMap(checkout => checkout.paymentId && !linkedIds.has(checkout.id) ? [{
        ...checkout, paymentId: checkout.paymentId, checkoutOnly: true,
      }] : []),
    ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, syncLimit)
  }, { isolationLevel: 'RepeatableRead' }) : []
  const results = await Promise.allSettled(candidates.map(readSikatPayLiveCredit))
  const credits = results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : [])
    .sort((a, b) => b.paidAt.getTime() - a.paidAt.getTime())
  const syncFailures = results.filter(result => result.status === 'rejected').length

  const netCollections = credits.reduce((sum, credit) => sum + credit.netAmount, 0)
  const holdingCutoff = Date.now() - holdingPeriodMs
  const creditsPastHold = credits
    .filter(credit => credit.paidAt.getTime() <= holdingCutoff)
    .reduce((sum, credit) => sum + credit.netAmount, 0)
  const creditsOnHold = netCollections - creditsPastHold
  const hasSyncedAmounts = canSync && (credits.length > 0 || (candidates.length > 0 && syncFailures === 0))

  return (
    <div className="space-y-6">
      <PageHeader
        title="E-Wallet"
        subtitle="Verified live SikatPay order payments"
        icon={<WalletIcon className="h-5 w-5" />}
        actions={
          <form action="/admin/e-wallet" method="get">
            <button type="submit" className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50">
              Refresh from SikatPay
            </button>
          </form>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-600">Net earned from SikatPay orders</h2>
          <p className="mt-2 text-3xl font-black text-slate-950">
            {hasSyncedAmounts ? peso.format(netCollections / 100) : 'Unavailable'}
          </p>
          <p className="mt-2 text-sm text-slate-600">
            After SikatPay fees, across {credits.length} verified payments from up to {syncLimit} recent orders and checkouts.
          </p>
          {!canSync && <p role="status" className="mt-2 text-sm text-amber-800">Live SikatPay credentials are required to sync.</p>}
          {syncFailures > 0 && <p role="status" className="mt-2 text-sm text-amber-800">Could not verify {syncFailures} payments. Reload to retry.</p>}
        </section>
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-amber-900">On hold</h2>
          <p className="mt-2 text-3xl font-black text-slate-950">
            {hasSyncedAmounts ? peso.format(creditsOnHold / 100) : 'Unavailable'}
          </p>
          <p className="mt-2 text-sm text-slate-700">
            Net credits from verified Elettro payments within the {holdingPeriodDays}-day hold.
            See SikatPay for the merchant account’s exact on-hold balance.
          </p>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-600">Available for payout</h2>
          <p className="mt-2 text-xl font-black text-slate-950">Check in SikatPay</p>
          <p className="mt-2 text-sm text-slate-600">
            The SikatPay dashboard shows the current withdrawable balance.
          </p>
          <p className="mt-3 text-sm text-slate-700">
            <span className="font-semibold">Verified credits past the {holdingPeriodDays}-day hold</span>
            {' · '}{hasSyncedAmounts ? peso.format(creditsPastHold / 100) : 'Unavailable'}
          </p>
          <p className="mb-3 mt-1 text-sm text-slate-600">
            This subtotal is before payouts and other balance adjustments. The payout threshold is {peso.format(payoutMinimum)} in available funds.
          </p>
          <a
            href="https://payment.sikatpinoy.net/login"
            className="inline-flex rounded-xl bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Open SikatPay merchant dashboard
          </a>
        </section>
      </div>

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
                  ? 'Elettro has no eligible orders or checkouts linked to a SikatPay payment.'
                  : 'SikatPay returned no live paid credits for the linked orders and checkouts.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-700">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-5 py-3">Order</th>
                  <th scope="col" className="px-5 py-3">Paid on</th>
                  <th scope="col" className="px-5 py-3 text-right">Net credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {credits.map(credit => (
                  <tr key={credit.id}>
                    <td className="whitespace-nowrap px-5 py-3">
                      <span className="font-semibold">ORD-{credit.id.slice(0, 8).toUpperCase()}</span>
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
