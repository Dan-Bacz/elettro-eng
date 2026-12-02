import ClientSectionPage from "../../../../components/client/ClientSectionPage"

export default async function ClientBookingsPage({ searchParams }: { searchParams: Promise<{ submitted?: string | string[]; canceled?: string | string[] }> }) {
  const { submitted, canceled } = await searchParams
  return <ClientSectionPage section="bookings" submittedBookingId={typeof submitted === "string" ? submitted : undefined} canceledBookingId={typeof canceled === "string" ? canceled : undefined} />
}
