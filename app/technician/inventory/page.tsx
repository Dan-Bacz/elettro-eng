import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })

export default async function TechnicianInventoryPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await getSessionUser((await cookies()).get('token')?.value)
  if (user?.role !== 'TECH' || user.status !== 'ACTIVE') redirect('/technician/login')
  const { q } = await searchParams
  const term = typeof q === 'string' ? q.trim().slice(0, 120) : ''
  const items = await prisma.inventoryItem.findMany({
    where: { deletedAt: null, ...(term ? { OR: [
      { name: { contains: term, mode: 'insensitive' } }, { sku: { contains: term, mode: 'insensitive' } },
    ] } : {}) },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, sku: true, unit: true, sellPrice: true },
  })
  return <div className="space-y-4">
    <h1 className="text-xl font-black">Inventory Price Reference</h1>
    <p className="text-sm text-slate-600">Read-only selling prices per unit for material estimates.</p>
    <form className="flex flex-wrap items-end gap-2">
      <label className="text-sm font-semibold">Material name or SKU
        <input name="q" defaultValue={term} maxLength={120} className="mt-1 block rounded-lg border bg-white px-3 py-2" />
      </label>
      <button className="rounded-lg bg-slate-950 px-3 py-2 text-sm font-semibold text-white">Search</button>
    </form>
    {!items.length ? <p>No matching materials.</p> : <div className="overflow-x-auto rounded-xl border bg-white">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-100"><tr>{['Material', 'SKU', 'Unit', 'Selling price'].map(label =>
          <th key={label} scope="col" className="px-4 py-3">{label}</th>)}</tr></thead>
        <tbody className="divide-y">{items.map(item => <tr key={item.id}>
          <td className="px-4 py-3 font-semibold">{item.name}</td><td className="px-4 py-3">{item.sku || '-'}</td>
          <td className="px-4 py-3">{item.unit || 'pcs'}</td>
          <td className="whitespace-nowrap px-4 py-3">{item.sellPrice == null ? 'Not set' : peso.format(item.sellPrice)}</td>
        </tr>)}</tbody>
      </table>
    </div>}
  </div>
}
