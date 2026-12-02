import { prisma } from '@/lib/prisma'
import { ServiceCatalogDetail } from '@/components/client/ServiceCatalog'
import { notFound } from 'next/navigation'

export const dynamic = 'force-dynamic'

export default async function ServicePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const service = await prisma.serviceCatalogEntry.findUnique({ where: { slug } })
  if (!service) notFound()
  return <ServiceCatalogDetail service={service} clientMode={false} />
}
