import { PageHeader } from "@/components/page-header";
import { requireRole } from "@/lib/auth";
import { HotelPerformanceClient } from "./performance-client";

export const instant = false;

export default async function HotelPerformancePage() {
  const { profile } = await requireRole("hotel_admin");
  return (
    <>
      <PageHeader
        title="Performance"
        description="Your total hours, approved hours, approval rate and the last 6 months."
      />
      <HotelPerformanceClient hotelId={profile.hotel_id!} />
    </>
  );
}
