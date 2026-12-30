import { PageHeader } from "@/components/page-header";
import { HistoryView } from "@/components/history-view";
import { requireFeature } from "@/lib/auth";

export const instant = false;

export default async function HotelHistoryPage() {
  await requireFeature("hotel_admin", "history");

  return (
    <>
      <PageHeader
        title="History"
        description="Changes recorded for your hotel. Row Level Security limits this to your own records."
      />
      <HistoryView scope="own" />
    </>
  );
}
