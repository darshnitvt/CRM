"use client";

import { useState } from "react";
import Link from "next/link";
import { format, parseISO } from "date-fns";
import { AlertTriangle, Clock, Upload, UserCheck, type LucideIcon } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  rpc,
  type HotelAmountRow,
  type ReportHoursRow,
  type SuperAdminDashboard,
} from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { MonthNav } from "@/components/month-nav";
import { HourLines, InitialsTile, type HourSource } from "@/components/charts/hour-lines";
import { DayBars, type Day } from "@/components/charts/day-bars";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TFoot, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  approvalRate,
  hours,
  money,
  monthEnd,
  monthLabel,
  monthStart,
  percent,
} from "@/lib/format";

/*
  The Super Admin dashboard, built to design/html/dashboard.html.

  THE PERIOD
  ----------
  MonthNav holds the one month this whole screen is about. Everything else is
  derived from it - from = the month's first day, to = monthEnd(month) - and all
  three calls go out together under one loading state, so no panel can ever be
  showing a different period from the panel beside it. The clock is read once,
  by monthStart(), to pick the month the screen opens on.

  THE THREE CALLS, ALL ALREADY IN rpc
  -----------------------------------
    dashboard_super_admin  the month's totals: hotels, employees_pending,
                           total_minutes, approved_minutes, amount,
                           import_errors. The headline amount and the "All
                           hotels" row both come from here, so the figure card
                           and the table footer can never disagree.
    hotel_amounts          one row per hotel: hours, approval rate, hourly
                           rate, amount, currency, how many months are locked.
                           Feeds HourLines and "Hotels side by side".
    report_hours           one row per hotel per work date: total and approved
                           hours. Summed per date it feeds DayBars; grouped per
                           hotel it feeds the by-day table.

  CURRENCY
  --------
  hotel_amounts carries a currency per hotel and hotels can be on different
  ones. Amounts are never added across currencies here: a combined total shows
  only when every row agrees, which is what the Amounts and Financial analysis
  screens already do. The hour-lines bands are sized by amount only in that
  case; on a mixed-currency month they are sized by approved minutes instead and
  the graphic says so, because comparing two currencies by width would be
  fiction. Each hotel's own amount is always shown in its own currency, so a
  per-row figure is never ambiguous.
*/

/*
  The design's .stack-on-phone table, as utilities. Up to 620px every row
  becomes a block: the name on its own line and the rest as labelled values in
  three columns, each label coming from the cell's own data-l through
  content: attr(). Between 621 and 1120px the cells tighten instead, and a table
  still too wide for its panel scrolls inside the panel - the page itself never
  scrolls sideways.

  Copied from admin/amounts/amounts-client.tsx, which is another agent's file
  this stage; these four belong in a shared module once the restyle has landed.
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

/** A row header inside the body: dark and 14px, not the grey 13px column head. */
const ROWH = "border-t border-[var(--line-table)] py-3 text-sm font-semibold text-[var(--black)]";

/** Columns the design drops below 1121px rather than squeezing. */
const DESKTOP_ONLY = "max-[1121px]:hidden";

/** The design draws six rows beside the lines, no more. */
const MAX_SOURCES = 6;

type DashboardData = {
  summary: SuperAdminDashboard;
  hotels: HotelAmountRow[];
  days: ReportHoursRow[];
};

export function AdminDashboardClient() {
  const [month, setMonth] = useState(monthStart());
  const from = month;
  const to = monthEnd(month);

  const { data, error, loading } = useAsync<DashboardData>(async () => {
    const db = createClient();
    const [summary, hotelRows, dayRows] = await Promise.all([
      rpc.dashboardSuperAdmin(db, month),
      rpc.hotelAmounts(db, { from, to }),
      rpc.reportHours(db, { from, to }),
    ]);
    return { summary, hotels: hotelRows, days: dayRows };
    // from and to are both derived from month, so month alone is the key.
  }, [month]);

  if (loading) return <LoadingState label="Loading your dashboard" />;
  if (error) return <ErrorState error={error} />;

  const d = data?.summary;
  const hotelRows = data?.hotels ?? [];
  const dayRows = data?.days ?? [];

  const pending = d?.employees_pending ?? 0;
  const failed = d?.import_errors ?? 0;
  const recorded = d?.total_minutes ?? 0;
  const approved = d?.approved_minutes ?? 0;
  const rate = percent(approvalRate(approved, recorded));
  const toReview = recorded > approved;
  const needsAction = pending > 0 || failed > 0 || toReview;

  // One currency or none: anything else is never added up. See the note above.
  const currencies = Array.from(new Set(hotelRows.map((r) => r.currency)));
  const oneCurrency = currencies.length === 1 ? currencies[0] : null;
  const mixed = currencies.length > 1;

  /* Per currency, for the months where the hotels do not agree on one. */
  const perCurrency = new Map<string, number>();
  for (const r of hotelRows) {
    perCurrency.set(r.currency, (perCurrency.get(r.currency) ?? 0) + Number(r.amount));
  }

  const sources = buildSources(hotelRows, mixed);

  /* report_hours comes per hotel per date; the chart wants one bar per date. */
  const perDate = new Map<string, { recorded: number; approved: number }>();
  for (const r of dayRows) {
    const at = perDate.get(r.work_date) ?? { recorded: 0, approved: 0 };
    at.recorded += Number(r.total_hours);
    at.approved += Number(r.approved_hours);
    perDate.set(r.work_date, at);
  }
  const dates = Array.from(perDate.keys()).sort();
  const days: Day[] = dates.map((date) => {
    const at = perDate.get(date)!;
    const weekday = parseISO(date).getDay();
    return {
      label: format(parseISO(date), "d MMM"),
      recorded: round2(at.recorded),
      approved: round2(at.approved),
      weekend: weekday === 0 || weekday === 6,
    };
  });

  const busiest = days.reduce<Day | null>(
    (best, day) => (!best || day.recorded > best.recorded ? day : best),
    null,
  );
  const daySummary = busiest
    ? `Hours each day in ${monthLabel(month)}. ${hours(recorded)} hours were recorded over ${
        days.length
      } day${days.length === 1 ? "" : "s"} and ${hours(
        approved,
      )} of them approved. The tallest day is ${busiest.label}, at ${
        busiest.recorded
      } hours recorded and ${busiest.approved} approved. Weekend days are drawn in a lighter red.`
    : `No hours were recorded in ${monthLabel(month)}.`;

  /* The by-day table shows the last seven days that carry hours. */
  const lastWeek = dates.slice(-7);
  const perHotelDay = new Map<string, Map<string, number>>();
  const nameOfHotel = new Map<string, string>();
  for (const r of dayRows) {
    nameOfHotel.set(r.hotel_code, r.hotel_name);
    const row = perHotelDay.get(r.hotel_code) ?? new Map<string, number>();
    row.set(r.work_date, (row.get(r.work_date) ?? 0) + Number(r.approved_hours));
    perHotelDay.set(r.hotel_code, row);
  }
  const weekRows = Array.from(perHotelDay.entries())
    .map(([code, byDate]) => ({
      code,
      name: nameOfHotel.get(code) ?? code,
      byDate,
      total: lastWeek.reduce((a, date) => a + (byDate.get(date) ?? 0), 0),
    }))
    .sort((a, b) => b.total - a.total);

  return (
    <div className="flex flex-col gap-5">
      <MonthNav month={month} onChange={setMonth} />

      {/*
        The signature graphic. Bands sized by each hotel's share of the total on
        one scale; six rows at most, the sixth built below so that it carries a
        real total instead of the component's wordless "N more".
      */}
      <HourLines
        label={
          mixed
            ? "Approved hours for each hotel. The hotels use more than one currency, so the bands are sized by hours and not by money."
            : "Amount owed to each hotel"
        }
        sources={sources}
        card={
          <>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-semibold">Amount owed to hotels</span>
                <Badge variant="estimate">Estimate</Badge>
              </div>

              {mixed ? (
                <div className="mt-1.5 flex flex-col gap-0.5">
                  {Array.from(perCurrency.entries()).map(([currency, total]) => (
                    <span
                      key={currency}
                      className="font-display tabular text-[clamp(24px,3.4vw,34px)] leading-[1.12] tracking-[-0.02em]"
                    >
                      {money(total, currency)}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="font-display tabular mt-1.5 text-[clamp(30px,3.4vw,58px)] leading-[1.08] tracking-[-0.02em]">
                  {money(d?.amount, oneCurrency ?? undefined)}
                </div>
              )}

              <span className="muted block text-[14px]">
                {mixed
                  ? `Approved hours x hourly rate. ${currencies.join(
                      ", ",
                    )} are kept apart, never added together.`
                  : "Approved hours x hourly rate"}
              </span>
            </div>

            <dl className="mt-auto grid grid-cols-2 gap-x-8 gap-y-3">
              <Figure label="Active hotels" value={d?.hotels} />
              <Figure label="Employees to approve" value={pending} />
              <Figure label="Approved hours" value={hours(d?.approved_minutes)} />
              <Figure label="Rows that failed" value={failed} />
            </dl>
          </>
        }
      />

      {/*
        The Minute app sends hours over the API. When it has not, this is the way
        in: the same upload the API uses, driven by hand from a file or a folder.
        It sits on the dashboard because the day you need it, you need it first.
      */}
      <Card className="on-dark flex flex-wrap items-center gap-4 border-[var(--red)] bg-[var(--red)] p-[22px] text-[var(--surface)] min-[901px]:gap-5">
        <span
          aria-hidden
          className="grid size-[58px] flex-none place-items-center rounded-[18px] bg-[var(--surface)] text-[var(--red)]"
        >
          <Upload className="size-7" />
        </span>
        <div className="min-w-0 flex-[1_1_220px]">
          <h2 className="font-display text-[20px] font-semibold">Upload hours by hand</h2>
          <p className="mt-1">
            Hours normally arrive over the API. On a day they have not come through, upload the
            file or folder from the Minute app and they go in the same way.
          </p>
        </div>
        <Button
          asChild
          className="border-[var(--black)] bg-[var(--black)] hover:border-[var(--sidebar)] hover:bg-[var(--sidebar)]"
        >
          <Link href="/admin/hours/upload">
            <Upload /> Upload hours
          </Link>
        </Button>
      </Card>

      <div className="grid gap-5 min-[1121px]:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)]">
        <Card className="p-[22px]">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <CardTitle>Hours each day</CardTitle>
            <span className="text-[13px] text-[var(--text-muted)]">
              {hours(recorded)} recorded, {hours(approved)} approved, {rate}
            </span>
          </div>

          {days.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                title="No hours this month"
                detail="Nothing has arrived from the Minute app for this month yet."
              />
            </div>
          ) : (
            <div className="mt-3">
              {/* DayBars carries its own legend and its own description. */}
              <DayBars days={days} summary={daySummary} />
              {/* The design's date rail: three labels on a phone, five above it. */}
              <div
                aria-hidden
                className="mt-2 flex justify-between text-[13px] text-[var(--text-muted)]"
              >
                {pickDateLabels(days).map((label, i) => (
                  <span key={`${label}-${i}`} className={i % 2 === 1 ? "max-[621px]:hidden" : ""}>
                    {label}
                  </span>
                ))}
              </div>
            </div>
          )}
        </Card>

        {needsAction ? (
          <Card tone="attention" className="p-[22px]">
            <CardTitle>Needs your action</CardTitle>
            <div className="mt-3">
              {pending > 0 ? (
                <ActionRow
                  attention
                  href="/admin/employees"
                  icon={UserCheck}
                  title="Approve employees"
                  detail={`${pending} employee${pending === 1 ? "" : "s"} are waiting`}
                  count={pending}
                />
              ) : null}
              {toReview ? (
                <ActionRow
                  attention
                  href="/admin/hours"
                  icon={Clock}
                  title="Review recordings"
                  detail="Recorded hours are not all approved"
                  count={rate}
                />
              ) : null}
              {failed > 0 ? (
                <ActionRow
                  attention
                  href="/admin/hours"
                  icon={AlertTriangle}
                  title="Fix rows that failed"
                  detail={`${failed} row${failed === 1 ? "" : "s"} from this month were not saved`}
                  count={failed}
                />
              ) : null}
            </div>
          </Card>
        ) : (
          <Card tone="grey" className="p-[22px]">
            <CardTitle>Needs your action</CardTitle>
            <p className="mt-2 text-[var(--text-soft)]">
              Nothing is waiting this month. Every employee is approved, every recording is
              approved, and every uploaded row was saved.
            </p>
          </Card>
        )}
      </div>

      {/* Hotels side by side. */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 pt-[22px] pb-3">
          <CardTitle>Hotels side by side</CardTitle>
          <Link href="/admin/amounts" className="flex min-h-11 items-center font-semibold">
            See daily amounts
          </Link>
        </div>

        {hotelRows.length === 0 ? (
          <div className="px-6 pb-[22px]">
            <EmptyState title="No hotels in this month" detail="Add a hotel first." />
          </div>
        ) : (
          <Table className={STACK}>
            <THead>
              <TR>
                <TH scope="col">Hotel</TH>
                <TH scope="col">Total hours</TH>
                <TH scope="col">Approved</TH>
                <TH scope="col">Approval rate</TH>
                <TH scope="col" className={DESKTOP_ONLY}>
                  Rate / hour
                </TH>
                <TH scope="col">Amount</TH>
                <TH scope="col">State</TH>
              </TR>
            </THead>
            <TBody>
              {hotelRows.map((r) => {
                const allLocked = r.total_months > 0 && r.locked_months >= r.total_months;
                return (
                  <TR key={r.hotel_id}>
                    <TH scope="row" className={ROWH}>
                      <span className="flex items-center gap-3">
                        <InitialsTile text={initialsOf(r.hotel_name)} />
                        <span>
                          {r.hotel_name}
                          <span className="block font-mono text-[13px] font-normal text-[var(--text-muted)]">
                            {r.hotel_code}
                          </span>
                        </span>
                      </span>
                    </TH>
                    <TD data-l="Total hours" className={L}>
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
                      {/* Final only once every month the period touches is locked. */}
                      <Badge variant={allLocked ? "normal" : "quiet"}>
                        {allLocked
                          ? "Final"
                          : r.locked_months > 0
                            ? `${r.locked_months}/${r.total_months} locked`
                            : "Estimate"}
                      </Badge>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
            <TFoot>
              <TR className="[&:hover>*]:bg-[var(--surface-total)]">
                <TH scope="row" className={cn(ROWH, "bg-[var(--surface-total)]")}>
                  All hotels
                </TH>
                <TD data-l="Total hours" className={L}>
                  {hours(recorded)}
                </TD>
                <TD data-l="Approved" className={L}>
                  {hours(approved)}
                </TD>
                <TD data-l="Approval rate" className={L}>
                  {rate}
                </TD>
                <TD className={DESKTOP_ONLY} />
                <TD data-l="Amount" className={L}>
                  {oneCurrency ? money(d?.amount, oneCurrency) : "\u2014"}
                </TD>
                <TD />
              </TR>
            </TFoot>
          </Table>
        )}

        {mixed ? (
          <p className="border-t border-[var(--line-table)] px-6 py-3.5 text-sm text-[var(--text-muted)]">
            These hotels use more than one currency ({currencies.join(", ")}), so no amount has
            been totalled.
          </p>
        ) : null}
      </Card>

      {/*
        The design's "Amounts by day" panel. Money per hotel per day is worked
        out by daily_amount_report, one hotel at a time, so putting it here would
        mean a call per hotel - and multiplying hours by a rate in the browser
        would be a second amount engine, which the schema forbids. The same panel
        therefore shows approved HOURS per hotel per day, from report_hours, and
        links to Amounts for the money.
      */}
      {lastWeek.length > 0 ? (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 pt-[22px] pb-3">
            <CardTitle>
              Approved hours by day, {format(parseISO(lastWeek[0]), "d MMM")} to{" "}
              {format(parseISO(lastWeek[lastWeek.length - 1]), "d MMM")}
            </CardTitle>
            <Link href="/admin/amounts" className="flex min-h-11 items-center font-semibold">
              Open Amounts
            </Link>
          </div>

          <Table className={STACK}>
            <THead>
              <TR>
                <TH scope="col">Hotel</TH>
                {lastWeek.map((date) => (
                  <TH key={date} scope="col">
                    {format(parseISO(date), "EEE d")}
                  </TH>
                ))}
                <TH scope="col">{lastWeek.length} days</TH>
              </TR>
            </THead>
            <TBody>
              {weekRows.map((row) => (
                <TR key={row.code}>
                  <TH scope="row" className={ROWH}>
                    <span className="flex items-center gap-3">
                      <InitialsTile text={initialsOf(row.name)} />
                      <span>
                        {row.name}
                        <span className="block font-mono text-[13px] font-normal text-[var(--text-muted)]">
                          {row.code}
                        </span>
                      </span>
                    </span>
                  </TH>
                  {lastWeek.map((date) => (
                    <TD key={date} data-l={format(parseISO(date), "EEE d")} className={L}>
                      {row.byDate.has(date) ? round2(row.byDate.get(date)!) : "\u2014"}
                    </TD>
                  ))}
                  <TD data-l={`${lastWeek.length} days`} className={cn(L, "font-semibold")}>
                    {round2(row.total)}
                  </TD>
                </TR>
              ))}
            </TBody>
            <TFoot>
              <TR className="[&:hover>*]:bg-[var(--surface-total)]">
                <TH scope="row" className={cn(ROWH, "bg-[var(--surface-total)]")}>
                  All hotels
                </TH>
                {lastWeek.map((date) => (
                  <TD key={date} data-l={format(parseISO(date), "EEE d")} className={L}>
                    {round2(perDate.get(date)?.approved ?? 0)}
                  </TD>
                ))}
                <TD data-l={`${lastWeek.length} days`} className={L}>
                  {round2(lastWeek.reduce((a, date) => a + (perDate.get(date)?.approved ?? 0), 0))}
                </TD>
              </TR>
            </TFoot>
          </Table>
        </Card>
      ) : null}
    </div>
  );
}

/**
 * The hour-lines sources, capped at six here rather than inside HourLines.
 *
 * HourLines can collapse a long tail itself, but it only ever sums `value` -
 * `hours` and `amount` reach it as finished strings and it will not parse them
 * back - so an Others row it builds carries no figure. Capping here means the
 * sixth row shows real summed hours and a real summed amount.
 *
 * A hotel with nothing still gets its row; HourLines draws no band for a zero.
 */
function buildSources(rows: HotelAmountRow[], mixed: boolean): HourSource[] {
  const width = (r: HotelAmountRow) => (mixed ? Number(r.approved_minutes) : Number(r.amount));
  const one = (r: HotelAmountRow): HourSource => ({
    id: r.hotel_code,
    name: r.hotel_name,
    initials: initialsOf(r.hotel_name),
    value: width(r),
    hours: `${hours(r.approved_minutes)} h`,
    amount: money(Number(r.amount), r.currency),
  });

  const sorted = [...rows].sort((a, b) => width(b) - width(a));
  if (sorted.length <= MAX_SOURCES) return sorted.map(one);

  const rest = sorted.slice(MAX_SOURCES - 1);
  const restMinutes = rest.reduce((a, r) => a + Number(r.approved_minutes), 0);
  const restAmount = rest.reduce((a, r) => a + Number(r.amount), 0);
  const restCurrencies = Array.from(new Set(rest.map((r) => r.currency)));

  return [
    ...sorted.slice(0, MAX_SOURCES - 1).map(one),
    {
      id: "others",
      name: `Others (${rest.length})`,
      initials: `+${rest.length}`,
      value: mixed ? restMinutes : restAmount,
      hours: `${hours(restMinutes)} h`,
      // Only totalled when the tail agrees on one currency.
      amount: restCurrencies.length === 1 ? money(restAmount, restCurrencies[0]) : "\u2014",
    },
  ];
}

/** One figure in the design's .figure-list, inside the black card. */
function Figure({ label, value }: { label: string; value?: string | number | null }) {
  return (
    <div className="min-w-0">
      <dt className="muted text-[13px]">{label}</dt>
      <dd className="font-display tabular mt-0.5 truncate text-[23px] leading-tight tracking-[-0.02em]">
        {value ?? "\u2014"}
      </dd>
    </div>
  );
}

/**
 * The design's .row: an icon tile, two lines of words and an optional chip, the
 * whole row a link. On the pale red panel the tile and the chip go white, which
 * is what .theme .panel-attention .icon-tile does.
 */
function ActionRow({
  href,
  icon: Icon,
  title,
  detail,
  count,
  attention,
}: {
  href: string;
  icon: LucideIcon;
  title: string;
  detail: string;
  count?: string | number;
  attention?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex min-h-[62px] items-center gap-3 border-t py-3 text-[var(--black)] hover:text-[var(--red-hover)]",
        attention ? "border-[var(--red-soft-line)]" : "border-[var(--line-table)]",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "grid size-[38px] flex-none place-items-center rounded-xl bg-[var(--surface)]",
          attention ? "text-[var(--red-dark)]" : "text-[var(--black)]",
        )}
      >
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{title}</span>
        <span className="block text-[13px] text-[var(--text-soft)]">{detail}</span>
      </span>
      {count != null ? (
        <Badge
          variant={attention ? "attention" : "quiet"}
          className={attention ? "bg-[var(--surface)]" : undefined}
        >
          {count}
        </Badge>
      ) : null}
    </Link>
  );
}

/** The design's .rate: a 64px bar beside the figure, dropped below 1121px. */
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
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((p) => /[A-Za-z0-9]/.test(p[0] ?? ""));
  const letters = (parts.length > 1 ? `${parts[0][0]}${parts[parts.length - 1][0]}` : parts[0] ?? "")
    .slice(0, 2)
    .toUpperCase();
  return letters || "\u2014";
}

/** Hours are shown to two places at most, never as 7.000000000001. */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Five dates under the bars, as the design's rail does: first, quarter, middle,
 * three quarters, last. The two quarter labels are hidden on a phone, leaving
 * three, so the rail never crowds.
 */
function pickDateLabels(days: Day[]): string[] {
  if (days.length <= 5) return days.map((d) => d.label);
  const last = days.length - 1;
  return [0, 0.25, 0.5, 0.75, 1].map((f) => days[Math.round(f * last)].label);
}
