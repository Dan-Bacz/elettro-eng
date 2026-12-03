import WarehouseReceipts from '@/components/sales/WarehouseReceipts'

export default async function SalesReceiptsPage({
  searchParams,
}: {
  searchParams: Promise<{ reference?: string | string[] }>
}) {
  const { reference } = await searchParams
  return <WarehouseReceipts reference={typeof reference === 'string' ? reference : undefined} />
}
