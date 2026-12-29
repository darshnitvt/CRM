"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Check, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAsync } from "@/hooks/use-async";
import { DataTable } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { SetRateDialog } from "@/app/admin/hotels/[id]/set-rate-dialog";
import { money, shortDate } from "@/lib/format";
import type { Employee, EmployeeStatus } from "@/lib/database.types";

type Row = Employee & {
  hotels: { hotel_code: string; name: string; currency: string } | null;
  rate: number | null;
};

export function EmployeesClient({ initialHotelId }: { initialHotelId: string }) {
  const [hotelId, setHotelId] = useState(initialHotelId);
  const [status, setStatus] = useState<"" | EmployeeStatus>("");

  const hotels = useAsync(async () => {
    const db = createClient();
    const { data, error } = await db
      .from("hotels")
      .select("id, hotel_code, name")
      .order("hotel_no");
    if (error) throw new Error(error.message);
    return data ?? [];
  }, []);

  const { data, error, loading, reload } = useAsync<Row[]>(async () => {
    const db = createClient();

    let query = db
      .from("employees")
      .select("*, hotels(hotel_code, name, currency)")
      .order("employee_code");
    if (hotelId) query = query.eq("hotel_id", hotelId);
    if (status) query = query.eq("status", status);

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    const rows = (data ?? []) as unknown as Row[];

    // Today's rate per employee comes from employee_rates, one call per hotel.
    const hotelIds = [...new Set(rows.map((r) => r.hotel_id))];
    const rateMap = new Map<string, number | null>();
    await Promise.all(
      hotelIds.map(async (id) => {
        const { data: rates } = await db.rpc("employee_rates", { p_hotel_id: id });
        (rates ?? []).forEach((r: { employee_id: string; hourly_rate: number | null }) =>
          rateMap.set(r.employee_id, r.hourly_rate),
        );
      }),
    );

    return rows.map((r) => ({ ...r, rate: rateMap.get(r.id) ?? null }));
  }, [hotelId, status]);

  async function setEmployeeStatus(id: string, next: EmployeeStatus) {
    const db = createClient();
    const { error } = await db.from("employees").update({ status: next }).eq("id", id);
    if (error) alert(error.message);
    reload();
  }

  const columns = useMemo<ColumnDef<Row, unknown>[]>(
    () => [
      {
        accessorKey: "employee_code",
        header: "Employee ID",
        cell: ({ getValue }) => (
          <span className="tabular font-mono text-xs">{getValue() as string}</span>
        ),
      },
      { accessorKey: "full_name", header: "Name" },
      {
        id: "hotel",
        header: "Hotel",
        accessorFn: (r) => r.hotels?.hotel_code ?? "",
        cell: ({ row }) => (
          <span className="text-xs">
            <span className="tabular font-mono">{row.original.hotels?.hotel_code}</span>
            <span className="block text-[var(--muted-foreground)]">
              {row.original.hotels?.name}
            </span>
          </span>
        ),
      },
      { accessorKey: "job_title", header: "Job", cell: ({ getValue }) => (getValue() as string) || "—" },
      {
        accessorKey: "joined_on",
        header: "Joined",
        cell: ({ getValue }) => shortDate(getValue() as string),
      },
      {
        accessorKey: "rate",
        header: "Rate",
        cell: ({ row }) =>
          row.original.rate == null ? (
            <span className="text-[var(--muted-foreground)]">Hotel rate</span>
          ) : (
            <span className="tabular">
              {money(row.original.rate, row.original.hotels?.currency ?? "USD")}
            </span>
          ),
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
          const e = row.original;
          return (
            <div className="flex justify-end gap-2">
              {e.status === "pending" ? (
                <Button size="sm" onClick={() => setEmployeeStatus(e.id, "active")}>
                  <Check /> Approve
                </Button>
              ) : null}
              {e.status === "active" ? (
                <>
                  <SetRateDialog
                    hotelId={e.hotel_id}
                    employeeId={e.id}
                    label="Set own rate"
                    onDone={reload}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setEmployeeStatus(e.id, "inactive")}
                  >
                    <X /> Deactivate
                  </Button>
                </>
              ) : null}
              {e.status === "inactive" ? (
                <Button size="sm" variant="outline" onClick={() => setEmployeeStatus(e.id, "active")}>
                  Reactivate
                </Button>
              ) : null}
            </div>
          );
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reload],
  );

  if (loading) return <LoadingState label="Loading employees" />;
  if (error) return <ErrorState error={error} />;

  const pending = (data ?? []).filter((e) => e.status === "pending").length;

  return (
    <>
      {pending > 0 ? (
        <div className="mb-4 rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/12 px-4 py-3 text-sm text-[var(--warning-foreground)]">
          {pending} employee{pending === 1 ? "" : "s"} waiting for approval. Hours cannot be
          matched to an employee until it is approved.
        </div>
      ) : null}

      <DataTable
        columns={columns}
        data={data ?? []}
        searchPlaceholder="Search employees"
        empty="No employees match these filters."
        toolbar={
          <>
            <Select
              aria-label="Filter by hotel"
              value={hotelId}
              onChange={(e) => setHotelId(e.target.value)}
              className="w-56"
            >
              <option value="">All hotels</option>
              {(hotels.data ?? []).map((h: { id: string; hotel_code: string; name: string }) => (
                <option key={h.id} value={h.id}>
                  {h.hotel_code} — {h.name}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter by status"
              value={status}
              onChange={(e) => setStatus(e.target.value as EmployeeStatus | "")}
              className="w-40"
            >
              <option value="">All statuses</option>
              <option value="pending">Pending</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </>
        }
      />
    </>
  );
}
