import Link from "next/link";
import { FileBarChart } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { requireRole } from "@/lib/auth";
import { AdminDashboardClient } from "./dashboard-client";

export const instant = false;

export default async function AdminDashboard() {
  const session = await requireRole("super_admin");
  return (
    <>
      {/*
        The design puts Reports at the top right of the dashboard, beside the
        month. The month itself is client state, so MonthNav sits just below in
        AdminDashboardClient.
      */}
      <PageHeader
        title="Super Admin dashboard"
        description={`Welcome back, ${session.profile.full_name.split(" ")[0]}.`}
        actions={
          <Button asChild variant="outline">
            <Link href="/admin/reports">
              <FileBarChart /> Reports
            </Link>
          </Button>
        }
      />
      <AdminDashboardClient />
    </>
  );
}
