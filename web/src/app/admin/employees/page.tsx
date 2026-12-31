import { EmployeesClient } from "./employees-client";

export const instant = false;

/*
  The title, the count beside it and the Import button sit in one header row in
  the design, and the count only exists once the employees have loaded, so the
  header is rendered by the client part rather than here.
*/
export default async function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<{ hotel?: string }>;
}) {
  const { hotel } = await searchParams;
  return <EmployeesClient initialHotelId={hotel ?? ""} />;
}
