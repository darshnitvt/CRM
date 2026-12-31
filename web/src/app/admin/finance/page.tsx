import { requireRole } from "@/lib/auth";
import { FinanceClient } from "./finance-client";

export const instant = false;

/*
  The page header lives in the client component, not here: the design puts the
  CSV and PDF buttons beside the title, and only the client knows what the
  download would contain and whether there is anything to download at all.
*/
export default async function FinancePage() {
  await requireRole("super_admin");
  return <FinanceClient />;
}
