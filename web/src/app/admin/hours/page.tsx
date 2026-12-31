import { PageHeader } from "@/components/page-header";
import { HoursClient } from "./hours-client";

export const instant = false;

export default async function HoursPage({
  searchParams,
}: {
  searchParams: Promise<{ hotel?: string }>;
}) {
  const { hotel } = await searchParams;
  return (
    <>
      <PageHeader
        title="Hours"
        description="Everything that has arrived, with its source. It can be corrected until the month is locked."
      />
      <HoursClient initialHotelId={hotel ?? ""} />
    </>
  );
}
