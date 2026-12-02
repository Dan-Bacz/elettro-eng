import ServiceDetail from "@/components/client/ServiceDetail"
import { SERVICES } from "@/components/client/siteData"
import { notFound } from "next/navigation"

export function generateStaticParams() {
  return SERVICES.map((service) => ({ slug: service.slug }))
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const service = SERVICES.find((s) => s.slug === slug)
  return {
    title: service ? `${service.title} | Elettro` : "Service | Elettro",
  }
}

export default async function ServiceDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const service = SERVICES.find((s) => s.slug === slug)
  if (!service) notFound()

  return <ServiceDetail service={service} />
}
