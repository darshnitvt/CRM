import { PageHeader } from "@/components/page-header";
import { EmployeesClient } from "./employees-client";

export const instant = false;

export default async function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<{ hotel?: string }>;
}) {
  const { hotel } = await searchParams;
  return (
    <>
      <PageHeader
        title="Employees"
        description="Approve employees added by hotels. Set an employee's own hourly rate if needed."
      />
      <EmployeesClient initialHotelId={hotel ?? ""} />
    </>
  );
}
