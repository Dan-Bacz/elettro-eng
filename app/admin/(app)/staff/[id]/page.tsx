import Link from 'next/link'
import { cookies } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import StatusBadge from '@/components/admin/StatusBadge'
import { formatDate } from '@/components/admin/types'
import { getSessionUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

const departments = { TECH: 'Technician', SALES: 'Sales department', WAREHOUSE: 'Warehouse department', RIDER: 'Delivery rider' } as const
type StaffRole = keyof typeof departments

function Stars({ value }: { value: number }) {
  return (
    <span role="img" aria-label={`${value} out of 5 stars`} className="inline-flex shrink-0 gap-0.5 text-base leading-none">
      <span aria-hidden="true" className="text-amber-600">{'★'.repeat(value)}</span>
      <span aria-hidden="true" className="text-slate-300">{'★'.repeat(5 - value)}</span>
    </span>
  )
}

export default async function StaffProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser((await cookies()).get('token')?.value)
  if (session?.role !== 'ADMIN' || session.status !== 'ACTIVE') redirect('/admin/login')

  const { id } = await params
  const staff = await prisma.user.findFirst({
    where: { id, role: { in: ['TECH', 'SALES', 'WAREHOUSE', 'RIDER'] } },
    select: {
      name: true, role: true, status: true, email: true, phone: true, address: true,
      specialization: true, yearsOfExperience: true, skills: true, profileImageUrl: true,
      available: true, createdAt: true, rejectionReason: true,
      performanceRatings: {
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true, stars: true, comment: true, updatedAt: true,
          booking: { select: { id: true, title: true, client: { select: { name: true } } } },
          order: { select: { id: true, client: { select: { name: true } } } },
        },
      },
    },
  })
  if (!staff) notFound()

  const ratings = staff.performanceRatings
  const average = ratings.length ? (ratings.reduce((sum, rating) => sum + rating.stars, 0) / ratings.length).toFixed(1) : null
  const counts = [0, 0, 0, 0, 0, 0]
  for (const rating of ratings) counts[rating.stars] += 1
  const details = [
    ['Email', staff.email],
    ['Phone', staff.phone || 'Unspecified'],
    ['Address', staff.address || 'Unspecified'],
    ['Joined', formatDate(staff.createdAt.toISOString())],
  ]
  if (staff.role === 'TECH' || staff.role === 'RIDER') details.push(['Availability', staff.available ? 'Available' : 'Unavailable'])
  if (staff.role === 'TECH') details.push(
    ['Specialization', staff.specialization || 'Unspecified'],
    ['Experience', staff.yearsOfExperience == null ? 'Unspecified' : `${staff.yearsOfExperience} years`],
    ['Skills', staff.skills || 'Unspecified'],
  )
  if (staff.rejectionReason) details.push(['Rejection reason', staff.rejectionReason])

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Link href="/admin/staff" className="inline-block text-sm font-semibold text-cyan-800 hover:underline">← Back to staff</Link>
      <header className="rounded-2xl bg-gradient-to-br from-slate-950 to-cyan-950 p-5 text-white sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div className="flex min-w-0 flex-wrap items-center gap-4">
            <div className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-2xl bg-cyan-100 text-3xl font-bold text-cyan-950 ring-4 ring-white/20 sm:h-28 sm:w-28">
              {staff.profileImageUrl ? <img src={staff.profileImageUrl} alt={`${staff.name}’s profile photo`} className="h-full w-full object-cover" /> : <span aria-hidden="true">{staff.name.slice(0, 1).toUpperCase()}</span>}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-cyan-200">{departments[staff.role as StaffRole]}</p>
              <h1 className="mt-1 break-words text-2xl font-bold sm:text-4xl">{staff.name}</h1>
              <div className="mt-3"><StatusBadge status={staff.status} /></div>
            </div>
          </div>
          {average && <div className="rounded-xl border border-white/20 bg-white/10 px-4 py-3">
            <p className="text-xs text-cyan-100">Client rating</p>
            <p className="mt-1 text-2xl font-bold text-amber-300">★ {average}<span className="text-sm text-white"> / 5</span></p>
            <p className="mt-1 text-xs text-slate-200">{ratings.length} {ratings.length === 1 ? 'review' : 'reviews'}</p>
          </div>}
        </div>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-bold text-slate-950">Profile information</h2>
          <dl className="mt-3 divide-y divide-slate-100">
            {details.map(([label, value]) => <div key={label} className="py-2.5 text-sm"><dt className="text-xs font-semibold text-slate-600">{label}</dt><dd className="mt-1 whitespace-pre-wrap break-words font-medium text-slate-900">{value}</dd></div>)}
          </dl>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-lg font-bold text-slate-950">Client ratings</h2>
          {ratings.length === 0 ? (
            <p className="mt-3 text-sm text-slate-600">{staff.role === 'TECH' || staff.role === 'RIDER' ? 'No client ratings yet.' : 'Clients can rate technicians and delivery riders after a completed service.'}</p>
          ) : (
            <>
              <div aria-label="Rating distribution" className="mt-4 space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs">
                {[5, 4, 3, 2, 1].map(stars => <div key={stars} className="grid grid-cols-[2rem_1fr_2rem] items-center gap-2 text-slate-700">
                  <span>{stars} ★</span>
                  <progress aria-label={`${stars}-star ratings`} value={counts[stars]} max={ratings.length} className="h-2 w-full rounded-full accent-amber-500" />
                  <span className="text-right tabular-nums">{counts[stars]}</span>
                </div>)}
              </div>
              <ul className="mt-3 divide-y divide-slate-100">
                {ratings.map(rating => {
                  const record = rating.booking || rating.order
                  const reference = record && `${rating.booking ? 'ELT' : 'ORD'}-${record.id.replaceAll('-', '').slice(0, 8).toUpperCase()}`
                  return (
                    <li key={rating.id} className="py-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <p className="font-semibold text-slate-950">{record?.client.name || 'Client'}</p>
                        <Stars value={rating.stars} />
                      </div>
                      <p className="mt-1 break-words text-xs text-slate-600">{reference}{rating.booking ? ` · ${rating.booking.title}` : ''} · {formatDate(rating.updatedAt.toISOString())}</p>
                      {rating.comment && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-800">{rating.comment}</p>}
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
