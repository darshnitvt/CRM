import { PageHeader } from "@/components/page-header";
import { AdminPerformanceClient } from "./performance-client";

export const instant = false;

export default function AdminPerformancePage() {
  return (
    <>
      <PageHeader
        title="Performance"
        description="Compare hotels by total hours, approved hours, approval rate and monthly amount."
      />
      <AdminPerformanceClient />
    </>
  );
}
