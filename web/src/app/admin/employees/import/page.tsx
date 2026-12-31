import { requireRole } from "@/lib/auth";
import { EmployeeImportClient } from "./import-client";

export const instant = false;

/*
  The header carries the name of the chosen file and the Import button, both of
  which only exist on the client, so the client part renders it.
*/
export default async function EmployeeImportPage() {
  await requireRole("super_admin");
  return <EmployeeImportClient />;
}
