import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import PageHeader from '@/components/admin/PageHeader'
import { WalletIcon } from '@/components/admin/icons'
import { getSessionUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { orderAmountCentavos } from '@/lib/sikatpay-test'

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })
const orderDate = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' })
const paidOrders = { paymentMethod: 'GCASH', paymentStatus: 'PAID' }

export default async function AdminEWalletPage() {
  const user = await getSessionUser((await cookies()).get('token')?.value)
  if (user?.role !== 'ADMIN' || user.status !== 'ACTIVE') redirect('/admin/login')

  const [summary, orders] = await prisma.$transaction([
    prisma.order.aggregate({ where: paidOrders, _sum: { total: true, shipping: true }, _count: true }),
    prisma.order.findMany({
      where: paidOrders,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 50,
      select: { id: true, createdAt: true, total: true, shipping: true, sikatPayPaymentId: true },
    }),
  ], { isolationLevel: 'RepeatableRead' })

  const grossCollections = (Number(summary._sum.total ?? 0) + Number(summary._sum.shipping ?? 0))

  return (
    <div className="space-y-6">
      <PageHeader
        title="E-Wallet"
        subtitle="GCash payments recorded in the order system"
        icon={<WalletIcon className="h-5 w-5" />}
      />

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-600">Gross GCash order collections</h2>
          <p className="mt-2 text-3xl font-black text-slate-950">{peso.format(grossCollections)}</p>
          <p className="mt-2 text-sm text-slate-600">{summary._count} paid orders, including shipping and before any fees or refunds.</p>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-600">Available balance and GCash payouts</h2>
          <p className="my-3 text-sm text-slate-600">
            SikatPay shows the available merchant balance and handles GCash payouts for SikatPay collections.
            For direct GCash payments, check the receiving GCash account.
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
          <h2 className="font-bold text-slate-950">Paid GCash orders</h2>
          <p className="mt-1 text-sm text-slate-600">Showing the latest {orders.length} of {summary._count} paid orders by order date.</p>
        </div>
        {orders.length === 0 ? (
          <p className="px-5 py-6 text-sm text-slate-600">No GCash orders are marked paid yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-700">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-5 py-3">Order</th>
                  <th scope="col" className="px-5 py-3">Order date</th>
                  <th scope="col" className="px-5 py-3">Payment source</th>
                  <th scope="col" className="px-5 py-3 text-right">Order amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map(order => (
                  <tr key={order.id}>
                    <td className="whitespace-nowrap px-5 py-3 font-semibold">ORD-{order.id.slice(0, 8).toUpperCase()}</td>
                    <td className="whitespace-nowrap px-5 py-3">{orderDate.format(order.createdAt)}</td>
                    <td className="px-5 py-3">{order.sikatPayPaymentId ? 'SikatPay' : 'Direct GCash'}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-right tabular-nums">{peso.format(orderAmountCentavos(order) / 100)}</td>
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
