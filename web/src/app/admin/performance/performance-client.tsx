"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { rpc, type HotelPerformanceRow, type PerformanceReport } from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { MonthNav } from "@/components/month-nav";
import { ChartFrame } from "@/components/charts/chart-frame";
import { ErrorState, LoadingState } from "@/components/states";
import { Card, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Table, TBody, TD, TFoot, TH, THead, TR } from "@/components/ui/table";
import {
  HotelMonthsChart,
  MAX_LINES,
  NameCell,
  PAD,
  PerformanceView,
  RateCell,
  STACK_CELL,
  STACK_NAME,
  STACK_ROW,
  Sparkline,
  WIDE_ONLY,
  type HotelSeries,
} from "@/components/performance/performance-view";
import { addMonths, approvalRate, hours, money, monthLabel, monthStart, percent } from "@/lib/format";

type Hotel = { id: string; hotel_code: string; name: string; currency: string };

/** Approved hours for one month of a hotel's six-month trend. */
function approvedHours(report: PerformanceReport | undefined, periodMonth: string): number {
  const row = report?.trend?.find((t) => t.period_month === periodMonth);
  return Number(((row?.approved_minutes ?? 0) / 60).toFixed(2));
}

/**
 * How much the amount moved since last month, as a percentage.
 * Both figures come straight from performance_by_hotel; nothing else is derived
 * here, and a month with no amount behind it has no percentage at all.
 */
function change(now: number, before: number | null | undefined): number | null {
  if (before == null || before === 0) return null;
  return ((now - before) / before) * 100;
}

/** "+8.9%" or "-1.4%", so the sign carries the direction and not only a colour. */
function signed(value: number | null): string {
  if (value == null) return "—";
  return `${value >= 0 ? "+" : "-"}${percent(Math.abs(value))}`;
}

export function AdminPerformanceClient() {
  const [month, setMonth] = useState(monthStart());
  const [picked, setPicked] = useState<string | null>(null);

  const hotels = useAsync<Hotel[]>(async () => {
    const db = createClient();
    const { data, error } = await db
      .from("hotels")
      .select("id, hotel_code, name, currency")
      .order("hotel_no");
    if (error) throw new Error(error.message);
    return (data ?? []) as Hotel[];
  }, []);

  const { data, error, loading } = useAsync<HotelPerformanceRow[]>(
    async () => (await rpc.performanceByHotel(createClient(), month)) ?? [],
    [month],
  );

  const rows = useMemo(() => data ?? [], [data]);
  const ids = rows.map((r) => r.hotel_id);
  const currency = rows[0]?.currency ?? "USD";

  /*
    The six months behind each hotel's line and each row's sparkline. Both come
    from performance_report, the same call the single-hotel panel below makes,
    asked once per hotel in the month's list - there is no call that returns the
    trend of every hotel at once.
  */
  const trends = useAsync<PerformanceReport[]>(async () => {
    if (ids.length === 0) return [];
    const db = createClient();
    return await Promise.all(ids.map((id) => rpc.performanceReport(db, { hotelId: id, month })));
  }, [month, ids]);

  const reports = trends.data;

  /** The months every trend shares, oldest first, at most six. */
  const monthKeys = useMemo(() => {
    const all = new Set<string>();
    (reports ?? []).forEach((r) => (r?.trend ?? []).forEach((t) => all.add(t.period_month)));
    return [...all].sort().slice(-6);
  }, [reports]);

  const months = useMemo(
    () => monthKeys.map((k) => ({ short: monthLabel(k).slice(0, 3), full: monthLabel(k) })),
    [monthKeys],
  );

  const reportFor = useMemo(() => {
    const map = new Map<string, PerformanceReport>();
    rows.forEach((r, i) => {
      const report = reports?.[i];
      if (report) map.set(r.hotel_id, report);
    });
    return map;
  }, [rows, reports]);

  /*
    One line per hotel, in the hotels' own order, which is also the order of
    HOTEL_LINES. Six is the ceiling: past that the five largest keep a line each
    and everything else is added into one "Others" line, because a seventh line
    would have to repeat a colour that is already hard to tell from its
    neighbours. See the note above HotelMonthsChart.
  */
  const series = useMemo<HotelSeries[]>(() => {
    if (!reports || monthKeys.length === 0) return [];
    const one = (r: HotelPerformanceRow): HotelSeries => ({
      id: r.hotel_id,
      tag: r.hotel_code,
      name: r.name,
      values: monthKeys.map((k) => approvedHours(reportFor.get(r.hotel_id), k)),
    });
    if (rows.length <= MAX_LINES) return rows.map(one);

    const ranked = [...rows].sort(
      (a, b) => Number(b.approved_minutes ?? 0) - Number(a.approved_minutes ?? 0),
    );
    const rest = ranked.slice(MAX_LINES - 1);
    return [
      ...ranked.slice(0, MAX_LINES - 1).map(one),
      {
        id: "others",
        tag: "Others",
        name: `Others (${rest.length} hotels)`,
        values: monthKeys.map((k) =>
          Number(
            rest
              .reduce((sum, r) => sum + approvedHours(reportFor.get(r.hotel_id), k), 0)
              .toFixed(2),
          ),
        ),
      },
    ];
  }, [reports, monthKeys, reportFor, rows]);

  // Totals and the best and worst of the month, over the rows as they arrive.
  const withHours = rows.filter((r) => Number(r.total_minutes ?? 0) > 0);
  const totalMinutes = rows.reduce((s, r) => s + Number(r.total_minutes ?? 0), 0);
  const approvedMinutes = rows.reduce((s, r) => s + Number(r.approved_minutes ?? 0), 0);
  const totalAmount = rows.reduce((s, r) => s + Number(r.amount ?? 0), 0);
  const previousAmount = rows.reduce((s, r) => s + Number(r.previous_amount ?? 0), 0);
  const overallRate = approvalRate(approvedMinutes, totalMinutes);
  const best = withHours.reduce<HotelPerformanceRow | null>(
    (top, r) => (top == null || Number(r.approval_rate) > Number(top.approval_rate) ? r : top),
    null,
  );
  const worst = withHours.reduce<HotelPerformanceRow | null>(
    (low, r) => (low == null || Number(r.approval_rate) < Number(low.approval_rate) ? r : low),
    null,
  );

  const byRate = [...withHours].sort((a, b) => Number(b.approval_rate) - Number(a.approval_rate));
  const lowestId = byRate.length > 1 ? byRate[byRate.length - 1].hotel_id : null;

  const previousLabel = monthLabel(addMonths(month, -1)).split(" ")[0];

  /*
    The design shows the employees of a hotel under the comparison, so the first
    hotel of the month opens there. `picked` stays null until someone chooses,
    which is what lets "None" mean none rather than falling back to the first
    hotel again.
  */
  const hotelId = picked ?? rows[0]?.hotel_id ?? "";
  const chosen = (hotels.data ?? []).find((h) => h.id === hotelId);
  const chosenName = chosen?.name ?? rows.find((r) => r.hotel_id === hotelId)?.name;

  return (
    <>
      <PageHeader
        title="Performance"
        description="All hotels side by side, with last month."
        actions={<MonthNav month={month} onChange={setMonth} />}
      />

      {loading ? (
        <LoadingState label="Comparing hotels" />
      ) : error ? (
        <ErrorState error={error} />
      ) : rows.length === 0 ? (
        <Card className="p-[22px]">
          <CardTitle>Nothing to compare yet</CardTitle>
          <p className="mt-2 text-[var(--text-muted)]">
            No hotel recorded hours in {monthLabel(month)}.
          </p>
        </Card>
      ) : (
        <div className="grid gap-[22px]">
          {/* The design's .tiles: four figures, the first on black. It keeps two
              of them side by side on a phone rather than stacking all four. */}
          <div className="grid grid-cols-2 gap-3.5 max-[621px]:gap-2.5 min-[901px]:grid-cols-4">
            <Tile
              dark
              label="Approval rate"
              value={percent(overallRate)}
              foot={`All ${rows.length} ${rows.length === 1 ? "hotel" : "hotels"}`}
            />
            <Tile
              label="Approved hours"
              value={hours(approvedMinutes)}
              foot={`of ${hours(totalMinutes)} recorded`}
            />
            <Tile
              label="Best approval rate"
              value={best ? percent(Number(best.approval_rate)) : "—"}
              foot={best?.name ?? "No hours this month"}
            />
            <Tile
              label="Lowest approval rate"
              value={worst ? percent(Number(worst.approval_rate)) : "—"}
              foot={worst?.name ?? "No hours this month"}
            />
          </div>

          {/* .grid-wide: the chart beside the rate list once there is room. */}
          <div className="grid items-start gap-5 min-[1121px]:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)]">
            {trends.error ? (
              <ErrorState error={trends.error} />
            ) : !reports || series.length === 0 ? (
              <Card className="p-[22px]">
                <CardTitle>Approved hours, last 6 months</CardTitle>
                <LoadingState label="Loading six months for each hotel" />
              </Card>
            ) : (
              <ChartFrame
                title="Approved hours, last 6 months"
                description="One line for each hotel, each labelled with its Hotel ID."
                columns={["Month", ...series.map((s) => s.name)]}
                rows={months.map((m, i) => [
                  m.full,
                  ...series.map((s) => (s.values[i] ?? 0).toFixed(2)),
                ])}
              >
                <HotelMonthsChart months={months} series={series} />
              </ChartFrame>
            )}

            <Card tone="grey" className="p-[22px]">
              <CardTitle className="mb-3">Approval rate</CardTitle>
              {byRate.length === 0 ? (
                <p className="text-[var(--text-soft)]">No hours recorded this month.</p>
              ) : (
                <ul className="m-0 list-none p-0">
                  {byRate.map((r) => (
                    <li key={r.hotel_id} className="py-[9px]">
                      <div className="flex justify-between gap-2.5">
                        <span className="min-w-0 truncate">{r.name}</span>
                        <span className="tabular font-semibold">
                          {percent(Number(r.approval_rate))}
                        </span>
                      </div>
                      <div
                        aria-hidden
                        className="mt-[7px] h-2.5 overflow-hidden rounded-[10px] bg-[var(--surface)]"
                      >
                        {/* The lowest rate of the month is drawn in ink rather
                            than red, as the design has it. The figure above says
                            the same thing, so nothing rests on that alone. */}
                        <span
                          className={cn(
                            "block h-full rounded-[10px]",
                            r.hotel_id === lowestId ? "bg-[var(--black)]" : "bg-[var(--red)]",
                          )}
                          style={{
                            width: `${Math.max(0, Math.min(100, Number(r.approval_rate)))}%`,
                          }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          {/* Comparison. Every figure in it comes from performance_by_hotel. */}
          <Card className="overflow-hidden pb-0">
            <div className={cn("mb-3 pt-[22px]", PAD)}>
              <CardTitle>Comparison</CardTitle>
            </div>

            <Table>
              <THead className="max-[621px]:sr-only">
                <TR>
                  <TH scope="col">Hotel</TH>
                  <TH scope="col" className={WIDE_ONLY}>
                    Last 6 months
                  </TH>
                  <TH scope="col">Total hours</TH>
                  <TH scope="col">Approved</TH>
                  <TH scope="col">Approval rate</TH>
                  <TH scope="col">vs {previousLabel}</TH>
                  <TH scope="col">Amount</TH>
                </TR>
              </THead>

              <TBody>
                {rows.map((r) => {
                  const moved = change(Number(r.amount ?? 0), r.previous_amount);
                  const trend = monthKeys.map((k) => approvedHours(reportFor.get(r.hotel_id), k));
                  return (
                    <TR key={r.hotel_id} className={STACK_ROW}>
                      <TH
                        scope="row"
                        className={cn(
                          "border-t border-[var(--line-table)] py-3 text-left text-sm font-normal text-[var(--black)]",
                          STACK_NAME,
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => setPicked(r.hotel_id)}
                          className="block text-left text-[var(--black)] hover:text-[var(--red-hover)]"
                        >
                          <NameCell title={r.name} below={r.hotel_code} />
                          <span className="sr-only">Show the employees of this hotel</span>
                        </button>
                      </TH>
                      <TD data-l="Last 6 months" className={cn(WIDE_ONLY, STACK_CELL)}>
                        {trend.length > 1 ? (
                          <Sparkline
                            values={trend}
                            label={`Approved hours, ${months[0]?.short ?? ""} to ${
                              months[months.length - 1]?.short ?? ""
                            }: ${trend.join(", ")}`}
                          />
                        ) : null}
                      </TD>
                      <TD data-l="Total hours" className={cn("tabular", STACK_CELL)}>
                        {hours(r.total_minutes)}
                      </TD>
                      <TD data-l="Approved" className={cn("tabular", STACK_CELL)}>
                        {hours(r.approved_minutes)}
                      </TD>
                      <TD data-l="Approval rate" className={STACK_CELL}>
                        <RateCell value={Number(r.approval_rate)} />
                      </TD>
                      <TD data-l={`vs ${previousLabel}`} className={cn("tabular", STACK_CELL)}>
                        <span
                          className={cn(
                            "font-semibold",
                            moved == null
                              ? "text-[var(--text-muted)]"
                              : moved < 0
                                ? "text-[var(--red-dark)]"
                                : "text-[var(--chip-normal-text)]",
                          )}
                        >
                          {signed(moved)}
                        </span>
                      </TD>
                      <TD data-l="Amount" className={cn("tabular font-semibold", STACK_CELL)}>
                        {money(r.amount, r.currency)}
                      </TD>
                    </TR>
                  );
                })}
              </TBody>

              <TFoot>
                <TR className={cn(STACK_ROW, "max-[621px]:bg-[var(--surface-total)]")}>
                  <TH
                    scope="row"
                    className={cn(
                      "bg-[var(--surface-total)] py-3 text-left text-sm font-semibold text-[var(--black)]",
                      STACK_NAME,
                    )}
                  >
                    All hotels
                  </TH>
                  <TD className={cn(WIDE_ONLY, STACK_CELL)} />
                  <TD data-l="Total hours" className={cn("tabular", STACK_CELL)}>
                    {hours(totalMinutes)}
                  </TD>
                  <TD data-l="Approved" className={cn("tabular", STACK_CELL)}>
                    {hours(approvedMinutes)}
                  </TD>
                  <TD data-l="Approval rate" className={cn("tabular", STACK_CELL)}>
                    {percent(overallRate)}
                  </TD>
                  <TD data-l={`vs ${previousLabel}`} className={cn("tabular", STACK_CELL)}>
                    {signed(change(totalAmount, previousAmount))}
                  </TD>
                  <TD data-l="Amount" className={cn("tabular", STACK_CELL)}>
                    {money(totalAmount, currency)}
                  </TD>
                </TR>
              </TFoot>
            </Table>
          </Card>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="font-display text-[18px] font-semibold tracking-[-0.01em]">
              One hotel in detail
            </h2>
            <div className="max-[621px]:w-full">
              <Label htmlFor="perf-hotel">Hotel</Label>
              <Select
                id="perf-hotel"
                value={hotelId}
                onChange={(e) => setPicked(e.target.value)}
                className="mt-1 w-[260px] max-[621px]:w-full"
              >
                <option value="">None</option>
                {(hotels.data ?? []).map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.hotel_code} — {h.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {hotelId ? (
            <PerformanceView
              hotelId={hotelId}
              hotelName={chosenName}
              month={month}
              currency={chosen?.currency ?? currency}
            />
          ) : (
            <Card tone="grey" className="p-[22px]">
              <p className="text-[var(--text-soft)]">
                Pick a hotel, or select one in the table above, to see its six months and the
                employees behind the figures.
              </p>
            </Card>
          )}
        </div>
      )}
    </>
  );
}

/** The design's tile: a small grey label, a big figure, a line underneath. */
function Tile({
  label,
  value,
  foot,
  dark = false,
}: {
  label: string;
  value: string;
  foot: string;
  dark?: boolean;
}) {
  return (
    <Card
      tone={dark ? "dark" : "surface"}
      className="rounded-[20px] px-5 py-4 max-[621px]:px-3.5 max-[621px]:py-[13px]"
    >
      <span
        className={cn(
          "block text-[13px]",
          dark ? "text-[var(--on-black-muted)]" : "text-[var(--text-muted)]",
        )}
      >
        {label}
      </span>
      <span className="font-display tabular block text-[28px] leading-[1.25] font-semibold tracking-[-0.02em] max-[621px]:text-[22px]">
        {value}
      </span>
      <span
        className={cn(
          "block text-[13px]",
          dark ? "text-[var(--on-black-muted)]" : "text-[var(--text-muted)]",
        )}
      >
        {foot}
      </span>
    </Card>
  );
}
