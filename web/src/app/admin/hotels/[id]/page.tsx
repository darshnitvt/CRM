import { HotelDetailClient } from "./hotel-detail-client";

export const instant = false;

export default async function HotelDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <HotelDetailClient hotelId={id} />;
}
