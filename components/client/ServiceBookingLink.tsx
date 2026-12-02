"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect } from "react"

export default function ServiceBookingLink({ slug, clientMode }: { slug: string; clientMode: boolean }) {
  const router = useRouter()
  const servicePath = "/client/services/" + slug
  const bookingPath = servicePath + "/book"

  useEffect(() => {
    if (!clientMode) return
    function followLegacyLink() {
      if (window.location.pathname.replace(/\/$/, "") === servicePath && window.location.hash === "#booking") {
        router.replace(bookingPath)
      }
    }
    followLegacyLink()
    window.addEventListener("hashchange", followLegacyLink)
    return () => window.removeEventListener("hashchange", followLegacyLink)
  }, [bookingPath, clientMode, router, servicePath])

  return (
    <Link href={bookingPath} className="mt-8 inline-flex w-fit items-center gap-5 rounded-full bg-yellow-400 px-6 py-3.5 text-sm font-black text-slate-950 transition-colors hover:bg-yellow-300">
      Book this service <span aria-hidden>&rarr;</span>
    </Link>
  )
}
