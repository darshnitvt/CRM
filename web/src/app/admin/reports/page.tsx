import { PageHeader } from "@/components/page-header";
import { requireRole } from "@/lib/auth";
import { ReportsClient } from "./reports-client";

export const instant = false;

export default async function ReportsPage() {
  await requireRole("super_admin");
  return (
    <>
      <PageHeader
        title="Reports"
        description="The two files that leave the system. Hotels and Niyojan have no login."
      />
      <ReportsClient />
    </>
  );
}
