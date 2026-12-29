import { PageHeader } from "@/components/page-header";
import { requireRole } from "@/lib/auth";
import { HotelDashboardClient } from "./dashboard-client";

export const instant = false;

export default async function HotelDashboard() {
  const session = await requireRole("hotel_admin");
  return (
    <>
      <PageHeader
        title={session.hotel?.name ?? "Hotel dashboard"}
        description={`Hotel ID ${session.hotel?.hotel_code ?? ""} · your hours, amounts and tickets.`}
      />
      <HotelDashboardClient />
    </>
  );
}
