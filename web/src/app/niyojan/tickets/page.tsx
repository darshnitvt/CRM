import { PageHeader } from "@/components/page-header";
import { NiyojanTicketsClient } from "./tickets-client";

export const instant = false;

export default function NiyojanTicketsPage() {
  return (
    <>
      <PageHeader
        title="Tickets"
        description="Raise tickets using CRM IDs, and reply to tickets forwarded by the Super Admin."
      />
      <NiyojanTicketsClient />
    </>
  );
}
