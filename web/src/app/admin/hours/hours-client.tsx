"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAsync } from "@/hooks/use-async";
import { StatusBadge } from "@/components/status-badge";
import { MonthNav } from "@/components/month-nav";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { Card, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { RecordingDialog } from "./recording-dialog";
import { ImportErrors } from "./import-errors";
import { hours, monthEnd, monthStart, shortDate } from "@/lib/format";
import type {
  ApprovalStatus,
  MonthStatus,
  Recording,
  RecordingSource,
} from "@/lib/database.types";

type Row = Recording & {
  employees: { employee_code: string; full_name: string } | null;
  devices: { device_code: string } | null;
  hotels: { hotel_code: string } | null;
};

/*
  The design's .stack-on-phone table, as utilities.

  Up to 620px every row becomes a block: the name on its own line and the rest
  as labelled values in three columns, each label coming from the cell's own
  data-l through content: attr(). Between 621 and 1120px the cells tighten
  instead, and a table still too wide for its panel scrolls inside the panel -
  the page itself never scrolls sideways.
*/
const STACK = [
  "max-[1121px]:[&_th]:px-1.5 max-[1121px]:[&_td]:px-1.5",
  "max-[1121px]:[&_th]:text-[13px] max-[1121px]:[&_td]:text-[13px]",
  "max-[621px]:[&_thead]:absolute max-[621px]:[&_thead]:[clip-path:inset(50%)]",
  "max-[621px]:[&_tr]:grid max-[621px]:[&_tr]:grid-cols-3 max-[621px]:[&_tr]:gap-2.5",
  "max-[621px]:[&_tr]:border-t max-[621px]:[&_tr]:border-[var(--line-table)]",
  "max-[621px]:[&_tr]:px-4 max-[621px]:[&_tr]:py-3.5",
  "max-[621px]:[&_td]:border-0 max-[621px]:[&_td]:p-0! max-[621px]:[&_td]:text-left",
  "max-[621px]:[&_th]:border-0 max-[621px]:[&_th]:p-0! max-[621px]:[&_th]:text-left",
  "max-[621px]:[&_tbody_th]:col-span-full max-[621px]:[&_tfoot_th]:col-span-full",
  "max-[621px]:[&_tfoot_tr]:bg-[var(--surface-total)]",
].join(" ");

/*
  A row header inside the body: the design keeps it dark and 14px, unlike the
  grey 13px column heads the primitive styles by default.
*/
const ROWH = "border-t border-[var(--line-table)] py-3 text-sm font-semibold text-[var(--black)]";

/** On a phone the cell carries its own label, taken from data-l. */
const L = [
  "max-[621px]:before:block max-[621px]:before:content-[attr(data-l)]",
  "max-[621px]:before:text-[13px] max-[621px]:before:font-normal",
  "max-[621px]:before:text-[var(--text-muted)]",
].join(" ");

const SOURCE_LABEL: Record<RecordingSource, string> = {
  api: "API",
  upload: "Upload",
  manual: "Typed",
};

const PAGE_SIZE = 25;

export function HoursClient({ initialHotelId }: { initialHotelId: string }) {
  const [hotelId, setHotelId] = useState(initialHotelId);
  const [month, setMonth] = useState(monthStart());
  const [editing, setEditing] = useState<Recording | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [source, setSource] = useState<"all" | RecordingSource>("all");
  const [show, setShow] = useState<"all" | ApprovalStatus>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);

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

  const rows = data?.rows ?? [];
  const totalMinutes = rows.reduce((m, r) => m + r.total_minutes, 0);
  const approvedMinutes = rows.reduce((m, r) => m + (r.approved_minutes ?? 0), 0);
  const pending = rows.filter((r) => r.approved_minutes == null).length;

  const q = search.trim().toLowerCase();
  const filtered = rows.filter((r) => {
    if (source !== "all" && r.source !== source) return false;
    if (show !== "all" && r.approval_status !== show) return false;
    if (!q) return true;
    return (
      (r.employees?.full_name ?? "").toLowerCase().includes(q) ||
      (r.employees?.employee_code ?? "").toLowerCase().includes(q) ||
      (r.devices?.device_code ?? "").toLowerCase().includes(q) ||
      (r.hotels?.hotel_code ?? "").toLowerCase().includes(q)
    );
  });

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const shown = filtered.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);

  return (
    <div className="flex flex-col gap-[22px]">
      <div className="flex flex-wrap justify-end gap-2.5 max-[621px]:w-full max-[621px]:[&>*]:flex-1">
        <Button variant="outline" asChild>
          <Link href="/admin/hours/upload">
            <Upload />
            Upload hours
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
          Type hours
        </Button>
      </div>

      {loading ? <LoadingState label="Loading hours" /> : null}
      {error ? <ErrorState error={error} /> : null}

      {!loading && !error ? (
        <>
          <div className="grid grid-cols-4 gap-3.5 max-[901px]:grid-cols-2 max-[621px]:gap-2.5">
            <Tile
              dark
              label="Hours recorded"
              value={hours(totalMinutes)}
              note={`${rows.length} recording${rows.length === 1 ? "" : "s"}`}
            />
            <Tile
              label="Approved"
              value={hours(approvedMinutes)}
              note={
                totalMinutes
                  ? `${((approvedMinutes / totalMinutes) * 100).toFixed(1)}%`
                  : "No hours yet"
              }
            />
            <Tile
              label="To review"
              value={String(pending)}
              note="Approved hours are empty"
            />
            <Tile
              label="In this view"
              value={String(filtered.length)}
              note={`of ${rows.length} recording${rows.length === 1 ? "" : "s"}`}
            />
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <Segmented
              label="Source"
              value={source}
              onChange={(v) => {
                setSource(v as "all" | RecordingSource);
                setPage(0);
              }}
              options={[
                { value: "all", label: "All" },
                { value: "api", label: "API" },
                { value: "upload", label: "Upload" },
                { value: "manual", label: "Typed" },
              ]}
            />

            <div className="flex flex-wrap items-end gap-3 max-[621px]:w-full max-[621px]:[&>*]:flex-1 max-[621px]:[&>*]:basis-[130px]">
              <div>
                <Label htmlFor="hours-hotel">Hotel</Label>
                <Select
                  id="hours-hotel"
                  value={hotelId}
                  onChange={(e) => {
                    setHotelId(e.target.value);
                    setPage(0);
                  }}
                  className="mt-1 w-[190px] max-[621px]:w-full"
                >
                  <option value="">All hotels</option>
                  {(hotels.data ?? []).map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.hotel_code} — {h.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="hours-show">Show</Label>
                <Select
                  id="hours-show"
                  value={show}
                  onChange={(e) => {
                    setShow(e.target.value as "all" | ApprovalStatus);
                    setPage(0);
                  }}
                  className="mt-1 w-[190px] max-[621px]:w-full"
                >
                  <option value="all">Everything</option>
                  <option value="pending">To review</option>
                  <option value="partial">Part approved</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                </Select>
              </div>

              <div>
                <Label htmlFor="hours-search">Find</Label>
                <Input
                  id="hours-search"
                  type="search"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(0);
                  }}
                  placeholder="Employee, ID or device"
                  className="mt-1 w-[190px] max-[621px]:w-full"
                />
              </div>

              <div className="max-[621px]:basis-full!">
                <span className="mb-1 block text-[13px] leading-none text-[var(--text-muted)]">
                  Month
                </span>
                <MonthNav
                  month={month}
                  onChange={(m) => {
                    setMonth(m);
                    setPage(0);
                  }}
                />
              </div>
            </div>
          </div>

          {isLocked ? (
            <Alert variant="info">
              This month is locked for the chosen hotel. Its hours and amounts are final and cannot
              be changed. Unlock it on the Amounts screen to correct something.
            </Alert>
          ) : null}

          {pending > 0 ? (
            <Alert variant="warning">
              {pending} row{pending === 1 ? " has" : "s have"} no approved time yet. Only approved
              hours earn an amount, and the month cannot be locked while any are pending.
            </Alert>
          ) : null}

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 pt-[22px] pb-3 max-[621px]:px-4">
              <CardTitle>Recordings</CardTitle>
              <span className="text-[13px] text-[var(--text-muted)]">
                One row per employee, device and day
              </span>
            </div>

            {shown.length === 0 ? (
              <p className="px-6 pb-[22px] max-[621px]:px-4 text-sm text-[var(--text-muted)]">
                No hours match this. Try another month, another hotel, or clear the filters.
              </p>
            ) : (
              <Table className={STACK}>
                <THead>
                  <TR>
                    <TH>Date</TH>
                    <TH className="text-left">Employee</TH>
                    <TH className="text-left">Hotel</TH>
                    <TH className="text-left">Device</TH>
                    <TH>Recorded</TH>
                    <TH>Approved</TH>
                    <TH>Status</TH>
                    <TH className="text-left">Source</TH>
                    <TH>Change</TH>
                  </TR>
                </THead>
                <TBody>
                  {shown.map((r) => (
                    <TR key={r.id}>
                      <TH scope="row" className={ROWH}>
                        {shortDate(r.work_date)}
                      </TH>
                      <TD data-l="Employee" className={cn(L, "text-left")}>
                        {r.employees?.full_name ?? "—"}
                        <span className="block text-[13px] text-[var(--text-muted)]">
                          {r.employees?.employee_code ?? "—"}
                        </span>
                      </TD>
                      <TD data-l="Hotel" className={cn(L, "text-left font-mono text-[13px]")}>
                        {r.hotels?.hotel_code ?? "—"}
                      </TD>
                      <TD data-l="Device" className={cn(L, "text-left font-mono text-[13px]")}>
                        {r.devices?.device_code ?? "—"}
                      </TD>
                      <TD data-l="Recorded" className={L}>
                        {hours(r.total_minutes)}
                      </TD>
                      <TD data-l="Approved" className={L}>
                        {r.approved_minutes == null ? (
                          <span className="text-[var(--text-muted)]">Empty</span>
                        ) : (
                          hours(r.approved_minutes)
                        )}
                      </TD>
                      <TD data-l="Status" className={L}>
                        <StatusBadge value={r.approval_status} />
                      </TD>
                      <TD data-l="Source" className={cn(L, "text-left")}>
                        {SOURCE_LABEL[r.source] ?? r.source}
                      </TD>
                      <TD data-l="Change" className={L}>
                        <span className="flex justify-end gap-2 max-[621px]:justify-stretch">
                          <Button
                            size="sm"
                            variant={r.approved_minutes == null ? "default" : "outline"}
                            disabled={isLocked}
                            onClick={() => {
                              setEditing(r);
                              setDialogOpen(true);
                            }}
                          >
                            {r.approved_minutes == null ? <Check /> : <Pencil />}
                            {r.approved_minutes == null ? "Review" : "Edit"}
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Delete the hours of ${r.work_date}`}
                            disabled={isLocked}
                            onClick={() => remove(r.id)}
                          >
                            <Trash2 />
                          </Button>
                        </span>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}

            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-[var(--line-table)] px-6 py-3.5 max-[621px]:px-4">
              <span className="text-sm text-[var(--text-muted)]">
                Showing {shown.length} of {filtered.length} recording
                {filtered.length === 1 ? "" : "s"}
              </span>
              <span className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={current === 0}
                  onClick={() => setPage(current - 1)}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={current >= pageCount - 1}
                  onClick={() => setPage(current + 1)}
                >
                  Next
                </Button>
              </span>
            </div>
          </Card>

          <div className="grid gap-[22px] min-[1121px]:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)] min-[1121px]:items-start">
            <ImportErrors />

            <Card tone="grey" className="p-[22px]">
              <CardTitle>Type hours</CardTitle>
              <p className="mt-3 text-[var(--text-soft)]">
                Hours arrive by API or by upload. Anything missing can be typed in by hand, one
                employee, device and day at a time.
              </p>
              <Button
                className="mt-4 w-full"
                disabled={isLocked}
                onClick={() => {
                  setEditing(null);
                  setDialogOpen(true);
                }}
              >
                <Plus />
                Type hours
              </Button>
              <p className="mt-3 text-sm text-[var(--text-soft)]">
                Approved hours can never be more than recorded hours.
              </p>
            </Card>
          </div>
        </>
      ) : null}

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

/** The design's .tiles: four figures, the first one on black. */
function Tile({
  label,
  value,
  note,
  dark,
}: {
  label: string;
  value: string;
  note?: string;
  dark?: boolean;
}) {
  const muted = dark ? "text-[var(--on-black-muted)]" : "text-[var(--text-muted)]";
  return (
    <div
      className={cn(
        "rounded-[20px] border px-5 py-4 max-[621px]:px-3.5 max-[621px]:py-3.5",
        dark
          ? "border-[var(--black)] bg-[var(--black)] text-[var(--surface)]"
          : "border-[var(--line)] bg-[var(--surface)]",
      )}
    >
      <span className={cn("block text-[13px]", muted)}>{label}</span>
      <span className="tabular block font-display text-[28px] leading-[1.25] font-semibold tracking-[-0.02em] max-[621px]:text-[22px]">
        {value}
      </span>
      {note ? <span className={cn("block text-[13px]", muted)}>{note}</span> : null}
    </div>
  );
}

/** The design's .segmented: one choice at a time, the chosen one on black. */
function Segmented({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex w-fit flex-wrap gap-1 rounded-[24px] bg-[var(--ground-grey)] p-1 max-[621px]:w-full max-[621px]:rounded-[22px]"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "min-h-11 rounded-[20px] px-4 font-semibold max-[621px]:flex-auto max-[621px]:px-2.5 max-[621px]:text-sm",
            value === o.value
              ? "bg-[var(--black)] text-[var(--surface)]"
              : "text-[var(--text-soft)]",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
