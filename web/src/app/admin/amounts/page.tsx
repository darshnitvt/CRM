import { PageHeader } from "@/components/page-header";
import { AmountsClient } from "./amounts-client";

export const instant = false;

export default async function AmountsPage({
  searchParams,
}: {
  searchParams: Promise<{ hotel?: string }>;
}) {
  const { hotel } = await searchParams;
  return (
    <>
      <PageHeader
        title="Amounts"
        description="Approved hours x the hourly rate. The amount is never typed. An estimate while the month is open, final once it is locked."
      />
      <AmountsClient initialHotelId={hotel ?? ""} />
    </>
  );
}
