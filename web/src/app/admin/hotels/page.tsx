import { PageHeader } from "@/components/page-header";
import { HotelsClient } from "./hotels-client";

export const instant = false;

export default function HotelsPage() {
  return (
    <>
      <PageHeader
        title="Hotels"
        description="Add and manage hotels: owner details, address, joining date, currency and hourly rate."
      />
      <HotelsClient />
    </>
  );
}
