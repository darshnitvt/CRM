import { DevicesClient } from "./devices-client";

export const instant = false;

/*
  The title, the count of devices by state and the "Add device" button sit in
  one header row in the design, and the counts only exist once the devices have
  loaded, so the header is rendered by the client part rather than here.
*/
export default async function DevicesPage({
  searchParams,
}: {
  searchParams: Promise<{ hotel?: string }>;
}) {
  const { hotel } = await searchParams;
  return <DevicesClient initialHotelId={hotel ?? ""} />;
}
