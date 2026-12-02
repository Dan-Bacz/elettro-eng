import ClientSectionPage from "../../../../components/client/ClientSectionPage"

export default async function ClientBookingsPage({ searchParams }: { searchParams: Promise<{ submitted?: string | string[] }> }) {
  const { submitted } = await searchParams
  return <ClientSectionPage section="bookings" submittedBookingId={typeof submitted === "string" ? submitted : undefined} />
}
