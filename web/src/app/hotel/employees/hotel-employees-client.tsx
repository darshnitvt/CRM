"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAsync } from "@/hooks/use-async";
import { DataTable } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { EmployeeDialog } from "./employee-dialog";
import { shortDate } from "@/lib/format";
import type { Employee } from "@/lib/database.types";

export function HotelEmployeesClient({ hotelId }: { hotelId: string }) {
  const [editing, setEditing] = useState<Employee | null>(null);
  const [open, setOpen] = useState(false);

  const { data, error, loading, reload } = useAsync<Employee[]>(async () => {
    const db = createClient();
    const { data, error } = await db
      .from("employees")
      .select("*")
      .eq("hotel_id", hotelId)
      .order("employee_no");
    if (error) throw new Error(error.message);
    return (data ?? []) as Employee[];
  }, [hotelId]);

  const columns = useMemo<ColumnDef<Employee, unknown>[]>(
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
        accessorKey: "job_title",
        header: "Job",
        cell: ({ getValue }) => (getValue() as string) || "—",
      },
      {
        accessorKey: "joined_on",
        header: "Joined",
        cell: ({ getValue }) => shortDate(getValue() as string),
      },
      {
        accessorKey: "login_email",
        header: "Minute account",
        cell: ({ getValue }) => (
          <span className="text-xs text-[var(--muted-foreground)]">
            {(getValue() as string) || "Not created"}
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
        cell: ({ row }) => (
          <div className="flex justify-end">
            <Button
              size="icon"
              variant="ghost"
              aria-label="Edit"
              onClick={() => {
                setEditing(row.original);
                setOpen(true);
              }}
            >
              <Pencil />
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  if (loading) return <LoadingState label="Loading employees" />;
  if (error) return <ErrorState error={error} />;

  const pending = (data ?? []).filter((e) => e.status === "pending").length;

  return (
    <>
      {pending > 0 ? (
        <div className="mb-4 rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/12 px-4 py-3 text-sm text-[var(--warning-foreground)]">
          {pending} employee{pending === 1 ? " is" : "s are"} waiting for Super Admin approval.
        </div>
      ) : null}

      <DataTable
        columns={columns}
        data={data ?? []}
        searchPlaceholder="Search employees"
        empty="No employees yet. Add your first one."
        toolbar={
          <div className="ml-auto">
            <Button
              onClick={() => {
                setEditing(null);
                setOpen(true);
              }}
            >
              <Plus />
              Add employee
            </Button>
          </div>
        }
      />

      {open ? (
        <EmployeeDialog
          hotelId={hotelId}
          existing={editing}
          open={open}
          onClose={() => setOpen(false)}
          onDone={reload}
        />
      ) : null}
    </>
  );
}
