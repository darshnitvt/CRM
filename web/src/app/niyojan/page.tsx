import { PageHeader } from "@/components/page-header";
import { requireRole } from "@/lib/auth";
import { NiyojanDashboardClient } from "./dashboard-client";

export const instant = false;

export default async function NiyojanDashboard() {
  await requireRole("niyojan");
  return (
    <>
      <PageHeader
        title="Niyojan dashboard"
        description="Total and approved hours by Hotel ID, and open tickets."
      />
      <NiyojanDashboardClient />
    </>
  );
}
