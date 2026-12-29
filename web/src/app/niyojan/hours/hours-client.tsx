"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { createClient } from "@/lib/supabase/client";
import { rpc, type NiyojanRecordingRow } from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { DataTable } from "@/components/data-table";
import { MonthNav } from "@/components/month-nav";
import { StatusBadge } from "@/components/status-badge";
import { ErrorState, LoadingState } from "@/components/states";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { approvalRate, monthEnd, monthStart, percent, shortDate } from "@/lib/format";

export function NiyojanHoursClient() {
  const [month, setMonth] = useState(monthStart());
  const [hotelCode, setHotelCode] = useState("");
  const [employeeCode, setEmployeeCode] = useState("");

  const { data, error, loading } = useAsync<NiyojanRecordingRow[]>(
    async () =>
      (await rpc.niyojanRecordings(createClient(), {
        from: month,
        to: monthEnd(month),
        hotelCode: hotelCode.trim() || null,
        employeeCode: employeeCode.trim() || null,
      })) ?? [],
    [month, hotelCode, employeeCode],
  );

  const columns = useMemo<ColumnDef<NiyojanRecordingRow, unknown>[]>(
    () => [
      {
        accessorKey: "work_date",
        header: "Day",
        cell: ({ getValue }) => shortDate(getValue() as string),
      },
      {
        accessorKey: "hotel_code",
        header: "Hotel ID",
        cell: ({ getValue }) => (
          <span className="tabular font-mono text-xs">{getValue() as string}</span>
        ),
      },
      {
        accessorKey: "employee_code",
        header: "Employee ID",
        cell: ({ getValue }) => (
          <span className="tabular font-mono text-xs">{getValue() as string}</span>
        ),
      },
      {
        accessorKey: "device_code",
        header: "Device ID",
        cell: ({ getValue }) => (
          <span className="tabular font-mono text-xs text-[var(--muted-foreground)]">
            {(getValue() as string) ?? "—"}
          </span>
        ),
      },
      {
        accessorKey: "total_hours",
        header: "Total hours",
        cell: ({ getValue }) => (
          <span className="tabular">{Number(getValue() ?? 0).toFixed(2)}</span>
        ),
      },
      {
        accessorKey: "approved_hours",
        header: "Approved hours",
        cell: ({ getValue }) => {
          const v = getValue() as number | null;
          return <span className="tabular">{v == null ? "—" : v.toFixed(2)}</span>;
        },
      },
      {
        accessorKey: "approval_status",
        header: "Review",
        cell: ({ getValue }) => <StatusBadge value={getValue() as string} />,
      },
    ],
    [],
  );

  const rows = data ?? [];
  const total = rows.reduce((s, r) => s + Number(r.total_hours ?? 0), 0);
  const approved = rows.reduce((s, r) => s + Number(r.approved_hours ?? 0), 0);

  return (
    <div className="space-y-5">
      <Alert variant="info">
        <AlertDescription>
          Hours are shown against CRM IDs. No names, hotel details or amounts appear here.
        </AlertDescription>
      </Alert>

      {loading ? (
        <LoadingState label="Loading hours" />
      ) : error ? (
        <ErrorState error={error} />
      ) : (
        <>
          <DataTable
            columns={columns}
            data={rows}
            searchPlaceholder="Search"
            empty="No hours for these filters."
            pageSize={50}
            toolbar={
              <>
                <MonthNav month={month} onChange={setMonth} />
                <Input
                  value={hotelCode}
                  onChange={(e) => setHotelCode(e.target.value)}
                  placeholder="Hotel ID"
                  aria-label="Filter by Hotel ID"
                  className="w-36"
                />
                <Input
                  value={employeeCode}
                  onChange={(e) => setEmployeeCode(e.target.value)}
                  placeholder="Employee ID"
                  aria-label="Filter by Employee ID"
                  className="w-44"
                />
              </>
            }
          />

          <div className="flex flex-wrap gap-6 rounded-xl border bg-[var(--card)] px-5 py-4">
            <Total label="Total hours" value={total.toFixed(2)} />
            <Total label="Approved hours" value={approved.toFixed(2)} />
            <Total label="Approval rate" value={percent(approvalRate(approved, total))} />
          </div>
        </>
      )}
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
