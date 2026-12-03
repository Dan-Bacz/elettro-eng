import Image from 'next/image'
import type { ReactNode } from 'react'

export default function PortalLoginLayout({ children }: { children: ReactNode }) {
  return (
    <main className="relative isolate flex min-h-dvh items-center bg-slate-950 px-4 py-8 text-white sm:px-8 lg:px-14">
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[url('/about.jpg')] bg-cover bg-center" />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-linear-to-r from-slate-950/80 via-slate-950/45 to-slate-950/80" />
      <div className="mx-auto grid w-full max-w-6xl items-center gap-6 lg:grid-cols-[1fr_minmax(0,28rem)] lg:gap-16">
        <div className="flex items-center justify-center gap-3 lg:justify-start lg:gap-5">
          <Image src="/logo-elettro.jpg" alt="" width={64} height={64} className="size-12 rounded-xl bg-white object-cover shadow-lg lg:size-16" />
          <p className="text-lg font-black tracking-wide lg:text-3xl">ELETTRO <span className="block text-xs font-medium tracking-normal text-slate-200 lg:text-base">Engineering Enterprises</span></p>
        </div>
        <div className="mx-auto w-full max-w-md rounded-[1.75rem] border border-white/20 bg-slate-950/95 p-5 shadow-2xl sm:p-8">
          <div aria-hidden="true" className="mb-5 h-1 w-10 rounded-full bg-yellow-400" />
          {children}
        </div>
      </div>
    </main>
  )
}
