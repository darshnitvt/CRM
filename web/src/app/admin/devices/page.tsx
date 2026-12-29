import { PageHeader } from "@/components/page-header";
import { DevicesClient } from "./devices-client";

export const instant = false;

export default async function DevicesPage({
  searchParams,
}: {
  searchParams: Promise<{ hotel?: string }>;
}) {
  const { hotel } = await searchParams;
  return (
    <>
      <PageHeader
        title="Devices"
        description="Add devices for a hotel and assign them to employees. A device is used by one employee at a time."
      />
      <DevicesClient initialHotelId={hotel ?? ""} />
    </>
  );
}
