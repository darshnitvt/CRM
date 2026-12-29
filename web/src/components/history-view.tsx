"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { ChevronDown, ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAsync } from "@/hooks/use-async";
import { DataTable } from "@/components/data-table";
import { ErrorState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { dateTime, titleCase } from "@/lib/format";
import type { AuditLog } from "@/lib/database.types";

const ACTION_VARIANT: Record<string, "success" | "secondary" | "destructive"> = {
  INSERT: "success",
  UPDATE: "secondary",
  DELETE: "destructive",
};

/** Which fields actually changed between two versions of a row. */
function changedFields(
  oldData: Record<string, unknown> | null,
  newData: Record<string, unknown> | null,
): string[] {
  if (!oldData || !newData) return [];
  const keys = new Set([...Object.keys(oldData), ...Object.keys(newData)]);
  const out: string[] = [];
  for (const k of keys) {
    if (k === "updated_at") continue;
    if (JSON.stringify(oldData[k]) !== JSON.stringify(newData[k])) out.push(k);
  }
  return out;
}

export function HistoryView({ scope }: { scope: "all" | "own" }) {
  const [table, setTable] = useState("");
  const [expanded, setExpanded] = useState<number | null>(null);

  const { data, error, loading } = useAsync<AuditLog[]>(async () => {
    const db = createClient();
    let query = db
      .from("audit_logs")
      .select("*")
      .order("changed_at", { ascending: false })
      .limit(500);
    if (table) query = query.eq("table_name", table);

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []) as AuditLog[];
  }, [table]);

  const tables = useMemo(
    () => [...new Set((data ?? []).map((r) => r.table_name))].sort(),
    [data],
  );

  const columns = useMemo<ColumnDef<AuditLog, unknown>[]>(
    () => [
      {
        accessorKey: "changed_at",
        header: "When",
        cell: ({ getValue }) => (
          <span className="whitespace-nowrap text-xs">{dateTime(getValue() as string)}</span>
        ),
      },
      {
        accessorKey: "table_name",
        header: "What",
        cell: ({ getValue }) => (
          <span className="text-sm">{titleCase(getValue() as string)}</span>
        ),
      },
      {
        accessorKey: "action",
        header: "Change",
        cell: ({ getValue }) => {
          const a = String(getValue());
          return (
            <Badge variant={ACTION_VARIANT[a] ?? "secondary"}>
              {a === "INSERT" ? "Added" : a === "UPDATE" ? "Changed" : "Removed"}
            </Badge>
          );
        },
      },
      {
        id: "fields",
        header: "Fields",
        cell: ({ row }) => {
          const fields = changedFields(row.original.old_data, row.original.new_data);
          if (row.original.action !== "UPDATE") return <span className="text-xs">—</span>;
          return (
            <span className="text-xs text-[var(--muted-foreground)]">
              {fields.length ? fields.slice(0, 3).join(", ") : "—"}
              {fields.length > 3 ? ` +${fields.length - 3}` : ""}
            </span>
          );
        },
      },
      {
        id: "detail",
        header: "",
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() =>
              setExpanded((e) => (e === row.original.id ? null : row.original.id))
            }
            className="flex items-center gap-1 text-xs text-[var(--primary)] hover:underline"
          >
            {expanded === row.original.id ? (
              <ChevronDown className="size-3" />
            ) : (
              <ChevronRight className="size-3" />
            )}
            Detail
          </button>
        ),
      },
    ],
    [expanded],
  );

  if (loading) return <LoadingState label="Loading history" />;
  if (error) return <ErrorState error={error} />;

  const rows = data ?? [];
  const open = rows.find((r) => r.id === expanded) ?? null;

  return (
    <div className="space-y-4">
      <DataTable
        columns={columns}
        data={rows}
        searchPlaceholder="Search history"
        empty={
          scope === "own"
            ? "No changes recorded for your hotel yet."
            : "No changes recorded yet."
        }
        pageSize={50}
        toolbar={
          <Select
            aria-label="Filter by table"
            value={table}
            onChange={(e) => setTable(e.target.value)}
            className="w-56"
          >
            <option value="">Everything</option>
            {tables.map((t) => (
              <option key={t} value={t}>
                {titleCase(t)}
              </option>
            ))}
          </Select>
        }
      />

      {open ? (
        <div className="rounded-xl border bg-[var(--card)] p-5">
          <h3 className="mb-3 text-sm font-semibold">
            {titleCase(open.table_name)} · {dateTime(open.changed_at)}
          </h3>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <div className="mb-1 text-xs font-medium text-[var(--muted-foreground)]">Before</div>
              <pre className="max-h-72 overflow-auto rounded-lg bg-[var(--secondary)] p-3 text-[11px]">
                {open.old_data ? JSON.stringify(open.old_data, null, 2) : "—"}
              </pre>
            </div>
            <div>
              <div className="mb-1 text-xs font-medium text-[var(--muted-foreground)]">After</div>
              <pre className="max-h-72 overflow-auto rounded-lg bg-[var(--secondary)] p-3 text-[11px]">
                {open.new_data ? JSON.stringify(open.new_data, null, 2) : "—"}
              </pre>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
