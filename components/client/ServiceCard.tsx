import Image from "next/image"
import Link from "next/link"
import type { Service } from "./siteData"

export default function ServiceCard({ service, detailsHref, actionLabel = "View service" }: { service: Service; detailsHref?: string; actionLabel?: string }) {
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-[1.5rem] border border-slate-200 bg-white shadow-sm transition-colors hover:border-slate-400">
      <div className="relative aspect-[16/9] overflow-hidden bg-slate-800">
        <Image src={service.image} alt="" fill sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105" />
      </div>
      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <h3 className="text-lg font-black leading-tight text-slate-950">{service.title}</h3>
        <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600">{service.short}</p>
        <Link href={detailsHref ?? "/services/" + service.slug} aria-label={actionLabel + " for " + service.title} className="mt-5 flex items-center justify-between gap-3 border-t border-slate-200 pt-4 text-sm font-bold text-slate-950 after:absolute after:inset-0 group-hover:underline group-hover:underline-offset-4">
          {actionLabel}<span aria-hidden className="grid size-8 place-items-center rounded-full bg-yellow-400">&rarr;</span>
        </Link>
      </div>
    </article>
  )
}
