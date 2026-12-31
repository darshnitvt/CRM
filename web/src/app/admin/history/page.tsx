import { PageHeader } from "@/components/page-header";
import { HistoryView } from "@/components/history-view";

export const instant = false;

export default function AdminHistoryPage() {
  return (
    <>
      <PageHeader
        title="History"
        description="Every change, with the date, the time and what it was before."
      />
      <HistoryView scope="all" />
    </>
  );
}
