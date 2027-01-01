import { PageHeader } from "@/components/page-header";
import { SecurityClient } from "./security-client";

/** Reads the session to list the enrolled factors, so it renders per request. */
export const instant = false;

export default function SecurityPage() {
  return (
    <>
      <PageHeader
        title="Security"
        description="Two-step verification for this login."
      />
      <SecurityClient />
    </>
  );
}
