"use client";

import { useState } from "react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAsync } from "@/hooks/use-async";
import { Card, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/utils";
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

/* The same stacking the Hours table uses: see hours-client.tsx. */
const STACK = [
  "max-[1121px]:[&_th]:px-1.5 max-[1121px]:[&_td]:px-1.5",
  "max-[1121px]:[&_th]:text-[13px] max-[1121px]:[&_td]:text-[13px]",
  "max-[621px]:[&_thead]:absolute max-[621px]:[&_thead]:[clip-path:inset(50%)]",
  "max-[621px]:[&_tr]:grid max-[621px]:[&_tr]:grid-cols-3 max-[621px]:[&_tr]:gap-2.5",
  "max-[621px]:[&_tr]:border-t max-[621px]:[&_tr]:border-[var(--red-soft-line)]",
  "max-[621px]:[&_tr]:px-4 max-[621px]:[&_tr]:py-3.5",
  "max-[621px]:[&_td]:border-0 max-[621px]:[&_td]:p-0! max-[621px]:[&_td]:text-left",
  "max-[621px]:[&_th]:border-0 max-[621px]:[&_th]:p-0! max-[621px]:[&_th]:text-left",
  "max-[621px]:[&_tbody_th]:col-span-full",
  "[&_td]:border-[var(--red-soft-line)]",
].join(" ");

const L = [
  "max-[621px]:before:block max-[621px]:before:content-[attr(data-l)]",
  "max-[621px]:before:text-[13px] max-[621px]:before:font-normal",
  "max-[621px]:before:text-[var(--text-soft)]",
].join(" ");

const ROWH = "border-t border-[var(--red-soft-line)] py-3 text-sm font-semibold text-[var(--black)]";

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
    <Card tone="attention" className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 pt-[22px] pb-3 max-[621px]:px-4">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex items-center gap-2 text-left"
        >
          {open ? (
            <ChevronDown className="size-4" aria-hidden />
          ) : (
            <ChevronRight className="size-4" aria-hidden />
          )}
          <CardTitle>Rows that failed to save</CardTitle>
          {/* On a pale red panel the design turns every chip white. */}
          {unresolved > 0 ? (
            <Badge variant="attention" className="bg-[var(--surface)]">
              {unresolved}
            </Badge>
          ) : null}
        </button>
        <Button variant="outline" size="sm" onClick={() => setShowResolved((s) => !s)}>
          {showResolved ? "Hide cleared" : "Show cleared"}
        </Button>
      </div>

      {open ? (
        loading ? (
          <p className="px-6 pb-[22px] max-[621px]:px-4 text-sm text-[var(--text-soft)]">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="px-6 pb-[22px] max-[621px]:px-4 text-sm text-[var(--text-soft)]">
            Nothing here. Every row from every import was saved.
          </p>
        ) : (
          <Table className={STACK}>
            <THead>
              <TR>
                <TH>When</TH>
                <TH className="text-left">Came from</TH>
                <TH className="text-left">Row</TH>
                <TH className="text-left">Reason</TH>
                <TH>Change</TH>
              </TR>
            </THead>
            <TBody>
              {rows.map((r) => (
                <TR key={r.id} className="[&:hover>*]:bg-transparent">
                  <TH scope="row" className={ROWH}>
                    {dateTime(r.created_at)}
                  </TH>
                  <TD data-l="Came from" className={cn(L, "text-left")}>
                    {r.import_files?.file_path ??
                      r.import_batches?.name ??
                      r.import_batches?.source ??
                      "—"}
                  </TD>
                  <TD data-l="Row" className={cn(L, "text-left max-[621px]:col-span-full")}>
                    <code className="block max-w-sm overflow-x-auto rounded-lg bg-[var(--surface)] px-2 py-1 font-mono text-[13px] whitespace-nowrap">
                      {JSON.stringify(r.payload)}
                    </code>
                  </TD>
                  <TD data-l="Reason" className={cn(L, "text-left max-[621px]:col-span-full")}>
                    <span className="block min-w-[210px] font-semibold whitespace-normal text-[var(--red-dark)] max-[621px]:min-w-0">
                      {r.reason}
                    </span>
                  </TD>
                  <TD data-l="Change" className={cn(L, "max-[621px]:col-span-full")}>
                    {r.is_resolved ? (
                      <Badge variant="quiet" className="bg-[var(--surface)]">
                        Cleared
                      </Badge>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="max-[621px]:w-full"
                        onClick={() => resolve(r.id)}
                      >
                        <Check /> Clear
                      </Button>
                    )}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )
      ) : null}
    </Card>
  );
}
