import ClientSectionPage from "../../../../components/client/ClientSectionPage"

export default async function ClientBookingsPage({ searchParams }: { searchParams: Promise<{ submitted?: string; visitPayment?: string; visitCheckoutCanceled?: string }> }) {
  const { submitted, visitPayment, visitCheckoutCanceled } = await searchParams
  return <ClientSectionPage section="bookings" submittedBookingId={typeof submitted === "string" ? submitted : undefined}
    visitPaymentId={typeof visitPayment === "string" ? visitPayment : undefined} visitCheckoutCanceled={visitCheckoutCanceled === "1"} />
}
