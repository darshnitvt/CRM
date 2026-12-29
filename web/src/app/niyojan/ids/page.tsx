import { PageHeader } from "@/components/page-header";
import { NiyojanIdsClient } from "./ids-client";

export const instant = false;

export default function NiyojanIdsPage() {
  return (
    <>
      <PageHeader
        title="IDs"
        description="Active Hotel, Employee and Device IDs, and which ones belong together."
      />
      <NiyojanIdsClient />
    </>
  );
}
