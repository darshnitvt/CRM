"use client";

import * as React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, Download, FileText, Info } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  rpc,
  type FinancialRow,
  type FinancialTrendRow,
  type PartnerTotalRow,
  type ReportHoursRow,
} from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { money, monthLabel, percent } from "@/lib/format";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Table, TBody, TD, TFoot, THead, TH, TR } from "@/components/ui/table";
import { ChartFrame } from "@/components/charts/chart-frame";
import { ChartTooltip } from "@/components/charts/tooltip";
import { SplitPie, type Share } from "@/components/charts/split-pie";
import { InitialsTile } from "@/components/charts/hour-lines";
import { AXIS, HOURS, LINE, SHARE, axisProps } from "@/components/charts/theme";
import { PageHeader } from "@/components/page-header";
import { PeriodPicker } from "@/components/period-picker";
import { cn } from "@/lib/utils";
import { downloadCsv, downloadPdf, type Column } from "@/lib/report-export";
import { describeRange, isoDate, resolveRange, type RangeKind } from "@/lib/report-range";

type Which = "hotels" | "months" | "partners" | "hours";
type Hotel = { id: string; hotel_code: string; name: string };

/**
 * The three parts of one hotel's money, in a fixed order that every chart,
 * table and legend on this screen uses:
 *
 *   hotel_amount       what the hotel earns      SHARE.hotel,   red
 *   tvt_net            what TVT is left with     SHARE.tvt,     near-black
 *   partner_commission what the partner takes    SHARE.partner, pale pink
 *
 * They are disjoint and they sum to the whole value of the approved hours,
 * which is why the pie is honest here: the slices are parts of a whole, not
 * three unrelated measures sharing one circle.
 *
 * Every colour below comes from components/charts/theme.ts. No hex is written
 * on this page.
 */
const SHARES = [
  { key: "hotel", label: "Hotels earn" },
  { key: "tvt", label: "TVT keeps" },
  { key: "partner", label: "Referral partner" },
] as const;

/*
  The design's .stack-on-phone. At 620px and under a wide row stops being a row
  and becomes a block of three columns, each cell carrying its own column name,
  so the page never has to scroll sideways.

  The breakpoints on this page read 621, 901 and 1121 rather than the design's
  620, 900 and 1120 because Tailwind v4 compiles max-[Npx] to `width < N`, not
  `width <= N`. One more pixel is what makes the boundary width itself fall on
  the small side, as the design's own container queries do.
*/
const STACK_HEAD = "max-[621px]:absolute max-[621px]:[clip-path:inset(50%)]";
const STACK_ROW =
  "max-[621px]:grid max-[621px]:grid-cols-3 max-[621px]:gap-2.5 max-[621px]:px-4 max-[621px]:py-3.5 max-[621px]:border-t max-[621px]:border-[var(--line-table)]";
const STACK_CELL = "max-[621px]:border-0 max-[621px]:p-0! max-[621px]:text-left";

const HOTEL_COLUMNS: Column<FinancialRow>[] = [
  { key: "hotel_code", label: "Hotel ID" },
  { key: "hotel_name", label: "Hotel" },
  { key: "currency", label: "Currency" },
  { key: "approved_hours", label: "Approved hours", numeric: true },
  { key: "hotel_amount", label: "Hotel earns", numeric: true },
  { key: "tvt_fee_pct", label: "TVT fee %", numeric: true },
  { key: "tvt_fee", label: "TVT fee", numeric: true },
  { key: "partner_name", label: "Referral partner" },
  { key: "commission_pct", label: "Commission %", numeric: true },
  { key: "partner_commission", label: "Partner takes", numeric: true },
  { key: "tvt_net", label: "TVT keeps", numeric: true },
];

const PARTNER_COLUMNS: Column<PartnerTotalRow>[] = [
  { key: "partner_code", label: "Partner ID" },
  { key: "partner_name", label: "Partner" },
  { key: "hotels", label: "Hotels", numeric: true },
  { key: "hotel_amount", label: "Hotel amount", numeric: true },
  { key: "commission", label: "Commission", numeric: true },
];

const MONTH_COLUMNS: Column<FinancialTrendRow>[] = [
  { key: "period_month", label: "Month" },
  { key: "hotel_amount", label: "Hotel earns", numeric: true },
  { key: "tvt_fee", label: "TVT fee", numeric: true },
  { key: "partner_commission", label: "Partner takes", numeric: true },
  { key: "tvt_net", label: "TVT keeps", numeric: true },
];

const HOURS_COLUMNS: Column<ReportHoursRow>[] = [
  { key: "work_date", label: "Date" },
  { key: "hotel_code", label: "Hotel ID" },
  { key: "hotel_name", label: "Hotel" },
  { key: "employees", label: "Employees", numeric: true },
  { key: "total_hours", label: "Recorded hours", numeric: true },
  { key: "approved_hours", label: "Approved hours", numeric: true },
  { key: "approval_rate", label: "Approved %", numeric: true },
];

const today = () => isoDate();

/** "2026-12-01" -> "Dec 2026", short enough for an axis tick, year kept. */
export function shortMonth(iso: string): string {
  const full = monthLabel(iso);
  const [name, year] = full.split(" ");
  return name && year ? `${name.slice(0, 3)} ${year}` : full;
}

/** Two letters for a hotel's tile, taken from the words of its name. */
function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "??";
  return `${words[0][0] ?? ""}${words[1]?.[0] ?? ""}`.toUpperCase();
}

export function FinanceClient() {
  const [which, setWhich] = React.useState<Which>("hotels");
  const [kind, setKind] = React.useState<RangeKind>("month");
  const [anchor, setAnchor] = React.useState(today);
  const [customFrom, setCustomFrom] = React.useState(today);
  const [customTo, setCustomTo] = React.useState(today);
  const [hotelId, setHotelId] = React.useState("");

  const { from, to } = resolveRange(kind, anchor, customFrom, customTo);

  const hotels = useAsync<Hotel[]>(async () => {
    const { data, error } = await createClient()
      .from("hotels")
      .select("id, hotel_code, name")
      .order("hotel_no");
    if (error) throw new Error(error.message);
    return (data ?? []) as Hotel[];
  }, []);

  const rows = useAsync<FinancialRow[]>(
    () => rpc.financialAnalysis(createClient(), { from, to, hotelId: hotelId || null }),
    [from, to, hotelId],
  );

  const trend = useAsync<FinancialTrendRow[]>(
    () => rpc.financialTrend(createClient(), { from, to, hotelId: hotelId || null }),
    [from, to, hotelId],
  );

  // Partner totals are deliberately not filtered by hotel: a partner's earnings
  // are the sum across their hotels, and filtering to one would quietly show a
  // smaller number under the same label.
  const partners = useAsync<PartnerTotalRow[]>(
    () => rpc.financialByPartner(createClient(), { from, to }),
    [from, to],
  );

  const hoursRows = useAsync<ReportHoursRow[]>(
    () => rpc.reportHours(createClient(), { from, to, hotelId: hotelId || null }),
    [from, to, hotelId],
  );

  const data = rows.data ?? [];
  const period = describeRange(from, to);
  const hotel = (hotels.data ?? []).find((h) => h.id === hotelId);
  const scope = hotel ? `${hotel.hotel_code} — ${hotel.name}` : "all hotels";

  // Hotels can be on different currencies, and adding those together would be a
  // made-up number. Totals are shown only when every row agrees; otherwise the
  // tiles say so, no "All hotels" line is drawn under any table, and the reader
  // is sent to the per-hotel rows instead.
  const currencies = Array.from(new Set(data.map((r) => r.currency)));
  const oneCurrency = currencies.length === 1 ? currencies[0] : null;
  const mixed = currencies.length > 1;

  const totals = data.reduce(
    (a, r) => ({
      hours: a.hours + Number(r.approved_hours),
      hotel: a.hotel + Number(r.hotel_amount),
      fee: a.fee + Number(r.tvt_fee),
      partner: a.partner + Number(r.partner_commission),
      net: a.net + Number(r.tvt_net),
    }),
    { hours: 0, hotel: 0, fee: 0, partner: 0, net: 0 },
  );

  const amount = (v: number) => (oneCurrency ? money(v, oneCurrency) : v.toFixed(2));

  /** "$6.5k" for a bar's own label, where the full figure will not fit. */
  const compact = (v: number) => {
    if (!oneCurrency) return v.toFixed(0);
    try {
      return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: oneCurrency,
        notation: "compact",
        maximumFractionDigits: 1,
      }).format(v);
    } catch {
      return v.toFixed(0);
    }
  };

  // ---- Where the money goes ----
  const pieTotal = totals.hotel + totals.net + totals.partner;
  const sharePercent = (v: number) =>
    pieTotal ? `${((v / pieTotal) * 100).toFixed(1)}%` : "—";
  const shareValue = (key: (typeof SHARES)[number]["key"]) =>
    key === "hotel" ? totals.hotel : key === "tvt" ? totals.net : totals.partner;

  const shares: Share[] = SHARES.map((s) => ({
    key: s.key,
    label: s.label,
    value: shareValue(s.key),
    amount: amount(shareValue(s.key)),
    percent: sharePercent(shareValue(s.key)),
  }));

  // ---- Amount by hotel ----
  // One row a hotel: what it earns, then TVT's fee on top. The two together are
  // the whole value of that hotel's approved hours, so the widest row fills the
  // track and every other row is measured against it on the same scale.
  const hotelBarMax = Math.max(
    1,
    ...data.map((r) => Number(r.hotel_amount) + Number(r.tvt_fee)),
  );
  const barWidth = (v: number) => `${((v / hotelBarMax) * 98).toFixed(2)}%`;

  // ---- Amount by month ----
  // tvt_fee is carried straight through from the database rather than rebuilt
  // from tvt_net + partner_commission: the two could differ by a cent after
  // rounding, and the month table and the CSV must report one figure, not two.
  const byMonth = (trend.data ?? []).map((t) => ({
    name: shortMonth(t.period_month),
    full: t.period_month,
    hotel_amount: Number(t.hotel_amount),
    tvt_fee: Number(t.tvt_fee),
    tvt_net: Number(t.tvt_net),
    partner_commission: Number(t.partner_commission),
  }));
  const monthMax = Math.max(1, ...byMonth.map((m) => m.hotel_amount));

  const partnerRows = partners.data ?? [];

  // ---- Hours and approvals ----
  const hrs = hoursRows.data ?? [];
  const hourTotals = hrs.reduce(
    (a, r) => ({
      recorded: a.recorded + Number(r.total_hours),
      approved: a.approved + Number(r.approved_hours),
    }),
    { recorded: 0, approved: 0 },
  );
  const approvalRate = hourTotals.recorded
    ? (hourTotals.approved / hourTotals.recorded) * 100
    : 0;

  /** Recorded and approved per hotel. Grouped, never stacked: approved hours
   *  are part of the recorded ones, so stacking them would count twice. */
  const hoursByHotel = Object.values(
    hrs.reduce<Record<string, { name: string; recorded: number; approved: number }>>((acc, r) => {
      const k = r.hotel_code;
      acc[k] ??= { name: k, recorded: 0, approved: 0 };
      acc[k].recorded += Number(r.total_hours);
      acc[k].approved += Number(r.approved_hours);
      return acc;
    }, {}),
  );

  /** The same two numbers by day, drawn as two lines for the same reason. */
  const hoursByDay = Object.values(
    hrs.reduce<Record<string, { name: string; recorded: number; approved: number }>>((acc, r) => {
      const k = r.work_date;
      acc[k] ??= { name: k, recorded: 0, approved: 0 };
      acc[k].recorded += Number(r.total_hours);
      acc[k].approved += Number(r.approved_hours);
      return acc;
    }, {}),
  ).sort((a, b) => a.name.localeCompare(b.name));

  const nothingConfigured =
    data.length > 0 && totals.fee === 0 && totals.partner === 0 && totals.hotel > 0;

  function save(format: "csv" | "pdf") {
    const stem = `tvt-crm-analysis-${which}-${from}_${to}`;
    const subtitle = `${period} · ${scope}`;
    const note = mixed
      ? "Hotels in this report use more than one currency, so no column has been totalled."
      : undefined;

    const jobs = {
      hotels: () => [data, HOTEL_COLUMNS, "Financial analysis by hotel", subtitle] as const,
      months: () =>
        [trend.data ?? [], MONTH_COLUMNS, "Financial analysis month by month", subtitle] as const,
      partners: () =>
        [
          partnerRows,
          PARTNER_COLUMNS,
          "Referral partner commission",
          `${period} · all hotels`,
        ] as const,
      hours: () => [hrs, HOURS_COLUMNS, "Hours and approvals", subtitle] as const,
    };

    const [r, c, title, sub] = jobs[which]();
    if (format === "csv") downloadCsv(r as never[], c as Column<never>[], `${stem}.csv`);
    else
      downloadPdf(r as never[], c as Column<never>[], `${stem}.pdf`, {
        title,
        subtitle: sub,
        note,
      });
  }

  const exportCount =
    which === "hotels"
      ? data.length
      : which === "months"
        ? byMonth.length
        : which === "partners"
          ? partnerRows.length
          : hrs.length;

  const loading = rows.loading || hoursRows.loading;
  const error = rows.error ?? hoursRows.error;

  const tableTitle =
    which === "hotels"
      ? "The split for each hotel"
      : which === "months"
        ? "Money month by month"
        : which === "partners"
          ? "Referral partners"
          : "Hours and approvals";

  return (
    <>
      <PageHeader
        title="Financial analysis"
        description="Where the money goes, for any period."
        actions={
          <>
            <Button variant="outline" onClick={() => save("csv")} disabled={exportCount === 0}>
              <Download aria-hidden /> CSV
            </Button>
            <Button onClick={() => save("pdf")} disabled={exportCount === 0}>
              <FileText aria-hidden /> PDF
            </Button>
          </>
        }
      />

      <div className="space-y-5">
        {/* The design's .filter-bar: the period on the left, what to look at
            and what to download on the right. */}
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
            idPrefix="finance"
          />

          <div className="flex flex-wrap items-end gap-3 max-[621px]:w-full">
            <div className="max-[621px]:flex-[1_1_130px]">
              <Label htmlFor="hotel" className="mb-1">
                Hotel
              </Label>
              <Select
                id="hotel"
                value={hotelId}
                onChange={(e) => setHotelId(e.target.value)}
                className="w-[190px] max-[621px]:w-full"
              >
                <option value="">All hotels</option>
                {(hotels.data ?? []).map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.hotel_code} — {h.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="max-[621px]:flex-[1_1_130px]">
              <Label htmlFor="which" className="mb-1">
                Table and download
              </Label>
              <Select
                id="which"
                value={which}
                onChange={(e) => setWhich(e.target.value as Which)}
                className="w-[190px] max-[621px]:w-full"
              >
                <option value="hotels">Money by hotel</option>
                <option value="months">Money month by month</option>
                <option value="partners">Referral partners</option>
                <option value="hours">Hours and approvals</option>
              </Select>
            </div>
          </div>
        </div>

        <p className="text-[13px] text-[var(--text-muted)]">
          Covering <strong className="font-semibold">{period}</strong> for{" "}
          <strong className="font-semibold">{scope}</strong>. The download has {exportCount} row
          {exportCount === 1 ? "" : "s"}.
        </p>

        {loading ? <LoadingState label="Working out the analysis" /> : null}
        {error ? <ErrorState error={error} /> : null}

        {!loading && !error && data.length === 0 && hrs.length === 0 ? (
          <EmptyState
            title="Nothing to analyse"
            detail="No hours were recorded in this period, so there is nothing to split and nothing to chart."
          />
        ) : null}

        {!loading && !error && (data.length > 0 || hrs.length > 0) ? (
          <Settle>
            {/* ============================ MONEY ============================ */}
            <div className="grid grid-cols-4 gap-3.5 max-[901px]:grid-cols-2 max-[621px]:gap-2.5">
              <Tile
                dark
                label="Hotels earn"
                value={mixed ? "—" : amount(totals.hotel)}
                detail={`${totals.hours.toFixed(2)} approved hours × rate`}
              />
              <Tile
                label="TVT fee"
                value={mixed ? "—" : amount(totals.fee)}
                detail="% of each hotel amount"
              />
              <Tile
                label="Referral partner"
                value={mixed ? "—" : amount(totals.partner)}
                detail="% of the hotel amount"
              />
              <Tile
                label="TVT keeps"
                value={mixed ? "—" : amount(totals.net)}
                detail="Fee less commission"
              />
            </div>

            {/* The split model has not been settled, so the page says so in
                plain words rather than presenting the percentages as final. */}
            <p className="m-0 flex items-start gap-3 rounded-[18px] bg-[var(--chip-attention)] px-[18px] py-3.5 text-[var(--chip-attention-text)]">
              <AlertTriangle className="mt-0.5 size-5 flex-none" aria-hidden />
              <span>
                <b className="font-semibold">The split is not final.</b> How an amount is divided
                between the hotel, TVT and a referral partner has not been settled yet, so these
                percentages can still change. A hotel with no percentage set counts as 0% and shows
                nothing — that zero is a real zero, not a missing number.
              </span>
            </p>

            {mixed ? (
              <Alert variant="info" className="flex items-start gap-2">
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                <AlertDescription>
                  These hotels use more than one currency ({currencies.join(", ")}). Adding them
                  together would be a made-up number, so nothing here is totalled — read the figures
                  per hotel in the table below, or filter to one hotel.
                </AlertDescription>
              </Alert>
            ) : null}

            {nothingConfigured ? (
              <Alert variant="info" className="flex items-start gap-2">
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                <AlertDescription>
                  TVT&rsquo;s fee and the partner commission are still 0% on every hotel here, so
                  those two figures read zero. Set them on a hotel&rsquo;s own page, under
                  &ldquo;Fee and referral partner&rdquo;.
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="grid grid-cols-2 gap-[22px] max-[901px]:grid-cols-1">
              {/* Parts of a whole over the period: a pie is honest for three
                  disjoint shares that sum to the total. */}
              <ChartFrame
                fluid
                title="Where the money goes"
                description="The whole value of the approved hours in this period, split three ways."
                columns={["Share", "Amount", "Part"]}
                rows={shares.map((s) => [s.label, s.amount, s.percent ?? "—"])}
              >
                <div className="h-full overflow-y-auto">
                  <SplitPie
                    shares={shares}
                    summary={`Pie chart. ${shares
                      .map((s) => `${s.label} ${s.amount}, ${s.percent}`)
                      .join(". ")}.`}
                  />
                </div>
              </ChartFrame>

              <ChartFrame
                fluid
                title="Amount by hotel"
                description="What each hotel earns, with TVT's fee on top. One scale for every row."
                columns={["Hotel", "Amount", "TVT fee"]}
                rows={[
                  ...data.map((r) => [
                    r.hotel_name,
                    money(Number(r.hotel_amount), r.currency),
                    money(Number(r.tvt_fee), r.currency),
                  ]),
                  // One currency only: see the note on `oneCurrency` above.
                  ...(oneCurrency && data.length > 1
                    ? [["All hotels", amount(totals.hotel), amount(totals.fee)]]
                    : []),
                ]}
              >
                <div
                  className="h-full overflow-y-auto"
                  tabIndex={0}
                  role="group"
                  aria-label="Amount by hotel"
                >
                  <div
                    role="img"
                    aria-label={`Bar for each hotel. ${data
                      .map(
                        (r) =>
                          `${r.hotel_name} ${money(Number(r.hotel_amount), r.currency)}, fee ${money(
                            Number(r.tvt_fee),
                            r.currency,
                          )}`,
                      )
                      .join(". ")}.`}
                  >
                    {data.map((r) => (
                      <div key={r.hotel_id} className="py-[9px]">
                        <div className="flex justify-between gap-2.5">
                          <span className="min-w-0 truncate">{r.hotel_name}</span>
                          <span className="flex-none font-semibold tabular-nums">
                            {money(Number(r.hotel_amount), r.currency)}
                          </span>
                        </div>
                        <div className="mt-[7px] flex h-3.5 gap-[3px]">
                          <span
                            className="rounded-[5px]"
                            style={{
                              width: barWidth(Number(r.hotel_amount)),
                              background: SHARE.hotel,
                            }}
                          />
                          <span
                            className="rounded-[5px]"
                            style={{
                              width: barWidth(Number(r.tvt_fee)),
                              background: SHARE.tvt,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  <Swatches
                    className="mt-2"
                    items={[
                      { text: "Hotel earns", colour: SHARE.hotel },
                      { text: "TVT fee", colour: SHARE.tvt },
                    ]}
                  />
                </div>
              </ChartFrame>
            </div>

            <div className="grid gap-5 [grid-template-columns:minmax(0,2.1fr)_minmax(0,1fr)] max-[1121px]:grid-cols-1">
              {/* Two lines, never a stack and never two axes: recorded and
                  approved are the same measure on the same scale, and approved
                  hours are part of the recorded ones. */}
              <ChartFrame
                title="Recorded and approved hours, day by day"
                description="Approved hours are part of the recorded ones, so the two are drawn on one scale, one line each."
                columns={["Day", "Recorded", "Approved"]}
                rows={[
                  ...hoursByDay.map((d) => [
                    d.name,
                    d.recorded.toFixed(2),
                    d.approved.toFixed(2),
                  ]),
                  ...(hoursByDay.length > 1
                    ? [
                        [
                          `${hoursByDay.length} days`,
                          hourTotals.recorded.toFixed(2),
                          hourTotals.approved.toFixed(2),
                        ],
                      ]
                    : []),
                ]}
              >
                <div className="flex h-full flex-col">
                  <div
                    className="min-h-0 flex-1"
                    role="img"
                    aria-label={`Two lines, one a day from ${from} to ${to}: ${hourTotals.recorded.toFixed(
                      2,
                    )} hours recorded in all and ${hourTotals.approved.toFixed(
                      2,
                    )} approved, ${percent(approvalRate)} of them.`}
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={hoursByDay}
                        margin={{ top: 8, right: 12, bottom: 0, left: 0 }}
                      >
                        <CartesianGrid stroke={AXIS.grid} vertical={false} />
                        <XAxis
                          dataKey="name"
                          {...axisProps}
                          /* Fewer dates when the panel is narrow: Recharts drops
                             a tick rather than letting two overlap. */
                          interval="preserveStartEnd"
                          minTickGap={26}
                          tickFormatter={(v: string, i: number) =>
                            i === 0 ? v.slice(5).replace("-", "/") : v.slice(8)
                          }
                        />
                        <YAxis {...axisProps} width={44} />
                        <Tooltip
                          content={<ChartTooltip format={(v) => `${v.toFixed(2)} h`} />}
                          cursor={{ stroke: AXIS.grid }}
                        />
                        <Line
                          type="monotone"
                          dataKey="recorded"
                          name="Recorded"
                          stroke={HOURS.notApproved}
                          strokeDasharray="5 4"
                          {...LINE}
                          strokeWidth={2.5}
                        />
                        <Line
                          type="monotone"
                          dataKey="approved"
                          name="Approved"
                          stroke={HOURS.approved}
                          {...LINE}
                          strokeWidth={3}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                  <Swatches
                    className="mt-2.5"
                    items={[
                      { text: "Recorded", colour: HOURS.notApproved, dashed: true },
                      { text: "Approved", colour: HOURS.approved, dashed: false },
                    ]}
                  />
                </div>
              </ChartFrame>

              <ChartFrame
                fluid
                title="Amount by month"
                description="What all the hotels earned in each month the period touches."
                columns={["Month", "Amount"]}
                rows={byMonth.map((m) => [m.name, amount(m.hotel_amount)])}
              >
                <div
                  className="grid h-full auto-cols-fr grid-flow-col items-end gap-3 text-center max-[621px]:gap-1.5"
                  role="img"
                  aria-label={`A bar a month. ${byMonth
                    .map((m) => `${m.name} ${amount(m.hotel_amount)}`)
                    .join(". ")}.`}
                >
                  {byMonth.map((m, i) => (
                    <div key={m.full} className="grid min-w-0 gap-[7px]">
                      {/* Past eight months the figures would collide, and the
                          table view carries them anyway. */}
                      {byMonth.length <= 8 ? (
                        <span className="text-[13px] font-semibold tabular-nums max-[621px]:text-[12px]">
                          {compact(m.hotel_amount)}
                        </span>
                      ) : null}
                      <span
                        className="block rounded-[9px]"
                        style={{
                          height: `${Math.max(2, (m.hotel_amount / monthMax) * 160).toFixed(1)}px`,
                          background: i === byMonth.length - 1 ? SHARE.hotel : SHARE.tvt,
                        }}
                      />
                      <span className="truncate text-[13px] text-[var(--text-muted)] max-[621px]:text-[12px]">
                        {m.name}
                      </span>
                    </div>
                  ))}
                </div>
              </ChartFrame>
            </div>

            {/* ====================== HOURS AND APPROVALS ====================== */}
            <div className="grid grid-cols-4 gap-3.5 max-[901px]:grid-cols-2 max-[621px]:gap-2.5">
              <Tile
                label="Hours recorded"
                value={hourTotals.recorded.toFixed(2)}
                detail="What the Minute app reported"
              />
              <Tile
                label="Hours approved"
                value={hourTotals.approved.toFixed(2)}
                detail="What earns an amount"
              />
              <Tile
                label="Approval rate"
                value={percent(approvalRate)}
                detail="Approved out of recorded"
              />
              <Tile
                label="Hotels in this period"
                value={String(data.length)}
                detail={oneCurrency ? `All in ${oneCurrency}` : `${currencies.length} currencies`}
              />
            </div>

            {/* Grouped, not stacked: approved hours are part of the recorded
                ones, so a stack would show the same hour twice. */}
            <ChartFrame
              title="Recorded against approved, by hotel"
              description="Two bars per hotel, side by side. Approved hours are part of the recorded ones, so they are never stacked on them."
              columns={["Hotel ID", "Recorded", "Approved", "Approved %"]}
              rows={hoursByHotel.map((h) => [
                h.name,
                h.recorded.toFixed(2),
                h.approved.toFixed(2),
                h.recorded ? `${((h.approved / h.recorded) * 100).toFixed(1)}%` : "—",
              ])}
            >
              <div
                className="h-full"
                role="img"
                aria-label={`Two bars for each of ${hoursByHotel.length} hotels: hours recorded and, beside them, hours approved.`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={hoursByHotel} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                    <CartesianGrid stroke={AXIS.grid} vertical={false} />
                    <XAxis dataKey="name" {...axisProps} />
                    <YAxis {...axisProps} width={44} />
                    <Tooltip
                      content={<ChartTooltip format={(v) => `${v.toFixed(2)} h`} />}
                      cursor={{ fill: AXIS.grid, fillOpacity: 0.45 }}
                    />
                    <Bar
                      dataKey="recorded"
                      name="Recorded"
                      fill={HOURS.notApproved}
                      radius={[5, 5, 0, 0]}
                    />
                    <Bar
                      dataKey="approved"
                      name="Approved"
                      fill={HOURS.approved}
                      radius={[5, 5, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartFrame>

            {/* ============================ TABLE ============================ */}
            {/* The design's .panel-flush: the table runs to the panel's own
                edges, so the panel clips it rather than padding it. */}
            <Card className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-[22px] pb-3 pt-[22px]">
                <h2 className="font-display text-[18px] font-semibold tracking-[-0.01em]">
                  {tableTitle}
                </h2>
                <p className="text-[13px] text-[var(--text-muted)]">
                  Exactly what the CSV and the PDF contain.
                </p>
              </div>

              {which === "hotels" ? (
                <Table>
                  <THead className={STACK_HEAD}>
                    <TR>
                      <TH>Hotel</TH>
                      <TH>Currency</TH>
                      <TH>Approved hours</TH>
                      <TH>Hotel earns</TH>
                      <TH>TVT fee %</TH>
                      <TH>TVT fee</TH>
                      <TH className="text-left">Partner</TH>
                      <TH>Commission %</TH>
                      <TH>Commission</TH>
                      <TH>TVT keeps</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {data.map((r) => (
                      <TR key={r.hotel_id} className={STACK_ROW}>
                        <TD className={cn(STACK_CELL, "max-[621px]:col-span-full")}>
                          <span className="flex items-center gap-3">
                            <InitialsTile text={initialsOf(r.hotel_name)} />
                            <span className="min-w-0">
                              <span className="block truncate font-semibold">{r.hotel_name}</span>
                              <span className="block text-[13px] text-[var(--text-muted)]">
                                {r.hotel_code}
                              </span>
                            </span>
                          </span>
                        </TD>
                        <Cell label="Currency">{r.currency}</Cell>
                        <Cell label="Approved hours">
                          {Number(r.approved_hours).toFixed(2)}
                        </Cell>
                        <Cell label="Hotel earns">
                          {money(Number(r.hotel_amount), r.currency)}
                        </Cell>
                        <Cell label="TVT fee %">{percent(Number(r.tvt_fee_pct))}</Cell>
                        <Cell label="TVT fee">{money(Number(r.tvt_fee), r.currency)}</Cell>
                        <Cell label="Partner" className="text-left">
                          {r.partner_name ?? (
                            <span className="text-[var(--text-muted)]">None</span>
                          )}
                        </Cell>
                        <Cell label="Commission %">{percent(Number(r.commission_pct))}</Cell>
                        <Cell label="Commission">
                          {money(Number(r.partner_commission), r.currency)}
                        </Cell>
                        <Cell label="TVT keeps" className="font-semibold">
                          {money(Number(r.tvt_net), r.currency)}
                        </Cell>
                      </TR>
                    ))}
                  </TBody>
                  {/* An "All hotels" line is drawn only when every row is in the
                      same currency. Adding two currencies would be fiction. */}
                  {oneCurrency && data.length > 1 ? (
                    <TFoot>
                      <TR className={STACK_ROW}>
                        <TD className={cn(STACK_CELL, "max-[621px]:col-span-full font-semibold")}>
                          All hotels
                        </TD>
                        <Cell label="Currency">{oneCurrency}</Cell>
                        <Cell label="Approved hours">{totals.hours.toFixed(2)}</Cell>
                        <Cell label="Hotel earns">{amount(totals.hotel)}</Cell>
                        <Cell label="TVT fee %">{""}</Cell>
                        <Cell label="TVT fee">{amount(totals.fee)}</Cell>
                        <Cell label="Partner" className="text-left">
                          {""}
                        </Cell>
                        <Cell label="Commission %">{""}</Cell>
                        <Cell label="Commission">{amount(totals.partner)}</Cell>
                        <Cell label="TVT keeps">{amount(totals.net)}</Cell>
                      </TR>
                    </TFoot>
                  ) : null}
                </Table>
              ) : which === "months" ? (
                <Table>
                  <THead className={STACK_HEAD}>
                    <TR>
                      {MONTH_COLUMNS.map((c) => (
                        <TH key={c.key}>{c.label}</TH>
                      ))}
                    </TR>
                  </THead>
                  <TBody>
                    {byMonth.map((m) => (
                      <TR key={m.full} className={STACK_ROW}>
                        <TD className={cn(STACK_CELL, "max-[621px]:col-span-full font-semibold")}>
                          {m.name}
                        </TD>
                        <Cell label="Hotel earns">{amount(m.hotel_amount)}</Cell>
                        {/* The stored fee, not net + commission: see byMonth. */}
                        <Cell label="TVT fee">{amount(m.tvt_fee)}</Cell>
                        <Cell label="Partner takes">{amount(m.partner_commission)}</Cell>
                        <Cell label="TVT keeps">{amount(m.tvt_net)}</Cell>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              ) : which === "partners" ? (
                partnerRows.length === 0 ? (
                  <div className="px-[22px] pb-[22px]">
                    <EmptyState
                      title="No referral partners yet"
                      detail="Add a partner and put a hotel on them from that hotel's own page."
                    />
                  </div>
                ) : (
                  <Table>
                    <THead className={STACK_HEAD}>
                      <TR>
                        {PARTNER_COLUMNS.map((c) => (
                          <TH key={c.key}>{c.label}</TH>
                        ))}
                      </TR>
                    </THead>
                    <TBody>
                      {partnerRows.map((p) => (
                        <TR key={p.partner_id} className={STACK_ROW}>
                          <TD
                            className={cn(STACK_CELL, "max-[621px]:col-span-full font-semibold")}
                          >
                            {p.partner_code}
                          </TD>
                          <Cell label="Partner" className="text-left">
                            {p.partner_name}
                          </Cell>
                          <Cell label="Hotels">{p.hotels}</Cell>
                          <Cell label="Hotel amount">{amount(Number(p.hotel_amount))}</Cell>
                          <Cell label="Commission">{amount(Number(p.commission))}</Cell>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                )
              ) : (
                <>
                  <Table>
                    <THead className={STACK_HEAD}>
                      <TR>
                        {HOURS_COLUMNS.map((c) => (
                          <TH key={c.key}>{c.label}</TH>
                        ))}
                      </TR>
                    </THead>
                    <TBody>
                      {hrs.slice(0, 200).map((r, i) => (
                        <TR key={`${r.work_date}-${r.hotel_id}-${i}`} className={STACK_ROW}>
                          <TD
                            className={cn(STACK_CELL, "max-[621px]:col-span-full font-semibold")}
                          >
                            {r.work_date}
                          </TD>
                          <Cell label="Hotel ID">{r.hotel_code}</Cell>
                          <Cell label="Hotel" className="text-left">
                            {r.hotel_name}
                          </Cell>
                          <Cell label="Employees">{r.employees}</Cell>
                          <Cell label="Recorded hours">{r.total_hours}</Cell>
                          <Cell label="Approved hours">{r.approved_hours}</Cell>
                          <Cell label="Approved %">{r.approval_rate}%</Cell>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                  {hrs.length > 200 ? (
                    <p className="px-[22px] py-3.5 text-[13px] text-[var(--text-muted)]">
                      Showing the first 200 of {hrs.length}. The download has all of them.
                    </p>
                  ) : null}
                </>
              )}
            </Card>
          </Settle>
        ) : null}
      </div>
    </>
  );
}

/**
 * A 200ms settle once the figures are in. globals.css already cuts every
 * transition to nothing under prefers-reduced-motion, so this switches itself
 * off there without a second rule.
 */
function Settle({ children }: { children: React.ReactNode }) {
  const [shown, setShown] = React.useState(false);
  React.useEffect(() => {
    // On the next frame, not in the effect body: the first paint has to happen
    // at opacity 0 for there to be anything to fade from.
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div
      className={cn(
        "space-y-5 transition-opacity duration-200",
        shown ? "opacity-100" : "opacity-0",
      )}
    >
      {children}
    </div>
  );
}

/** The design's .tiles cell. The first figure of a group wears the black card. */
function Tile({
  label,
  value,
  detail,
  dark,
}: {
  label: string;
  value: string;
  detail: string;
  dark?: boolean;
}) {
  const quiet = dark ? "text-[var(--on-black-muted)]" : "text-[var(--text-muted)]";
  return (
    <Card
      tone={dark ? "dark" : "surface"}
      className="rounded-[20px] px-5 py-4 max-[621px]:px-3.5 max-[621px]:py-3.5"
    >
      <span className={cn("block text-[13px]", quiet)}>{label}</span>
      <span className="block font-display text-[28px] font-semibold leading-[1.25] tracking-[-0.02em] tabular-nums max-[621px]:text-[22px]">
        {value}
      </span>
      <span className={cn("block text-[13px]", quiet)}>{detail}</span>
    </Card>
  );
}

/** A legend. Every chart with two or more series carries one, in words. */
function Swatches({
  items,
  className,
}: {
  items: Array<{ text: string; colour: string; dashed?: boolean }>;
  className?: string;
}) {
  return (
    <p className={cn("flex flex-wrap gap-x-[18px] gap-y-1 text-[13px] text-[var(--text-muted)]", className)}>
      {items.map((l) => (
        <span key={l.text} className="flex items-center gap-[7px]">
          {l.dashed === undefined ? (
            <span
              aria-hidden
              className="size-2.5 flex-none rounded-[3px]"
              style={{ background: l.colour }}
            />
          ) : (
            <span
              aria-hidden
              className="w-5 flex-none"
              style={{
                borderTop: `3px ${l.dashed ? "dashed" : "solid"} ${l.colour}`,
              }}
            />
          )}
          {l.text}
        </span>
      ))}
    </p>
  );
}

/**
 * One table cell. At 620px and under the row becomes a block, so the cell
 * carries its own column name above the figure.
 */
function Cell({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <TD className={cn(STACK_CELL, className)}>
      <span className="hidden text-[13px] font-normal text-[var(--text-muted)] max-[621px]:block">
        {label}
      </span>
      {children}
    </TD>
  );
}
