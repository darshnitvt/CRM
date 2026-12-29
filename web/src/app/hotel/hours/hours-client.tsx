"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { createClient } from "@/lib/supabase/client";
import { useAsync } from "@/hooks/use-async";
import { DataTable } from "@/components/data-table";
import { MonthNav } from "@/components/month-nav";
import { StatusBadge } from "@/components/status-badge";
import { ErrorState, LoadingState } from "@/components/states";
import { hours, monthEnd, monthStart, percent, shortDate } from "@/lib/format";
import { approvalRate } from "@/lib/format";
import type { Recording } from "@/lib/database.types";

type Row = Recording & {
  employees: { employee_code: string; full_name: string } | null;
  devices: { device_code: string } | null;
};

export function HotelHoursClient({ hotelId }: { hotelId: string }) {
  const [month, setMonth] = useState(monthStart());

  const { data, error, loading } = useAsync<Row[]>(async () => {
    const db = createClient();
    const { data, error } = await db
      .from("recordings")
      .select("*, employees(employee_code, full_name), devices(device_code)")
      .eq("hotel_id", hotelId)
      .gte("work_date", month)
      .lte("work_date", monthEnd(month))
      .order("work_date", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as Row[];
  }, [hotelId, month]);

  const columns = useMemo<ColumnDef<Row, unknown>[]>(
    () => [
      {
        accessorKey: "work_date",
        header: "Day",
        cell: ({ getValue }) => shortDate(getValue() as string),
      },
      {
        id: "employee",
        header: "Employee",
        accessorFn: (r) => `${r.employees?.employee_code ?? ""} ${r.employees?.full_name ?? ""}`,
        cell: ({ row }) => (
          <span className="text-xs">
            <span className="tabular font-mono">{row.original.employees?.employee_code}</span>
            <span className="block text-[var(--muted-foreground)]">
              {row.original.employees?.full_name}
            </span>
          </span>
        ),
      },
      {
        id: "device",
        header: "Device",
        accessorFn: (r) => r.devices?.device_code ?? "",
        cell: ({ row }) => (
          <span className="tabular font-mono text-xs text-[var(--muted-foreground)]">
            {row.original.devices?.device_code ?? "—"}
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
        cell: ({ getValue }) => (
          <span className="tabular">{hours(getValue() as number | null)}</span>
        ),
      },
      {
        accessorKey: "approval_status",
        header: "Review",
        cell: ({ getValue }) => <StatusBadge value={getValue() as string} />,
      },
    ],
    [],
  );

  if (loading) return <LoadingState label="Loading hours" />;
  if (error) return <ErrorState error={error} />;

  const rows = data ?? [];
  const total = rows.reduce((m, r) => m + r.total_minutes, 0);
  const approved = rows.reduce((m, r) => m + (r.approved_minutes ?? 0), 0);

  return (
    <div className="space-y-5">
      <DataTable
        columns={columns}
        data={rows}
        searchPlaceholder="Search hours"
        empty="No hours recorded in this month."
        toolbar={<MonthNav month={month} onChange={setMonth} />}
      />

      <div className="flex flex-wrap gap-6 rounded-xl border bg-[var(--card)] px-5 py-4">
        <Total label="Hours recorded" value={hours(total)} />
        <Total label="Hours approved" value={hours(approved)} />
        <Total label="Approval rate" value={percent(approvalRate(approved, total))} />
      </div>
    </div>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-[var(--muted-foreground)]">{label}</div>
      <div className="tabular mt-0.5 text-lg font-semibold">{value}</div>
    </div>
  );
}
