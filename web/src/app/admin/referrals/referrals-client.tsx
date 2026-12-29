"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { createClient } from "@/lib/supabase/client";
import { rpc, type CommissionRow } from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { DataTable } from "@/components/data-table";
import { MonthNav } from "@/components/month-nav";
import { ErrorState, LoadingState } from "@/components/states";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ReferralDialog } from "./referral-dialog";
import { hours, money, monthLabel, monthStart, shortDate, titleCase } from "@/lib/format";
import type { CommissionMethod, Referral } from "@/lib/database.types";

type Row = Referral & { hotels: { hotel_code: string; name: string; currency: string } | null };

function describe(method: CommissionMethod, value: number, currency: string): string {
  switch (method) {
    case "fixed_monthly":
      return `${money(value, currency)} each month`;
    case "percent_of_amount":
      return `${value}% of the hotel's amount`;
    case "per_hour":
      return `${money(value, currency)} for each approved hour`;
  }
}

export function ReferralsClient() {
  const [month, setMonth] = useState(monthStart());

  const hotels = useAsync(async () => {
    const db = createClient();
    const { data, error } = await db
      .from("hotels")
      .select("id, hotel_code, name")
      .order("hotel_no");
    if (error) throw new Error(error.message);
    return (data ?? []) as Array<{ id: string; hotel_code: string; name: string }>;
  }, []);

  const referrals = useAsync<Row[]>(async () => {
    const db = createClient();
    const { data, error } = await db
      .from("referrals")
      .select("*, hotels(hotel_code, name, currency)")
      .order("starts_on", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as Row[];
  }, []);

  const commission = useAsync<CommissionRow[]>(
    async () => (await rpc.commissionReport(createClient(), month)) ?? [],
    [month],
  );

  async function toggle(r: Row) {
    const db = createClient();
    await db.from("referrals").update({ is_active: !r.is_active }).eq("id", r.id);
    referrals.reload();
  }

  const referralColumns = useMemo<ColumnDef<Row, unknown>[]>(
    () => [
      {
        id: "hotel",
        header: "Referred hotel",
        accessorFn: (r) => `${r.hotels?.hotel_code ?? ""} ${r.hotels?.name ?? ""}`,
        cell: ({ row }) => (
          <span className="text-xs">
            <span className="tabular font-mono">{row.original.hotels?.hotel_code}</span>
            <span className="block text-[var(--muted-foreground)]">
              {row.original.hotels?.name}
            </span>
          </span>
        ),
      },
      {
        id: "terms",
        header: "Commission",
        accessorFn: (r) => r.method,
        cell: ({ row }) =>
          describe(
            row.original.method,
            row.original.value,
            row.original.hotels?.currency ?? "USD",
          ),
      },
      {
        accessorKey: "referred_by",
        header: "Referred by",
        cell: ({ getValue }) => (getValue() as string) || "—",
      },
      {
        accessorKey: "paid_by",
        header: "Paid by",
        cell: ({ getValue }) => (getValue() as string) || "—",
      },
      {
        id: "dates",
        header: "Applies",
        accessorFn: (r) => r.starts_on,
        cell: ({ row }) => (
          <span className="text-xs">
            {shortDate(row.original.starts_on)}
            {row.original.ends_on ? ` → ${shortDate(row.original.ends_on)}` : " → no end"}
          </span>
        ),
      },
      {
        accessorKey: "is_active",
        header: "State",
        cell: ({ getValue }) =>
          (getValue() as boolean) ? (
            <Badge variant="success">Active</Badge>
          ) : (
            <Badge variant="secondary">Stopped</Badge>
          ),
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) => (
          <div className="flex justify-end gap-2">
            <ReferralDialog
              hotels={hotels.data ?? []}
              existing={row.original}
              onDone={referrals.reload}
            />
            <Button size="sm" variant="ghost" onClick={() => toggle(row.original)}>
              {row.original.is_active ? "Stop" : "Start"}
            </Button>
          </div>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hotels.data, referrals.reload],
  );

  const commissionColumns = useMemo<ColumnDef<CommissionRow, unknown>[]>(
    () => [
      {
        accessorKey: "hotel_code",
        header: "Hotel",
        cell: ({ getValue }) => (
          <span className="tabular font-mono text-xs">{getValue() as string}</span>
        ),
      },
      {
        accessorKey: "method",
        header: "How",
        cell: ({ getValue }) => titleCase(String(getValue()).replace("percent_of", "percent of")),
      },
      {
        accessorKey: "approved_minutes",
        header: "Approved hours",
        cell: ({ getValue }) => <span className="tabular">{hours(getValue() as number)}</span>,
      },
      {
        accessorKey: "base_amount",
        header: "Hotel amount",
        cell: ({ getValue }) => <span className="tabular">{money(getValue() as number)}</span>,
      },
      {
        accessorKey: "amount",
        header: "Commission",
        cell: ({ getValue }) => (
          <span className="tabular font-medium text-[var(--success)]">
            {money(getValue() as number)}
          </span>
        ),
      },
    ],
    [],
  );

  if (referrals.loading) return <LoadingState label="Loading referrals" />;
  if (referrals.error) return <ErrorState error={referrals.error} />;

  const earned = (commission.data ?? []).reduce((s, c) => s + Number(c.amount ?? 0), 0);

  return (
    <div className="space-y-6">
      <Alert variant="info">
        <AlertDescription>
          Commission is income for the CRM. It is not deducted from what a hotel is paid, and no
          hotel can see it.
        </AlertDescription>
      </Alert>

      <DataTable
        columns={referralColumns}
        data={referrals.data ?? []}
        searchPlaceholder="Search referrals"
        empty="No referrals set up."
        toolbar={
          <div className="ml-auto">
            <ReferralDialog hotels={hotels.data ?? []} onDone={referrals.reload} />
          </div>
        }
      />

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Commission earned</CardTitle>
            <p className="mt-1 text-sm text-[var(--muted-foreground)]">
              {monthLabel(month)} · worked out when each month is locked.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right">
              <div className="text-xs text-[var(--muted-foreground)]">Total</div>
              <div className="tabular text-xl font-semibold text-[var(--success)]">
                {money(earned)}
              </div>
            </div>
            <MonthNav month={month} onChange={setMonth} />
          </div>
        </CardHeader>
        <CardContent>
          {commission.loading ? (
            <LoadingState label="Working out commission" />
          ) : commission.error ? (
            <ErrorState error={commission.error} />
          ) : (
            <DataTable
              columns={commissionColumns}
              data={commission.data ?? []}
              searchPlaceholder="Search"
              empty="No commission for this month. It is worked out when a month is locked."
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
