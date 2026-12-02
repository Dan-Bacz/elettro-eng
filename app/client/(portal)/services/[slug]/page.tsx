import ServiceDetail from "@/components/client/ServiceDetail"
import { SERVICES } from "../../../../../components/client/siteData"
import { notFound } from "next/navigation"

export function generateStaticParams() {
  return SERVICES.map((service) => ({ slug: service.slug }))
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const service = SERVICES.find((item) => item.slug === slug)
  return { title: service ? `${service.title} | Client Portal | Elettro Engineering` : "Service | Client Portal" }
}

export default async function ClientServiceDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const service = SERVICES.find((item) => item.slug === slug)
  if (!service) notFound()

  return <ServiceDetail service={service} clientMode />
}
