"use client";

import * as React from "react";
import { ArrowLeft, Check, Lock, LockOpen, Pencil, Search, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { rpc, type HotelAmountRow, type MonthlyAmount } from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { StatusBadge } from "@/components/status-badge";
import { PeriodPicker } from "@/components/period-picker";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TFoot, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { approvalRate, hours, money, monthLabel, percent, shortDate } from "@/lib/format";
import { describeRange, isoDate, resolveRange, type RangeKind } from "@/lib/report-range";

type Recording = {
  id: string;
  employee_id: string;
  work_date: string;
  total_minutes: number;
  approved_minutes: number | null;
  employee_code: string;
  full_name: string;
};

const today = () => isoDate();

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

/** On a phone the cell carries its own label, taken from data-l. */
const L = [
  "max-[621px]:before:block max-[621px]:before:content-[attr(data-l)]",
  "max-[621px]:before:text-[13px] max-[621px]:before:font-normal",
  "max-[621px]:before:text-[var(--text-muted)]",
].join(" ");

/*
  A row header inside the body: the design keeps it dark and 14px, unlike the
  grey 13px column heads the primitive styles by default.
*/
const ROWH = "border-t border-[var(--line-table)] py-3 text-sm font-semibold text-[var(--black)]";

/** Columns the design drops below 1121px rather than squeezing. */
const DESKTOP_ONLY = "max-[1121px]:hidden";

/**
 * The amount exactly as the database computes it: round(minutes / 60 * rate, 2),
 * half away from zero, on exact decimals.
 *
 * Doing this in binary floating point disagrees with Postgres numeric on about
 * 3% of minute/rate pairs -- the screen showed 99.57 where the database stored
 * 99.58. Working in whole cents with integer arithmetic removes the gap, so the
 * preview while editing always matches the figure that will be saved.
 */
function previewAmount(minutes: number, rate: number | string): number {
  const cents = Math.round(Number(rate) * 100);
  const n = minutes * cents;
  const q = Math.floor(n / 60);
  const r = n - q * 60;
  return (q + (r * 2 >= 60 ? 1 : 0)) / 100;
}

export function AmountsClient({ initialHotelId }: { initialHotelId: string }) {
  const [kind, setKind] = React.useState<RangeKind>("month");
  const [anchor, setAnchor] = React.useState(today);
  const [customFrom, setCustomFrom] = React.useState(today);
  const [customTo, setCustomTo] = React.useState(today);
  const [search, setSearch] = React.useState("");
  const [hotelId, setHotelId] = React.useState(initialHotelId);

  const { from, to } = resolveRange(kind, anchor, customFrom, customTo);

  const list = useAsync<HotelAmountRow[]>(
    () => rpc.hotelAmounts(createClient(), { from, to }),
    [from, to],
  );

  const rows = list.data ?? [];
  const q = search.trim().toLowerCase();
  const shown = q
    ? rows.filter(
        (r) =>
          r.hotel_name.toLowerCase().includes(q) ||
          r.hotel_code.toLowerCase().includes(q) ||
          (r.city ?? "").toLowerCase().includes(q),
      )
    : rows;

  const chosen = rows.find((r) => r.hotel_id === hotelId) ?? null;

  if (hotelId && chosen) {
    return (
      <HotelAmounts
        hotel={chosen}
        from={from}
        to={to}
        kind={kind}
        onBack={() => setHotelId("")}
        onChanged={list.reload}
      />
    );
  }

  const totals = shown.reduce(
    (a, r) => ({
      total: a.total + Number(r.total_minutes),
      approved: a.approved + Number(r.approved_minutes),
    }),
    { total: 0, approved: 0 },
  );
  const currencies = Array.from(new Set(shown.map((r) => r.currency)));
  const oneCurrency = currencies.length === 1 ? currencies[0] : null;
  const totalAmount = shown.reduce((a, r) => a + Number(r.amount), 0);

  return (
    <div className="flex flex-col gap-[22px]">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PeriodPicker
          kind={kind}
          anchor={anchor}
          customFrom={customFrom}
          customTo={customTo}
          onKind={setKind}
          onAnchor={setAnchor}
          onCustomFrom={setCustomFrom}
          onCustomTo={setCustomTo}
          idPrefix="amounts"
        />

        <div className="max-[621px]:w-full">
          <Label htmlFor="amounts-search">Find a hotel</Label>
          <div className="relative mt-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden
            />
            <Input
              id="amounts-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name, ID or city"
              className="w-[220px] pl-10 max-[621px]:w-full"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-3.5 max-[901px]:grid-cols-2 max-[621px]:gap-2.5">
        <Tile
          dark
          label="Amount"
          value={oneCurrency ? money(totalAmount, oneCurrency) : "—"}
          note={
            oneCurrency
              ? `Estimate until each month is locked`
              : "More than one currency, so no total"
          }
        />
        <Tile
          label="Approved hours"
          value={hours(totals.approved)}
          note={`of ${hours(totals.total)}`}
        />
        <Tile
          label="Approval rate"
          value={percent(approvalRate(totals.approved, totals.total))}
          note={describeRange(from, to)}
        />
        <Tile
          label="Hotels"
          value={String(shown.length)}
          note={q ? `of ${rows.length} searched` : "In this period"}
        />
      </div>

      {list.loading ? <LoadingState label="Working out the amounts" /> : null}
      {list.error ? <ErrorState error={list.error} /> : null}

      {!list.loading && !list.error ? (
        shown.length === 0 ? (
          <EmptyState
            title={q ? "No hotel matches that" : "No hotels yet"}
            detail={q ? "Try part of the name, the hotel ID, or the city." : "Add a hotel first."}
          />
        ) : (
          <>
            <Card className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 pt-[22px] pb-3 max-[621px]:px-4">
                <CardTitle>Hotels, {describeRange(from, to)}</CardTitle>
                <span className="text-[13px] text-[var(--text-muted)]">
                  Approved hours x the hourly rate
                </span>
              </div>

              <Table className={STACK}>
                <THead>
                  <TR>
                    <TH>Hotel</TH>
                    <TH className="text-left">City</TH>
                    <TH className={DESKTOP_ONLY}>Status</TH>
                    <TH className={DESKTOP_ONLY}>Employees</TH>
                    <TH>Recorded</TH>
                    <TH>Approved</TH>
                    <TH>Approval rate</TH>
                    <TH className={DESKTOP_ONLY}>Rate / hour</TH>
                    <TH>Amount</TH>
                    <TH>State</TH>
                    <TH>Open</TH>
                  </TR>
                </THead>
                <TBody>
                  {shown.map((r) => {
                    const allLocked = r.total_months > 0 && r.locked_months >= r.total_months;
                    return (
                      <TR key={r.hotel_id}>
                        <TH scope="row" className={ROWH}>
                          <span className="flex items-center gap-3">
                            <span
                              aria-hidden
                              className="grid size-9 flex-none place-items-center rounded-xl bg-[var(--chip-normal)] font-display text-[13px] font-semibold text-[var(--chip-normal-text)]"
                            >
                              {initialsOf(r.hotel_name)}
                            </span>
                            <span>
                              {r.hotel_name}
                              <span className="block font-mono text-[13px] font-normal text-[var(--text-muted)]">
                                {r.hotel_code}
                              </span>
                            </span>
                          </span>
                        </TH>
                        <TD data-l="City" className={cn(L, "text-left")}>
                          {r.city ?? "—"}
                        </TD>
                        <TD data-l="Status" className={cn(L, DESKTOP_ONLY)}>
                          <StatusBadge value={r.status} />
                        </TD>
                        <TD data-l="Employees" className={cn(L, DESKTOP_ONLY)}>
                          {r.employees}
                        </TD>
                        <TD data-l="Recorded" className={L}>
                          {hours(r.total_minutes)}
                        </TD>
                        <TD data-l="Approved" className={L}>
                          {hours(r.approved_minutes)}
                        </TD>
                        <TD data-l="Approval rate" className={L}>
                          <RateBar value={Number(r.approval_rate)} />
                        </TD>
                        <TD data-l="Rate / hour" className={cn(L, DESKTOP_ONLY)}>
                          {money(r.hourly_rate, r.currency)}
                        </TD>
                        <TD data-l="Amount" className={cn(L, "font-semibold")}>
                          {money(Number(r.amount), r.currency)}
                        </TD>
                        <TD data-l="State" className={L}>
                          {/* The amount is final only when every month the
                              period touches has been locked. */}
                          <Badge variant={allLocked ? "normal" : "quiet"}>
                            {allLocked
                              ? "Final"
                              : r.locked_months > 0
                                ? `${r.locked_months}/${r.total_months} locked`
                                : "Estimate"}
                          </Badge>
                        </TD>
                        <TD data-l="Open" className={L}>
                          <span className="flex justify-end max-[621px]:justify-stretch">
                            <Button
                              size="sm"
                              variant="outline"
                              className="max-[621px]:w-full"
                              onClick={() => setHotelId(r.hotel_id)}
                            >
                              <Pencil />
                              Hours
                            </Button>
                          </span>
                        </TD>
                      </TR>
                    );
                  })}
                </TBody>
                <TFoot>
                  <TR className="[&:hover>*]:bg-[var(--surface-total)]">
                    <TH
                      scope="row"
                      className="border-t border-[var(--line-table)] bg-[var(--surface-total)] py-3 text-sm font-semibold text-[var(--black)]"
                    >
                      All hotels
                    </TH>
                    <TD className="text-left" />
                    <TD className={DESKTOP_ONLY} />
                    <TD className={DESKTOP_ONLY} />
                    <TD data-l="Recorded" className={L}>
                      {hours(totals.total)}
                    </TD>
                    <TD data-l="Approved" className={L}>
                      {hours(totals.approved)}
                    </TD>
                    <TD data-l="Approval rate" className={L}>
                      {percent(approvalRate(totals.approved, totals.total))}
                    </TD>
                    <TD className={DESKTOP_ONLY} />
                    <TD data-l="Amount" className={L}>
                      {oneCurrency ? money(totalAmount, oneCurrency) : "—"}
                    </TD>
                    <TD />
                    <TD />
                  </TR>
                </TFoot>
              </Table>

              <p className="border-t border-[var(--line-table)] px-6 py-3.5 max-[621px]:px-4 text-sm text-[var(--text-muted)]">
                {shown.length} hotel{shown.length === 1 ? "" : "s"} · {hours(totals.total)} hours
                recorded, {hours(totals.approved)} approved
                {oneCurrency ? ` · ${money(totalAmount, oneCurrency)} in total` : ""}
                {currencies.length > 1
                  ? " · hotels here use more than one currency, so no total is shown"
                  : ""}
                .
              </p>
            </Card>
          </>
        )
      ) : null}
    </div>
  );
}

/**
 * One hotel, for the chosen period: its figures, its approved hours (editable
 * while the month is open), and the lock.
 *
 * Editing changes recordings.approved_minutes, and the amount follows from it.
 * The amount itself is never typed, so it always equals approved hours x rate.
 * A locked month is refused by the database, not merely by this screen.
 */
function HotelAmounts({
  hotel,
  from,
  to,
  kind,
  onBack,
  onChanged,
}: {
  hotel: HotelAmountRow;
  from: string;
  to: string;
  kind: RangeKind;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState("");
  const [search, setSearch] = React.useState("");

  // The calendar month the lock acts on: the one the period starts in.
  const lockMonth = `${from.slice(0, 7)}-01`;

  const summary = useAsync<MonthlyAmount>(
    () => rpc.monthlyAmount(createClient(), { hotelId: hotel.hotel_id, month: lockMonth }),
    [hotel.hotel_id, lockMonth],
  );

  const recordings = useAsync<Recording[]>(async () => {
    const db = createClient();
    const { data, error } = await db
      .from("recordings")
      .select("id, employee_id, work_date, total_minutes, approved_minutes")
      .eq("hotel_id", hotel.hotel_id)
      .gte("work_date", from)
      .lte("work_date", to)
      .order("work_date", { ascending: false });
    if (error) throw new Error(error.message);

    const list = data ?? [];
    const ids = Array.from(new Set(list.map((r) => r.employee_id)));
    if (ids.length === 0) return [];

    // Fetched separately rather than embedded: recordings reaches employees
    // through a composite key, which PostgREST will not embed on.
    const { data: emps, error: empErr } = await db
      .from("employees")
      .select("id, employee_code, full_name")
      .in("id", ids);
    if (empErr) throw new Error(empErr.message);

    const byId = new Map((emps ?? []).map((e) => [e.id, e]));
    return list.map((r) => ({
      ...r,
      employee_code: byId.get(r.employee_id)?.employee_code ?? "—",
      full_name: byId.get(r.employee_id)?.full_name ?? "—",
    })) as Recording[];
  }, [hotel.hotel_id, from, to]);

  const isLocked = summary.data?.status === "locked";
  const currency = summary.data?.currency ?? hotel.currency;
  const periodIsOneMonth = kind === "month";

  async function save(r: Recording) {
    const h = Number(draft);
    if (draft.trim() === "" || Number.isNaN(h) || h < 0) {
      setActionError("Enter the approved hours as a number, for example 7.5.");
      return;
    }
    const minutes = Math.round(h * 60);
    if (minutes > r.total_minutes) {
      setActionError(
        `Approved hours cannot be more than the ${hours(r.total_minutes)} recorded on that day.`,
      );
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const { error } = await createClient()
        .from("recordings")
        .update({ approved_minutes: minutes })
        .eq("id", r.id);
      if (error) throw new Error(error.message);
      setEditing(null);
      recordings.reload();
      summary.reload();
      onChanged();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function lock() {
    setBusy(true);
    setActionError(null);
    try {
      await rpc.lockMonth(createClient(), { hotelId: hotel.hotel_id, month: lockMonth });
      summary.reload();
      onChanged();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function unlock() {
    if (!confirm(`Open ${monthLabel(lockMonth)} again so it can be corrected?`)) return;
    setBusy(true);
    setActionError(null);
    try {
      await rpc.unlockMonth(createClient(), { hotelId: hotel.hotel_id, month: lockMonth });
      summary.reload();
      onChanged();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const all = recordings.data ?? [];
  const q = search.trim().toLowerCase();
  const list = q
    ? all.filter(
        (r) =>
          r.full_name.toLowerCase().includes(q) ||
          r.employee_code.toLowerCase().includes(q) ||
          r.work_date.includes(q),
      )
    : all;

  /*
    What the typed hours come to while they are being typed. This is the same
    arithmetic the saved row shows - approved hours x the rate - so the amount
    follows the input and is still never typed itself. save() above and the
    database both keep their own check that it is not over the recorded hours;
    `over` only says what the screen shows and whether Save is offered.
  */
  const edited = list.find((r) => r.id === editing) ?? null;
  const draftMinutes =
    draft.trim() === "" || Number.isNaN(Number(draft)) || Number(draft) < 0
      ? null
      : Math.round(Number(draft) * 60);
  const over = edited != null && draftMinutes != null && draftMinutes > edited.total_minutes;

  const rate = hotel.hourly_rate;

  return (
    <div className="flex flex-col gap-[22px]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-[22px] leading-tight font-semibold tracking-[-0.01em]">
            {hotel.hotel_name}
          </h2>
          <span className="text-sm text-[var(--text-muted)]">
            {hotel.hotel_code}
            {hotel.city ? `, ${hotel.city}` : ""}.{" "}
            {isLocked
              ? `${monthLabel(lockMonth)} is locked.`
              : `${monthLabel(lockMonth)} is open.`}
          </span>
        </div>
        <Button variant="outline" size="sm" onClick={onBack}>
          <ArrowLeft aria-hidden />
          All hotels
        </Button>
      </div>

      {actionError ? (
        <Alert variant="destructive">
          <AlertTitle>That did not work</AlertTitle>
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-4 gap-3.5 max-[901px]:grid-cols-2 max-[621px]:gap-2.5">
        <Tile
          dark
          label="Amount"
          value={money(Number(hotel.amount), currency)}
          note={isLocked ? "Final" : "Estimate"}
        />
        <Tile
          label="Approved hours"
          value={hours(hotel.approved_minutes)}
          note={`of ${hours(hotel.total_minutes)}`}
        />
        <Tile
          label="Approval rate"
          value={percent(Number(hotel.approval_rate))}
          note={describeRange(from, to)}
        />
        <Tile
          label="Hourly rate"
          value={money(rate, currency)}
          note="The hotel's own rate"
        />
      </div>

      <div className="grid gap-[22px] min-[1121px]:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)] min-[1121px]:items-start">
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 px-6 pt-[22px] pb-3 max-[621px]:px-4">
            <div>
              <CardTitle>Recordings, {describeRange(from, to)}</CardTitle>
              <p className="mt-1 text-[13px] text-[var(--text-muted)]">
                One row per employee, device and day
              </p>
            </div>
            <div className="max-[621px]:w-full">
              <Label htmlFor="hotel-hours-search">Find</Label>
              <Input
                id="hotel-hours-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Employee, ID or date"
                className="mt-1 w-[190px] max-[621px]:w-full"
              />
            </div>
          </div>

          {recordings.loading ? (
            <div className="px-6 pb-[22px] max-[621px]:px-4">
              <LoadingState label="Loading hours" />
            </div>
          ) : null}
          {recordings.error ? (
            <div className="px-6 pb-[22px] max-[621px]:px-4">
              <ErrorState error={recordings.error} />
            </div>
          ) : null}

          {!recordings.loading && !recordings.error ? (
            list.length === 0 ? (
              <div className="px-6 pb-[22px] max-[621px]:px-4">
                <EmptyState
                  title="No hours in this period"
                  detail="Nothing has arrived from the Minute app, and nothing has been uploaded or typed in."
                />
              </div>
            ) : (
              <Table className={STACK}>
                <THead>
                  <TR>
                    <TH>Employee</TH>
                    <TH className="text-left">Day</TH>
                    <TH>Recorded</TH>
                    <TH>Approved hours</TH>
                    <TH className={DESKTOP_ONLY}>Rate / hour</TH>
                    <TH>Amount</TH>
                    <TH>Change</TH>
                  </TR>
                </THead>
                <TBody>
                  {list.map((r) => {
                    const isEditing = editing === r.id;
                    const shownMinutes = isEditing ? draftMinutes : r.approved_minutes;
                    const amount =
                      shownMinutes == null || rate == null
                        ? null
                        : previewAmount(shownMinutes, rate);
                    return (
                      <TR key={r.id}>
                        <TH scope="row" className={ROWH}>
                          {r.full_name}
                          <span className="block font-mono text-[13px] font-normal text-[var(--text-muted)]">
                            {r.employee_code}
                          </span>
                        </TH>
                        <TD data-l="Day" className={cn(L, "text-left")}>
                          {shortDate(r.work_date)}
                        </TD>
                        <TD data-l="Recorded" className={L}>
                          {hours(r.total_minutes)}
                        </TD>
                        <TD data-l="Approved hours" className={L}>
                          {isEditing ? (
                            <Input
                              autoFocus
                              type="number"
                              min={0}
                              max={r.total_minutes / 60}
                              step="0.25"
                              value={draft}
                              onChange={(e) => setDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" && !over) save(r);
                                if (e.key === "Escape") setEditing(null);
                              }}
                              aria-invalid={over || undefined}
                              className="ml-auto w-[92px] px-2.5 text-right max-[621px]:ml-0 max-[621px]:w-full"
                              aria-label={`Approved hours for ${r.full_name} on ${r.work_date}`}
                            />
                          ) : r.approved_minutes == null ? (
                            <span className="text-[var(--text-muted)]">Empty</span>
                          ) : (
                            hours(r.approved_minutes)
                          )}
                        </TD>
                        <TD data-l="Rate / hour" className={cn(L, DESKTOP_ONLY)}>
                          {money(rate, currency)}
                        </TD>
                        <TD data-l="Amount" className={cn(L, "font-semibold")}>
                          {money(amount, currency)}
                        </TD>
                        <TD data-l="Change" className={L}>
                          <span className="flex justify-end gap-2 max-[621px]:justify-stretch">
                            {isEditing ? (
                              <>
                                <Button
                                  size="sm"
                                  onClick={() => save(r)}
                                  disabled={busy || over}
                                  title={
                                    over
                                      ? `Approved hours cannot be more than the ${hours(
                                          r.total_minutes,
                                        )} recorded on that day.`
                                      : undefined
                                  }
                                >
                                  <Check /> Save
                                </Button>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  aria-label="Stop editing"
                                  onClick={() => setEditing(null)}
                                  disabled={busy}
                                >
                                  <X />
                                </Button>
                              </>
                            ) : (
                              <Button
                                size="sm"
                                variant={r.approved_minutes == null ? "default" : "outline"}
                                className="max-[621px]:w-full"
                                disabled={isLocked}
                                title={
                                  isLocked
                                    ? `${monthLabel(lockMonth)} is locked. Unlock it to change these hours.`
                                    : "Edit the approved hours"
                                }
                                onClick={() => {
                                  setDraft(
                                    r.approved_minutes == null
                                      ? ""
                                      : String(r.approved_minutes / 60),
                                  );
                                  setActionError(null);
                                  setEditing(r.id);
                                }}
                              >
                                <Pencil />
                                {r.approved_minutes == null ? "Review" : "Edit"}
                              </Button>
                            )}
                          </span>
                        </TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            )
          ) : null}

          <p
            aria-live="polite"
            className={cn(
              "border-t border-[var(--line-table)] px-6 py-3.5 max-[621px]:px-4 text-sm",
              over ? "font-semibold text-[var(--red-dark)]" : "text-[var(--text-muted)]",
            )}
          >
            {over && edited
              ? `Approved hours cannot be more than the ${hours(
                  edited.total_minutes,
                )} recorded on that day, so this cannot be saved.`
              : isLocked
                ? `${monthLabel(lockMonth)} is locked, so these hours cannot be changed.`
                : "Change the approved hours and the amount follows. The amount itself is never typed."}
          </p>
        </Card>

        <div className="grid min-w-0 content-start gap-[22px]">
          <Card tone="grey" className="p-[22px]">
            <CardTitle>Only hours can be changed</CardTitle>
            <p className="mt-3 text-[var(--text-soft)]">
              Change the approved hours and the amount follows. If an amount looks wrong, look at
              the hours behind it.
            </p>
          </Card>

          <Card tone={isLocked ? "surface" : "attention"} className="p-[22px]">
            <CardTitle>
              {isLocked ? `${monthLabel(lockMonth)} is locked` : `Lock ${monthLabel(lockMonth)}`}
            </CardTitle>
            <div className="tabular mt-3 font-display text-[40px] leading-[1.2] font-semibold tracking-[-0.02em] max-[621px]:text-[30px]">
              {money(summary.data ? Number(summary.data.total_amount) : null, currency)}
            </div>
            <span className="block text-[13px] text-[var(--text-soft)]">
              {hours(summary.data?.approved_minutes)} approved hours x {money(rate, currency)}
            </span>

            {isLocked ? (
              <Button variant="outline" className="mt-4 w-full" onClick={unlock} disabled={busy}>
                <LockOpen />
                Unlock {monthLabel(lockMonth)}
              </Button>
            ) : (
              <Button className="mt-4 w-full" onClick={lock} disabled={busy}>
                <Lock />
                Lock {monthLabel(lockMonth)}
              </Button>
            )}

            <p className="mt-3 text-sm text-[var(--text-soft)]">
              {isLocked
                ? "The amount of each day was saved when the month was locked. Unlock it to correct something."
                : "Locking saves the amount of each day. After that nobody can change these hours, and a month with hours still to review cannot be locked at all."}
            </p>

            {!periodIsOneMonth ? (
              <p className="mt-2 text-sm text-[var(--text-soft)]">
                Locking always works on a whole calendar month, so this acts on{" "}
                <strong>{monthLabel(lockMonth)}</strong>, not on the period above.
              </p>
            ) : null}
          </Card>

          {summary.data && summary.data.days.length > 0 ? (
            <Card className="overflow-hidden">
              <div className="px-6 pt-[22px] pb-3 max-[621px]:px-4">
                <CardTitle>{monthLabel(lockMonth)}, day by day</CardTitle>
              </div>
              <Table className={STACK}>
                <THead>
                  <TR>
                    <TH>Day</TH>
                    <TH>Approved</TH>
                    <TH>Amount</TH>
                  </TR>
                </THead>
                <TBody>
                  {summary.data.days.map((d) => (
                    <TR key={d.work_date}>
                      <TH scope="row" className={ROWH}>
                        {shortDate(d.work_date)}
                      </TH>
                      <TD data-l="Approved" className={L}>
                        {hours(d.approved_minutes)}
                      </TD>
                      <TD data-l="Amount" className={cn(L, "font-semibold")}>
                        {money(Number(d.amount), currency)}
                      </TD>
                    </TR>
                  ))}
                </TBody>
                <TFoot>
                  <TR className="[&:hover>*]:bg-[var(--surface-total)]">
                    <TH
                      scope="row"
                      className="border-t border-[var(--line-table)] bg-[var(--surface-total)] py-3 text-sm font-semibold text-[var(--black)]"
                    >
                      {monthLabel(lockMonth)}
                    </TH>
                    <TD data-l="Approved" className={L}>
                      {hours(summary.data.approved_minutes)}
                    </TD>
                    <TD data-l="Amount" className={L}>
                      {money(Number(summary.data.total_amount), currency)}
                    </TD>
                  </TR>
                </TFoot>
              </Table>
            </Card>
          ) : null}
        </div>
      </div>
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

/** The design's .rate: the figure with a short bar beside it. */
function RateBar({ value }: { value: number }) {
  const width = Math.max(0, Math.min(100, value));
  return (
    <span className="flex items-center justify-end gap-2.5 max-[621px]:justify-start">
      <span className="h-[7px] w-16 flex-none overflow-hidden rounded-full bg-[var(--line)] max-[1121px]:hidden">
        <span
          className="block h-full rounded-full bg-[var(--red)]"
          style={{ width: `${width}%` }}
        />
      </span>
      {percent(value)}
    </span>
  );
}

/** Two letters for the square beside a hotel's name, as the design shows. */
function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter((p) => /[A-Za-z0-9]/.test(p[0] ?? ""));
  const letters = (parts.length > 1 ? `${parts[0][0]}${parts[parts.length - 1][0]}` : parts[0] ?? "")
    .slice(0, 2)
    .toUpperCase();
  return letters || "—";
}
