import Image from 'next/image'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { prisma } from '../../lib/prisma'
import { maintenanceKey } from '../../lib/system-settings'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Scheduled maintenance | Elettro' }

export default async function MaintenancePage() {
  const mode = await prisma.setting.findUnique({ where: { key: maintenanceKey } })
  if (mode?.value !== 'true') redirect('/')

  return (
    <main className="grid min-h-dvh place-items-center bg-slate-950 px-5 text-white">
      <div className="w-full max-w-lg rounded-3xl border border-white/10 bg-slate-900 p-8 shadow-2xl sm:p-12">
        <Image src="/logo-elettro.jpg" alt="Elettro" width={56} height={56} className="rounded-xl" />
        <h1 className="mt-8 text-3xl font-black tracking-tight">We’re doing some maintenance</h1>
        <p className="mt-4 text-sm leading-6 text-slate-300">Elettro is temporarily unavailable while we work on the system. Please check back shortly.</p>
        <Link href="/" prefetch={false} className="mt-7 inline-flex rounded-xl bg-amber-300 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-200">Check availability</Link>
      </div>
    </main>
  )
}
