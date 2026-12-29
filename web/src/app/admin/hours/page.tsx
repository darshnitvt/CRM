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
        description="Hours arrive by API, by upload, or typed here. They can be changed until the month is locked."
      />
      <HoursClient initialHotelId={hotel ?? ""} />
    </>
  );
}
