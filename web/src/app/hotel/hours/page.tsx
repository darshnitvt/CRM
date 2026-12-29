import { PageHeader } from "@/components/page-header";
import { requireRole } from "@/lib/auth";
import { HotelHoursClient } from "./hours-client";

export const instant = false;

export default async function HotelHoursPage() {
  const { profile } = await requireRole("hotel_admin");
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
