"use client";

import { useState } from "react";
import Link from "next/link";
import { Building2, Clock, Fingerprint, LifeBuoy } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { rpc, type NiyojanDashboard } from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { MonthNav } from "@/components/month-nav";
import { ErrorState, LoadingState } from "@/components/states";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { approvalRate, monthStart, percent } from "@/lib/format";

export function NiyojanDashboardClient() {
  const [month, setMonth] = useState(monthStart());

  const { data, error, loading } = useAsync<NiyojanDashboard>(
    async () => await rpc.dashboardNiyojan(createClient(), month),
    [month],
  );

  if (loading) return <LoadingState label="Loading your dashboard" />;
  if (error) return <ErrorState error={error} />;

  const d = data;

  return (
    <div className="space-y-5">
      <Alert variant="info">
        <AlertDescription>
          This dashboard shows CRM IDs and hours only. Hotel names, employee names, contact details
          and amounts are never shown here.
        </AlertDescription>
      </Alert>

      <MonthNav month={month} onChange={setMonth} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Hotel IDs" value={d?.hotels} icon={Building2} href="/niyojan/ids" />
        <Tile label="Employee IDs" value={d?.employees} icon={Fingerprint} href="/niyojan/ids" />
        <Tile
          label="Total hours"
          value={Number(d?.total_hours ?? 0).toFixed(2)}
          icon={Clock}
          href="/niyojan/hours"
        />
        <Tile
          label="Approved hours"
          value={Number(d?.approved_hours ?? 0).toFixed(2)}
          icon={Clock}
          href="/niyojan/hours"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_18rem]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Hours by Hotel ID</CardTitle>
          </CardHeader>
          <CardContent>
            {(d?.by_hotel ?? []).length === 0 ? (
              <p className="py-6 text-center text-sm text-[var(--muted-foreground)]">
                No hours this month.
              </p>
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>Hotel ID</TH>
                    <TH>Total hours</TH>
                    <TH>Approved hours</TH>
                    <TH>Approval rate</TH>
                  </TR>
                </THead>
                <TBody>
                  {(d?.by_hotel ?? []).map((h) => (
                    <TR key={h.hotel_code}>
                      <TD>
                        <span className="tabular font-mono text-xs">{h.hotel_code}</span>
                      </TD>
                      <TD className="tabular">{Number(h.total_hours ?? 0).toFixed(2)}</TD>
                      <TD className="tabular">{Number(h.approved_hours ?? 0).toFixed(2)}</TD>
                      <TD className="tabular">
                        {percent(approvalRate(h.approved_hours, h.total_hours))}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Tile
          label="Open tickets"
          value={d?.open_tickets}
          icon={LifeBuoy}
          href="/niyojan/tickets"
          alert={(d?.open_tickets ?? 0) > 0}
        />
      </div>
    </div>
  );
}

function Tile({
  label,
  value,
  icon: Icon,
  href,
  alert,
}: {
  label: string;
  value?: string | number | null;
  icon: LucideIcon;
  href: string;
  alert?: boolean;
}) {
  return (
    <Link href={href} className="block">
      <Card
        className={`transition-colors hover:border-[var(--role-niyojan)]/40 ${
          alert ? "border-[var(--warning)]/50" : ""
        }`}
      >
        <CardContent className="p-5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-[var(--muted-foreground)]">{label}</span>
            <Icon className="size-4 shrink-0 text-[var(--muted-foreground)]" aria-hidden />
          </div>
          <div className="tabular mt-2 text-2xl font-semibold">
            {value ?? <span className="text-[var(--muted-foreground)]">&mdash;</span>}
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
