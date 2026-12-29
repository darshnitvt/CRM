import { PageHeader } from "@/components/page-header";
import { HistoryView } from "@/components/history-view";

export const instant = false;

export default function HotelHistoryPage() {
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
