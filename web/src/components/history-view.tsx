"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAsync } from "@/hooks/use-async";
import { ErrorState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { dateTime, titleCase } from "@/lib/format";
import type { AuditLog } from "@/lib/database.types";

/*
  The design's History screen: a segmented Action filter and a What select
  above one flush panel, then When / What / Action / Record / Before / After,
  and a count with Previous and Next along the foot of the panel.

  Below 620px every row becomes a block - the time on its own line, then the
  labelled values in three columns - which is what the design's
  `.stack-on-phone` does. It is written here as utilities because the token
  layer carries no table helpers.
*/
const STACK_ROW =
  "max-[621px]:grid max-[621px]:grid-cols-3 max-[621px]:gap-2.5 " +
  "max-[621px]:border-t max-[621px]:border-[var(--line-table)] max-[621px]:px-4 max-[621px]:py-3.5";

const STACK_TH =
  "max-[621px]:col-span-3 max-[621px]:border-0 max-[621px]:p-0! max-[621px]:text-left";

const STACK_TD =
  "max-[621px]:border-0 max-[621px]:p-0! max-[621px]:text-left " +
  "max-[621px]:before:block max-[621px]:before:text-[13px] max-[621px]:before:font-normal " +
  "max-[621px]:before:text-[var(--text-muted)] max-[621px]:before:content-[attr(data-l)]";

const PAGE_SIZE = 50;

/** The design's four Action tabs. An empty value means every action. */
const ACTIONS = [
  { value: "", label: "All" },
  { value: "INSERT", label: "Added" },
  { value: "UPDATE", label: "Changed" },
  { value: "DELETE", label: "Deleted" },
] as const;

/*
  Three chip looks, never colour alone: the word in the chip says what happened.
  Added is the quiet grey, Changed the normal grey, Removed the pale red.
*/
const ACTION_CHIP: Record<
  AuditLog["action"],
  { label: string; variant: "normal" | "quiet" | "attention" }
> = {
  INSERT: { label: "Added", variant: "quiet" },
  UPDATE: { label: "Changed", variant: "normal" },
  DELETE: { label: "Removed", variant: "attention" },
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

/** One stored value as a single short line, so a cell never breaks the row. */
function short(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Empty";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  return text.length > 44 ? `${text.slice(0, 43)}\u2026` : text;
}

function Dash() {
  return <span className="text-[var(--text-muted)]">&mdash;</span>;
}

export function HistoryView({ scope }: { scope: "all" | "own" }) {
  const [table, setTable] = useState("");
  const [action, setAction] = useState<string>("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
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

  /*
    The Action tabs and the search box both sift the rows already loaded; no
    second trip to the server. The search reads the record id and the changed
    values, which is what this screen can actually show - the id is on screen as
    a code, so searching for it is how you find one record's history.
  */
  const needle = query.trim().toLowerCase();
  const rows = useMemo(
    () =>
      (data ?? [])
        .filter((r) => (action ? r.action === action : true))
        .filter((r) => {
          if (!needle) return true;
          const hay = [
            r.table_name,
            r.record_id,
            JSON.stringify(r.old_data ?? ""),
            JSON.stringify(r.new_data ?? ""),
          ]
            .join(" ")
            .toLowerCase();
          return hay.includes(needle);
        }),
    [data, action, needle],
  );

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const shown = rows.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);
  const open = rows.find((r) => r.id === expanded) ?? null;

  /*
    An empty table means one of two different things, and saying the wrong one
    sends somebody looking for a bug: either nothing has been recorded, or the
    filters have hidden everything that has.
  */
  const filtered = Boolean(needle) || Boolean(action) || Boolean(table);
  const emptyText = filtered
    ? "No change matches these filters."
    : scope === "own"
      ? "No changes recorded for your hotel yet."
      : "No changes recorded yet.";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div
          role="group"
          aria-label="Action"
          className="flex w-full flex-wrap gap-1 rounded-[22px] bg-[var(--ground-grey)] p-1 min-[621px]:w-fit min-[621px]:rounded-[24px]"
        >
          {ACTIONS.map((a) => {
            const on = action === a.value;
            return (
              <button
                key={a.label}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setAction(a.value);
                  setPage(0);
                  setExpanded(null);
                }}
                className={cn(
                  "min-h-11 flex-1 rounded-[20px] px-2.5 text-sm font-semibold transition-colors min-[621px]:flex-none min-[621px]:px-4 min-[621px]:text-[15px]",
                  on
                    ? "bg-[var(--black)] text-[var(--surface)]"
                    : "text-[var(--text-soft)] hover:bg-[var(--hour-lines-ground)]",
                )}
              >
                {a.label}
              </button>
            );
          })}
        </div>

        <div className="w-full min-[621px]:w-56">
          <Label htmlFor="history-search">Search</Label>
          <Input
            id="history-search"
            type="search"
            value={query}
            placeholder="Record or value"
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
              setExpanded(null);
            }}
          />
        </div>

        <div className="w-full min-[621px]:w-auto">
          <Label htmlFor="history-what">What</Label>
          <Select
            id="history-what"
            value={table}
            onChange={(e) => {
              setTable(e.target.value);
              setPage(0);
              setExpanded(null);
            }}
            className="mt-1 min-[621px]:w-[220px]"
          >
            <option value="">Everything</option>
            {tables.map((t) => (
              <option key={t} value={t}>
                {titleCase(t)}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <Card className="overflow-hidden">
        <CardHeader className="pb-3">
          <CardTitle>Changes</CardTitle>
        </CardHeader>

        {loading ? (
          <div className="px-[22px] pb-[22px]">
            <LoadingState label="Loading history" />
          </div>
        ) : error ? (
          <div className="px-[22px] pb-[22px]">
            <ErrorState error={error} />
          </div>
        ) : (
          <>
            <Table>
              <THead className="max-[621px]:sr-only">
                <TR className="hover:[&>*]:bg-transparent">
                  <TH scope="col">When</TH>
                  <TH scope="col" className="text-left">
                    What
                  </TH>
                  <TH scope="col" className="text-left">
                    Action
                  </TH>
                  <TH scope="col" className="text-left">
                    Record
                  </TH>
                  <TH scope="col" className="text-left">
                    Before
                  </TH>
                  <TH scope="col" className="text-left">
                    After
                  </TH>
                  <TH scope="col">
                    <span className="sr-only">Detail</span>
                  </TH>
                </TR>
              </THead>
              <TBody>
                {shown.length === 0 ? (
                  <TR>
                    <TD colSpan={7} className="py-10 text-center text-[var(--text-muted)]">
                      {emptyText}
                    </TD>
                  </TR>
                ) : (
                  shown.map((row) => {
                    const chip = ACTION_CHIP[row.action];
                    const fields =
                      row.action === "UPDATE"
                        ? changedFields(row.old_data, row.new_data)
                        : [];
                    const some = fields.slice(0, 2);
                    const more = fields.length - some.length;
                    const isOpen = expanded === row.id;

                    return (
                      <TR key={row.id} className={STACK_ROW}>
                        <TH scope="row" className={cn("font-semibold", STACK_TH)}>
                          {dateTime(row.changed_at)}
                        </TH>

                        <TD data-l="What" className={cn("text-left", STACK_TD)}>
                          <span className="font-medium">{titleCase(row.table_name)}</span>
                          {some.length ? (
                            <span className="block text-[13px] text-[var(--text-muted)]">
                              {some.map((f) => titleCase(f)).join(", ")}
                              {more > 0 ? ` +${more}` : ""}
                            </span>
                          ) : null}
                        </TD>

                        <TD data-l="Action" className={cn("text-left", STACK_TD)}>
                          <Badge variant={chip.variant}>{chip.label}</Badge>
                        </TD>

                        <TD
                          data-l="Record"
                          className={cn(
                            "max-w-[16ch] truncate text-left font-mono text-[13px] max-[621px]:max-w-none max-[621px]:[overflow-wrap:anywhere] max-[621px]:whitespace-normal",
                            STACK_TD,
                          )}
                          title={row.record_id}
                        >
                          {row.record_id}
                        </TD>

                        <TD
                          data-l="Before"
                          className={cn("text-left text-[var(--text-muted)]", STACK_TD)}
                        >
                          {row.action === "INSERT" ? (
                            "New"
                          ) : some.length ? (
                            some.map((f) => (
                              <span key={f} className="block">
                                {short(row.old_data?.[f])}
                              </span>
                            ))
                          ) : (
                            <Dash />
                          )}
                        </TD>

                        <TD
                          data-l="After"
                          className={cn("text-left font-semibold", STACK_TD)}
                        >
                          {some.length ? (
                            some.map((f) => (
                              <span key={f} className="block">
                                {short(row.new_data?.[f])}
                              </span>
                            ))
                          ) : (
                            <Dash />
                          )}
                        </TD>

                        <TD
                          data-l="Detail"
                          className={cn(
                            "text-right max-[621px]:col-span-3 max-[621px]:before:hidden",
                            STACK_TD,
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => setExpanded(isOpen ? null : row.id)}
                            aria-expanded={isOpen}
                            className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[var(--red-hover)] hover:text-[var(--link-hover)] hover:underline max-[621px]:min-h-0"
                          >
                            {isOpen ? (
                              <ChevronDown className="size-4" aria-hidden />
                            ) : (
                              <ChevronRight className="size-4" aria-hidden />
                            )}
                            Detail
                          </button>
                        </TD>
                      </TR>
                    );
                  })
                )}
              </TBody>
            </Table>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line-table)] px-[22px] py-3.5 text-sm text-[var(--text-muted)]">
              <span>
                Showing {shown.length} of {rows.length} change{rows.length === 1 ? "" : "s"}
              </span>
              {pageCount > 1 ? (
                <span className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(Math.max(0, current - 1))}
                    disabled={current === 0}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(Math.min(pageCount - 1, current + 1))}
                    disabled={current >= pageCount - 1}
                  >
                    Next
                  </Button>
                </span>
              ) : null}
            </div>
          </>
        )}
      </Card>

      {open ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle>
              {titleCase(open.table_name)} &middot; {dateTime(open.changed_at)}
            </CardTitle>
            <CardDescription className="font-mono [overflow-wrap:anywhere]">
              {open.record_id}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 min-[1121px]:grid-cols-2">
            <div>
              <div className="mb-1.5 text-[13px] text-[var(--text-muted)]">Before</div>
              <pre className="max-h-72 overflow-auto rounded-[18px] bg-[var(--surface-total)] p-4 text-[13px] leading-relaxed">
                {open.old_data ? JSON.stringify(open.old_data, null, 2) : "\u2014"}
              </pre>
            </div>
            <div>
              <div className="mb-1.5 text-[13px] text-[var(--text-muted)]">After</div>
              <pre className="max-h-72 overflow-auto rounded-[18px] bg-[var(--surface-total)] p-4 text-[13px] leading-relaxed">
                {open.new_data ? JSON.stringify(open.new_data, null, 2) : "\u2014"}
              </pre>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
