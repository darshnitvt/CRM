import { PageHeader } from "@/components/page-header";
import { HistoryView } from "@/components/history-view";

export const instant = false;

export default function AdminHistoryPage() {
  return (
    <>
      <PageHeader
        title="History"
        description="Every change in the main tables, with the date, the time and who made it."
      />
      <HistoryView scope="all" />
    </>
  );
}
