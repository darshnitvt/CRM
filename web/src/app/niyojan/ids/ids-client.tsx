"use client";

import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { createClient } from "@/lib/supabase/client";
import { rpc, type NiyojanIdRow } from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { DataTable } from "@/components/data-table";
import { ErrorState, LoadingState } from "@/components/states";
import { Alert, AlertDescription } from "@/components/ui/alert";

export function NiyojanIdsClient() {
  const { data, error, loading } = useAsync<NiyojanIdRow[]>(
    async () => (await rpc.niyojanIds(createClient())) ?? [],
    [],
  );

  const columns = useMemo<ColumnDef<NiyojanIdRow, unknown>[]>(
    () => [
      {
        accessorKey: "hotel_code",
        header: "Hotel ID",
        cell: ({ getValue }) => (
          <span className="tabular font-mono text-xs font-medium">{getValue() as string}</span>
        ),
      },
      {
        accessorKey: "employee_code",
        header: "Employee ID",
        cell: ({ getValue }) => (
          <span className="tabular font-mono text-xs">{(getValue() as string) ?? "—"}</span>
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
    ],
    [],
  );

  if (loading) return <LoadingState label="Loading IDs" />;
  if (error) return <ErrorState error={error} />;

  return (
    <div className="space-y-4">
      <Alert variant="info">
        <AlertDescription>
          These are CRM IDs only. Hotel and employee names, contact details and amounts are not
          available here.
        </AlertDescription>
      </Alert>

      <DataTable
        columns={columns}
        data={data ?? []}
        searchPlaceholder="Search IDs"
        empty="No IDs to show."
        pageSize={50}
      />
    </div>
  );
}
