import { PageHeader } from "@/components/page-header";
import { requireFeature } from "@/lib/auth";
import { HotelAmountsClient } from "./amounts-client";

export const instant = false;

export default async function HotelAmountsPage() {
  const { profile } = await requireFeature("hotel_admin", "amounts");
  return (
    <>
      <PageHeader
        title="Amounts"
        description="What the CRM owes you for approved hours. An estimate while the month is open, final once the Super Admin locks it."
      />
      <HotelAmountsClient hotelId={profile.hotel_id!} />
    </>
  );
}
