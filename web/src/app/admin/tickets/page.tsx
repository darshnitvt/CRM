import { PageHeader } from "@/components/page-header";
import { TicketsClient } from "./tickets-client";

export const instant = false;

export default function TicketsPage() {
  return (
    <>
      <PageHeader
        title="Tickets"
        description="Every ticket from hotels and Niyojan. Set priority, reply, and forward to Niyojan with a safe note."
      />
      <TicketsClient />
    </>
  );
}
