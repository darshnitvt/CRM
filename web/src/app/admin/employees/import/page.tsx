import { PageHeader } from "@/components/page-header";
import { requireRole } from "@/lib/auth";
import { EmployeeImportClient } from "./import-client";

export const instant = false;

export default async function EmployeeImportPage() {
  await requireRole("super_admin");
  return (
    <>
      <PageHeader
        title="Import employees"
        description="Add a hotel's staff from one CSV or Excel file. CRM IDs are generated here, not read from the file."
      />
      <EmployeeImportClient />
    </>
  );
}
