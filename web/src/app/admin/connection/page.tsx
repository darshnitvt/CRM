import { PageHeader } from "@/components/page-header";
import { ConnectionClient } from "./connection-client";

export const instant = false;

export default function ConnectionPage() {
  return (
    <>
      <PageHeader
        title="Minute app"
        description="How hours reach the CRM today, and what still has to be confirmed before they can arrive on a schedule."
      />
      <ConnectionClient />
    </>
  );
}
