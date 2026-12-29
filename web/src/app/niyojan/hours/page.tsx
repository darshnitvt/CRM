import { PageHeader } from "@/components/page-header";
import { NiyojanHoursClient } from "./hours-client";

export const instant = false;

export default function NiyojanHoursPage() {
  return (
    <>
      <PageHeader
        title="Hours"
        description="Total and approved hours by Hotel ID, Employee ID or Device ID."
      />
      <NiyojanHoursClient />
    </>
  );
}
