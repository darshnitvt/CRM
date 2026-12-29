import { PageHeader } from "@/components/page-header";
import { ReferralsClient } from "./referrals-client";

export const instant = false;

export default function ReferralsPage() {
  return (
    <>
      <PageHeader
        title="Referrals"
        description="Commission the CRM earns on the data of a referred hotel. It is never taken from the hotel's amount, and only you can see it."
      />
      <ReferralsClient />
    </>
  );
}
