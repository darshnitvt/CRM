"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Lock, LockOpen } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { rpc, type DailyAmountRow, type MonthlyAmount } from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { DataTable } from "@/components/data-table";
import { MonthNav } from "@/components/month-nav";
import { StatusBadge } from "@/components/status-badge";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { hours, money, monthEnd, monthLabel, monthStart, percent, shortDate } from "@/lib/format";

type Bundle = { summary: MonthlyAmount | null; days: DailyAmountRow[] };

export function AmountsClient({ initialHotelId }: { initialHotelId: string }) {
  const [hotelId, setHotelId] = useState(initialHotelId);
  const [month, setMonth] = useState(monthStart());
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const hotels = useAsync(async () => {
    const db = createClient();
    const { data, error } = await db
      .from("hotels")
      .select("id, hotel_code, name, currency")
      .order("hotel_no");
    if (error) throw new Error(error.message);
    return (data ?? []) as Array<{ id: string; hotel_code: string; name: string; currency: string }>;
  }, []);

  const { data, error, loading, reload } = useAsync<Bundle>(async () => {
    if (!hotelId) return { summary: null, days: [] };
    const db = createClient();
    const [summary, days] = await Promise.all([
      rpc.monthlyAmount(db, { hotelId, month }),
      rpc.dailyAmountReport(db, { hotelId, from: month, to: monthEnd(month) }),
    ]);
    return { summary, days: days ?? [] };
  }, [hotelId, month]);

  const hotel = (hotels.data ?? []).find((h) => h.id === hotelId);
  const currency = data?.summary?.currency ?? hotel?.currency ?? "USD";
  const isLocked = data?.summary?.status === "locked";

  async function lock() {
    setBusy(true);
    setActionError(null);
    try {
      await rpc.lockMonth(createClient(), { hotelId, month });
      reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function unlock() {
    if (!confirm(`Open ${monthLabel(month)} again so it can be corrected?`)) return;
    setBusy(true);
    setActionError(null);
    try {
      await rpc.unlockMonth(createClient(), { hotelId, month });
      reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Select
          aria-label="Choose a hotel"
          value={hotelId}
          onChange={(e) => setHotelId(e.target.value)}
          className="w-64"
        >
          <option value="">Choose a hotel</option>
          {(hotels.data ?? []).map((h) => (
            <option key={h.id} value={h.id}>
              {h.hotel_code} — {h.name}
            </option>
          ))}
        </Select>
        <MonthNav month={month} onChange={setMonth} />

        {hotelId ? (
          <div className="ml-auto">
            {isLocked ? (
              <Button variant="outline" onClick={unlock} disabled={busy}>
                <LockOpen />
                Unlock month
              </Button>
            ) : (
              <Button onClick={lock} disabled={busy || !data?.summary}>
                <Lock />
                Lock month
              </Button>
            )}
          </div>
        ) : null}
      </div>

      {actionError ? (
        <Alert variant="destructive">
          <AlertTitle>That did not work</AlertTitle>
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      ) : null}

      {!hotelId ? (
        <Card>
          <CardContent className="p-10 text-center text-sm text-[var(--muted-foreground)]">
            Choose a hotel to see its daily and monthly amounts.
          </CardContent>
        </Card>
      ) : loading ? (
        <LoadingState label="Working out the amounts" />
      ) : error ? (
        <ErrorState error={error} />
      ) : (
        <>
          <Card>
            <CardContent className="p-5">
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <h2 className="text-base font-semibold">{monthLabel(month)}</h2>
                <StatusBadge value={data?.summary?.status} />
                <Badge variant={isLocked ? "success" : "warning"}>
                  {isLocked ? "Final" : "Estimate"}
                </Badge>
              </div>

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
                  label={isLocked ? "Final amount" : "Estimated amount"}
                  value={money(data?.summary?.total_amount ?? 0, currency)}
                  strong
                />
              </div>

              <p className="mt-4 text-sm text-[var(--muted-foreground)]">
                {isLocked
                  ? "This month is locked. Its hours and amounts cannot change, and its daily amounts are saved."
                  : "This is an estimate from the approved hours so far. It changes as hours arrive, and becomes final when the month is locked."}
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
        </>
      )}
    </div>
  );
}

function Figure({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs text-[var(--muted-foreground)]">{label}</div>
      <div className={`tabular mt-1 font-semibold ${strong ? "text-2xl" : "text-xl"}`}>{value}</div>
    </div>
  );
}
