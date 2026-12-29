"use client";

import { useState } from "react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAsync } from "@/hooks/use-async";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { dateTime } from "@/lib/format";

type Row = {
  id: string;
  reason: string;
  payload: Record<string, unknown>;
  is_resolved: boolean;
  created_at: string;
  import_batches: { source: string; name: string | null } | null;
  import_files: { file_path: string } | null;
};

/**
 * Rows the database would not take, from an API fetch or an upload.
 * The Super Admin clears each one once it has been dealt with.
 */
export function ImportErrors() {
  const [showResolved, setShowResolved] = useState(false);
  const [open, setOpen] = useState(true);

  const { data, loading, reload } = useAsync<Row[]>(async () => {
    const db = createClient();
    let query = db
      .from("import_errors")
      .select("id, reason, payload, is_resolved, created_at, import_batches(source, name), import_files(file_path)")
      .order("created_at", { ascending: false })
      .limit(200);
    if (!showResolved) query = query.eq("is_resolved", false);

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as Row[];
  }, [showResolved]);

  async function resolve(id: string) {
    const db = createClient();
    await db.from("import_errors").update({ is_resolved: true }).eq("id", id);
    reload();
  }

  const rows = data ?? [];
  const unresolved = rows.filter((r) => !r.is_resolved).length;

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex items-center gap-2 text-left"
        >
          {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
          <CardTitle className="text-base">Rows that could not be saved</CardTitle>
          {unresolved > 0 ? <Badge variant="warning">{unresolved}</Badge> : null}
        </button>
        <Button variant="outline" size="sm" onClick={() => setShowResolved((s) => !s)}>
          {showResolved ? "Hide cleared" : "Show cleared"}
        </Button>
      </CardHeader>

      {open ? (
        <CardContent>
          {loading ? (
            <p className="py-4 text-sm text-[var(--muted-foreground)]">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="py-4 text-sm text-[var(--muted-foreground)]">
              Nothing here. Every row from every import was saved.
            </p>
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>When</TH>
                  <TH>Came from</TH>
                  <TH>Row</TH>
                  <TH>Reason</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {rows.map((r) => (
                  <TR key={r.id}>
                    <TD className="whitespace-nowrap text-xs">{dateTime(r.created_at)}</TD>
                    <TD className="text-xs">
                      {r.import_files?.file_path ?? r.import_batches?.name ?? r.import_batches?.source ?? "—"}
                    </TD>
                    <TD>
                      <code className="block max-w-sm overflow-x-auto whitespace-nowrap rounded bg-[var(--secondary)] px-2 py-1 text-[11px]">
                        {JSON.stringify(r.payload)}
                      </code>
                    </TD>
                    <TD className="text-[var(--destructive)]">{r.reason}</TD>
                    <TD className="text-right">
                      {r.is_resolved ? (
                        <Badge variant="secondary">Cleared</Badge>
                      ) : (
                        <Button size="sm" variant="ghost" onClick={() => resolve(r.id)}>
                          <Check /> Clear
                        </Button>
                      )}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardContent>
      ) : null}
    </Card>
  );
}
