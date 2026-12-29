import { PageHeader } from "@/components/page-header";
import { requireRole } from "@/lib/auth";
import { AdminDashboardClient } from "./dashboard-client";

export const instant = false;

export default async function AdminDashboard() {
  const session = await requireRole("super_admin");
  return (
    <>
      <PageHeader
        title="Super Admin dashboard"
        description={`Welcome back, ${session.profile.full_name.split(" ")[0]}.`}
      />
      <AdminDashboardClient />
    </>
  );
}
