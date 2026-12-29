"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { createClient } from "@/lib/supabase/client";
import { rpc, type DailyAmountRow, type MonthlyAmount } from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { DataTable } from "@/components/data-table";
import { MonthNav } from "@/components/month-nav";
import { StatusBadge } from "@/components/status-badge";
import { ErrorState, LoadingState } from "@/components/states";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { hours, money, monthEnd, monthLabel, monthStart, percent, shortDate } from "@/lib/format";

export function HotelAmountsClient({ hotelId }: { hotelId: string; currency?: string }) {
  const [month, setMonth] = useState(monthStart());

  const { data, error, loading } = useAsync<{
    summary: MonthlyAmount | null;
    days: DailyAmountRow[];
  }>(async () => {
    const db = createClient();
    const [summary, days] = await Promise.all([
      rpc.monthlyAmount(db, { hotelId, month }),
      rpc.dailyAmountReport(db, { hotelId, from: month, to: monthEnd(month) }),
    ]);
    return { summary, days: days ?? [] };
  }, [hotelId, month]);

  const currency = data?.summary?.currency ?? "USD";
  const isFinal = data?.summary?.status === "locked";

  const columns = useMemo<ColumnDef<DailyAmountRow, unknown>[]>(
    () => [
      {
        accessorKey: "work_date",
        header: "Day",
        cell: ({ getValue }) => shortDate(getValue() as string),
      },
      {
        accessorKey: "employee_code",
        header: "Employee",
        cell: ({ row }) => (
          <span className="text-xs">
            <span className="tabular font-mono">{row.original.employee_code}</span>
            <span className="block text-[var(--muted-foreground)]">{row.original.full_name}</span>
          </span>
        ),
      },
      {
        accessorKey: "total_minutes",
        header: "Recorded",
        cell: ({ getValue }) => <span className="tabular">{hours(getValue() as number)}</span>,
      },
      {
        accessorKey: "approved_minutes",
        header: "Approved",
        cell: ({ getValue }) => <span className="tabular">{hours(getValue() as number)}</span>,
      },
      {
        accessorKey: "hourly_rate",
        header: "Rate",
        cell: ({ getValue }) => (
          <span className="tabular">{money(getValue() as number | null, currency)}</span>
        ),
      },
      {
        accessorKey: "amount",
        header: "Amount",
        cell: ({ getValue }) => (
          <span className="tabular font-medium">{money(getValue() as number, currency)}</span>
        ),
      },
    ],
    [currency],
  );

  if (loading) return <LoadingState label="Working out your amounts" />;
  if (error) return <ErrorState error={error} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <MonthNav month={month} onChange={setMonth} />
        <StatusBadge value={data?.summary?.status} />
        <Badge variant={isFinal ? "success" : "warning"}>{isFinal ? "Final" : "Estimate"}</Badge>
      </div>

      <Card>
        <CardContent className="p-5">
          <h2 className="mb-4 text-base font-semibold">{monthLabel(month)}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Figure label="Hours recorded" value={hours(data?.summary?.total_minutes ?? 0)} />
            <Figure label="Hours approved" value={hours(data?.summary?.approved_minutes ?? 0)} />
            <Figure
              label="Approval rate"
              value={percent(
                data?.summary?.total_minutes
                  ? ((data.summary.approved_minutes ?? 0) / data.summary.total_minutes) * 100
                  : 0,
              )}
            />
            <Figure
              label={isFinal ? "Final amount" : "Estimated amount"}
              value={money(data?.summary?.total_amount ?? 0, currency)}
              strong
            />
          </div>
          <p className="mt-4 text-sm text-[var(--muted-foreground)]">
            {isFinal
              ? "This month is locked. The amount is final and will not change."
              : "This is an estimate from your approved hours so far. It becomes final when the Super Admin locks the month."}
          </p>
        </CardContent>
      </Card>

      <DataTable
        columns={columns}
        data={data?.days ?? []}
        searchPlaceholder="Search days or employees"
        empty="No approved hours in this month yet."
        pageSize={31}
      />
    </div>
  );
}

function Figure({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs text-[var(--muted-foreground)]">{label}</div>
      <div className={`tabular mt-1 font-semibold ${strong ? "text-2xl" : "text-xl"}`}>{value}</div>
    </div>
  );
}
