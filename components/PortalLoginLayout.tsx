import Image from 'next/image'
import type { ReactNode } from 'react'

export default function PortalLoginLayout({ children }: { children: ReactNode }) {
  return (
    <main className="relative isolate grid min-h-dvh place-items-center bg-black px-4 py-8 text-white sm:px-8 sm:py-12">
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[url('/about.jpg')] bg-cover bg-center" />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-linear-to-b from-black/55 via-black/65 to-black/95" />
      <div className="w-full max-w-md rounded-[1.75rem] border border-white/25 bg-black/45 p-5 shadow-[0_20px_70px_rgb(0_0_0/0.45)] backdrop-blur-md sm:p-8">
        <div className="mb-6 flex items-center justify-center gap-3 border-b border-white/15 pb-5">
          <Image src="/logo-elettro.jpg" alt="" width={64} height={64} className="size-12 shrink-0 rounded-xl bg-white object-cover" />
          <p className="text-lg font-black tracking-wide">ELETTRO <span className="block text-xs font-medium tracking-normal text-slate-200">Engineering Enterprises</span></p>
        </div>
        <div className="text-center [&_form]:text-left">
          {children}
        </div>
      </div>
    </main>
  )
}
