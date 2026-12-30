import { PageHeader } from "@/components/page-header";
import { requireFeature } from "@/lib/auth";
import { HotelTicketsClient } from "./tickets-client";

export const instant = false;

export default async function HotelTicketsPage() {
  const { profile } = await requireFeature("hotel_admin", "tickets");
  return (
    <>
      <PageHeader
        title="Tickets"
        description="Raise a query with the Super Admin and follow its status."
      />
      <HotelTicketsClient hotelId={profile.hotel_id!} />
    </>
  );
}
