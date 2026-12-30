import { PageHeader } from "@/components/page-header";
import { requireFeature } from "@/lib/auth";
import { HotelHoursClient } from "./hours-client";

export const instant = false;

export default async function HotelHoursPage() {
  const { profile } = await requireFeature("hotel_admin", "hours");
  return (
    <>
      <PageHeader
        title="Hours"
        description="Total and approved hours of your employees. Only approved hours earn an amount."
      />
      <HotelHoursClient hotelId={profile.hotel_id!} />
    </>
  );
}
