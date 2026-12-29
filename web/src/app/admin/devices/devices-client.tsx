"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { createClient } from "@/lib/supabase/client";
import { useAsync } from "@/hooks/use-async";
import { DataTable } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { AssignDeviceDialog, NewDeviceDialog } from "./device-dialogs";
import { shortDate } from "@/lib/format";
import type { Device } from "@/lib/database.types";

type Assignment = {
  id: string;
  employee_id: string;
  starts_on: string;
  ends_on: string | null;
  employees: { employee_code: string; full_name: string } | null;
};

type Row = Device & {
  hotels: { hotel_code: string; name: string } | null;
  device_assignments: Assignment[];
};

export function DevicesClient({ initialHotelId }: { initialHotelId: string }) {
  const [hotelId, setHotelId] = useState(initialHotelId);

  const hotels = useAsync(async () => {
    const db = createClient();
    const { data, error } = await db.from("hotels").select("id, hotel_code, name").order("hotel_no");
    if (error) throw new Error(error.message);
    return (data ?? []) as Array<{ id: string; hotel_code: string; name: string }>;
  }, []);

  const { data, error, loading, reload } = useAsync<Row[]>(async () => {
    const db = createClient();
    let query = db
      .from("devices")
      .select(
        "*, hotels(hotel_code, name), device_assignments(id, employee_id, starts_on, ends_on, employees(employee_code, full_name))",
      )
      .order("device_code");
    if (hotelId) query = query.eq("hotel_id", hotelId);

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as Row[];
  }, [hotelId]);

  async function endAssignment(assignmentId: string, deviceId: string) {
    const db = createClient();
    await db
      .from("device_assignments")
      .update({ ends_on: new Date().toISOString().slice(0, 10) })
      .eq("id", assignmentId);
    await db.from("devices").update({ status: "available" }).eq("id", deviceId);
    reload();
  }

  const columns = useMemo<ColumnDef<Row, unknown>[]>(
    () => [
      {
        accessorKey: "device_code",
        header: "Device ID",
        cell: ({ getValue }) => (
          <span className="tabular font-mono text-xs">{getValue() as string}</span>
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
      { accessorKey: "model", header: "Model", cell: ({ getValue }) => (getValue() as string) || "—" },
      {
        accessorKey: "serial_number",
        header: "Serial",
        cell: ({ getValue }) => (
          <span className="text-xs text-[var(--muted-foreground)]">
            {(getValue() as string) || "—"}
          </span>
        ),
      },
      {
        id: "used_by",
        header: "Used by",
        accessorFn: (r) =>
          r.device_assignments?.find((a) => !a.ends_on)?.employees?.employee_code ?? "",
        cell: ({ row }) => {
          const current = row.original.device_assignments?.find((a) => !a.ends_on);
          if (!current) return <span className="text-[var(--muted-foreground)]">Not in use</span>;
          return (
            <span className="text-xs">
              <span className="tabular font-mono">{current.employees?.employee_code}</span>
              <span className="block text-[var(--muted-foreground)]">
                since {shortDate(current.starts_on)}
              </span>
            </span>
          );
        },
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ getValue }) => <StatusBadge value={getValue() as string} />,
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) => {
          const d = row.original;
          const current = d.device_assignments?.find((a) => !a.ends_on);
          return (
            <div className="flex justify-end gap-2">
              {current ? (
                <Button size="sm" variant="ghost" onClick={() => endAssignment(current.id, d.id)}>
                  End use
                </Button>
              ) : (
                <AssignDeviceDialog
                  device={{ id: d.id, device_code: d.device_code, hotel_id: d.hotel_id }}
                  onDone={reload}
                />
              )}
            </div>
          );
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reload],
  );

  if (loading) return <LoadingState label="Loading devices" />;
  if (error) return <ErrorState error={error} />;

  return (
    <DataTable
      columns={columns}
      data={data ?? []}
      searchPlaceholder="Search devices"
      empty="No devices for this hotel yet."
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
          <div className="ml-auto">
            <NewDeviceDialog
              hotels={hotels.data ?? []}
              defaultHotelId={hotelId}
              onDone={reload}
            />
          </div>
        </>
      }
    />
  );
}
