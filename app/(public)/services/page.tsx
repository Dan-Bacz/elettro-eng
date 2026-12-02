import { prisma } from '@/lib/prisma'
import { ServiceCatalog } from '@/components/client/ServiceCatalog'

export const dynamic = 'force-dynamic'

export default async function ServicesPage() {
  const services = await prisma.serviceCatalogEntry.findMany({ where: { available: true }, orderBy: { title: 'asc' } })
  return <ServiceCatalog services={services} clientMode={false} />
}
