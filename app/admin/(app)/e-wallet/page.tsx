import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import PageHeader from '@/components/admin/PageHeader'
import { WalletIcon } from '@/components/admin/icons'
import { getSessionUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { hasSikatPayLiveReadAccess, readSikatPayLiveCredit } from '@/lib/sikatpay-test'

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })
const paymentDate = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' })
const syncLimit = 50
const payoutMinimum = 500

export default async function AdminEWalletPage() {
  const user = await getSessionUser((await cookies()).get('token')?.value)
  if (user?.role !== 'ADMIN' || user.status !== 'ACTIVE') redirect('/admin/login')

  const canSync = hasSikatPayLiveReadAccess()
  const orders = canSync ? await prisma.order.findMany({
      where: {
        paymentMethod: 'GCASH',
        paymentStatus: 'PAID',
        status: { not: 'CANCELLED' },
        sikatPayPaymentId: { not: null },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: syncLimit,
      select: { id: true, total: true, shipping: true, sikatPayPaymentId: true },
    }) : []
  const results = await Promise.allSettled(orders.map(async order =>
    order.sikatPayPaymentId ? readSikatPayLiveCredit({ ...order, sikatPayPaymentId: order.sikatPayPaymentId }) : null,
  ))
  const credits = results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : [])
    .sort((a, b) => b.paidAt.getTime() - a.paidAt.getTime())
  const syncFailures = results.filter(result => result.status === 'rejected').length

  const netCollections = credits.reduce((sum, credit) => sum + credit.netAmount, 0)

  return (
    <div className="space-y-6">
      <PageHeader
        title="E-Wallet"
        subtitle="Verified live SikatPay order payments"
        icon={<WalletIcon className="h-5 w-5" />}
      />

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-600">Net SikatPay credits</h2>
          <p className="mt-2 text-3xl font-black text-slate-950">
            {canSync && (credits.length > 0 || syncFailures === 0) ? peso.format(netCollections / 100) : 'Unavailable'}
          </p>
          <p className="mt-2 text-sm text-slate-600">
            After SikatPay fees, across {credits.length} verified payments from up to {syncLimit} recent orders.
          </p>
          {!canSync && <p role="status" className="mt-2 text-sm text-amber-800">Live SikatPay credentials are required to sync.</p>}
          {syncFailures > 0 && <p role="status" className="mt-2 text-sm text-amber-800">Could not verify {syncFailures} payments. Reload to retry.</p>}
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-600">Available balance and GCash payouts</h2>
          <p className="my-3 text-sm text-slate-600">
            Funds become available 3 days after payment. The configured payout threshold is {peso.format(payoutMinimum)} in available funds.
            Check your current available balance and payout eligibility in SikatPay.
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
          <p className="px-5 py-6 text-sm text-slate-600">No verified live payments to show.</p>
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
                    <td className="whitespace-nowrap px-5 py-3 font-semibold">ORD-{credit.id.slice(0, 8).toUpperCase()}</td>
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
