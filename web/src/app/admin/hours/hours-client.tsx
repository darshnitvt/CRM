"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Plus, Trash2, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAsync } from "@/hooks/use-async";
import { DataTable } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { MonthNav } from "@/components/month-nav";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { RecordingDialog } from "./recording-dialog";
import { ImportErrors } from "./import-errors";
import { hours, monthEnd, monthStart, shortDate } from "@/lib/format";
import type { MonthStatus, Recording } from "@/lib/database.types";

type Row = Recording & {
  employees: { employee_code: string; full_name: string } | null;
  devices: { device_code: string } | null;
  hotels: { hotel_code: string } | null;
};

export function HoursClient({ initialHotelId }: { initialHotelId: string }) {
  const [hotelId, setHotelId] = useState(initialHotelId);
  const [month, setMonth] = useState(monthStart());
  const [editing, setEditing] = useState<Recording | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const hotels = useAsync(async () => {
    const db = createClient();
    const { data, error } = await db.from("hotels").select("id, hotel_code, name").order("hotel_no");
    if (error) throw new Error(error.message);
    return (data ?? []) as Array<{ id: string; hotel_code: string; name: string }>;
  }, []);

  const { data, error, loading, reload } = useAsync<{ rows: Row[]; lockedStatus: MonthStatus | null }>(
    async () => {
      const db = createClient();

      let query = db
        .from("recordings")
        .select("*, employees(employee_code, full_name), devices(device_code), hotels(hotel_code)")
        .gte("work_date", month)
        .lte("work_date", monthEnd(month))
        .order("work_date", { ascending: false });
      if (hotelId) query = query.eq("hotel_id", hotelId);

      const { data, error } = await query;
      if (error) throw new Error(error.message);

      let lockedStatus: MonthStatus | null = null;
      if (hotelId) {
        const { data: stmt } = await db
          .from("monthly_statements")
          .select("status")
          .eq("hotel_id", hotelId)
          .eq("period_month", month)
          .maybeSingle();
        lockedStatus = (stmt as { status: MonthStatus } | null)?.status ?? null;
      }

      return { rows: (data ?? []) as unknown as Row[], lockedStatus };
    },
    [hotelId, month],
  );

  const isLocked = data?.lockedStatus === "locked";

  async function remove(id: string) {
    if (!confirm("Delete this row of hours? This cannot be undone.")) return;
    const db = createClient();
    const { error } = await db.from("recordings").delete().eq("id", id);
    if (error) {
      alert(
        /locked/i.test(error.message)
          ? "This month is locked, so its hours cannot be deleted."
          : error.message,
      );
    }
    reload();
  }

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
        accessorFn: (r) => r.employees?.employee_code ?? "",
        cell: ({ row }) => (
          <span className="tabular font-mono text-xs">{row.original.employees?.employee_code}</span>
        ),
      },
      {
        id: "hotel",
        header: "Hotel",
        accessorFn: (r) => r.hotels?.hotel_code ?? "",
        cell: ({ row }) => (
          <span className="tabular font-mono text-xs">{row.original.hotels?.hotel_code}</span>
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
      {
        accessorKey: "source",
        header: "Came from",
        cell: ({ getValue }) => (
          <Badge variant="outline" className="text-[11px]">
            {String(getValue())}
          </Badge>
        ),
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) => (
          <div className="flex justify-end gap-1">
            <Button
              size="icon"
              variant="ghost"
              aria-label="Edit"
              disabled={isLocked}
              onClick={() => {
                setEditing(row.original);
                setDialogOpen(true);
              }}
            >
              <Pencil />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Delete"
              disabled={isLocked}
              onClick={() => remove(row.original.id)}
            >
              <Trash2 />
            </Button>
          </div>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isLocked, reload],
  );

  if (loading) return <LoadingState label="Loading hours" />;
  if (error) return <ErrorState error={error} />;

  const rows = data?.rows ?? [];
  const totalMinutes = rows.reduce((m, r) => m + r.total_minutes, 0);
  const approvedMinutes = rows.reduce((m, r) => m + (r.approved_minutes ?? 0), 0);
  const pending = rows.filter((r) => r.approved_minutes == null).length;

  return (
    <div className="space-y-6">
      {isLocked ? (
        <div className="rounded-lg border border-[var(--success)]/35 bg-[var(--success)]/10 px-4 py-3 text-sm">
          This month is locked for the chosen hotel. Its hours and amounts are final and cannot be
          changed. Unlock it on the Amounts screen to correct something.
        </div>
      ) : null}

      {pending > 0 ? (
        <div className="rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/12 px-4 py-3 text-sm text-[var(--warning-foreground)]">
          {pending} row{pending === 1 ? " has" : "s have"} no approved time yet. Only approved hours
          earn an amount, and the month cannot be locked while any are pending.
        </div>
      ) : null}

      <DataTable
        columns={columns}
        data={rows}
        searchPlaceholder="Search hours"
        empty="No hours for this month."
        toolbar={
          <>
            <Select
              aria-label="Filter by hotel"
              value={hotelId}
              onChange={(e) => setHotelId(e.target.value)}
              className="w-56"
            >
              <option value="">All hotels</option>
              {(hotels.data ?? []).map((h) => (
                <option key={h.id} value={h.id}>
                  {h.hotel_code} — {h.name}
                </option>
              ))}
            </Select>
            <MonthNav month={month} onChange={setMonth} />
            <div className="ml-auto flex gap-2">
              <Button variant="outline" asChild>
                <Link href="/admin/hours/upload">
                  <Upload />
                  Upload
                </Link>
              </Button>
              <Button
                disabled={isLocked}
                onClick={() => {
                  setEditing(null);
                  setDialogOpen(true);
                }}
              >
                <Plus />
                Add hours
              </Button>
            </div>
          </>
        }
      />

      <div className="flex flex-wrap gap-6 rounded-xl border bg-[var(--card)] px-5 py-4 text-sm">
        <Total label="Rows" value={String(rows.length)} />
        <Total label="Hours recorded" value={hours(totalMinutes)} />
        <Total label="Hours approved" value={hours(approvedMinutes)} />
        <Total
          label="Approval rate"
          value={totalMinutes ? `${((approvedMinutes / totalMinutes) * 100).toFixed(1)}%` : "—"}
        />
      </div>

      <ImportErrors />

      {dialogOpen ? (
        <RecordingDialog
          hotels={hotels.data ?? []}
          existing={editing}
          open={dialogOpen}
          onClose={() => setDialogOpen(false)}
          onDone={reload}
        />
      ) : null}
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
