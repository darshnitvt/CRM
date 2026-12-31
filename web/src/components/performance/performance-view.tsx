"use client";

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type LabelProps,
} from "recharts";
import { createClient } from "@/lib/supabase/client";
import { rpc, type PerformanceReport } from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { cn } from "@/lib/utils";
import { ChartFrame } from "@/components/charts/chart-frame";
import { ChartTooltip } from "@/components/charts/tooltip";
import { AXIS, HOTEL_LINES, HOURS, LINE, axisProps } from "@/components/charts/theme";
import { ErrorState, LoadingState } from "@/components/states";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TFoot, TH, THead, TR } from "@/components/ui/table";
import { approvalRate, hours, money, monthLabel, percent } from "@/lib/format";

/*
  The design's panel padding: 16px on a phone, growing to 24px on a wide screen.
  A flush panel repeats it on its head so the table rules run the full width.
*/
export const PAD = "px-[clamp(16px,2.4vw,24px)]";

/*
  The design's .stack-on-phone. At 620px and under a wide row stops being a row:
  the name goes on top across the full width and the rest of the values fall
  into three labelled columns underneath, each label taken from the cell's
  data-l. Above 620px it is an ordinary table that scrolls inside its panel.
*/
export const STACK_ROW =
  "max-[621px]:grid max-[621px]:grid-cols-3 max-[621px]:gap-x-3 max-[621px]:gap-y-2.5 " +
  "max-[621px]:border-t max-[621px]:border-[var(--line-table)] max-[621px]:px-4 max-[621px]:py-3.5";
export const STACK_NAME =
  "max-[621px]:col-span-3 max-[621px]:border-0! max-[621px]:p-0! max-[621px]:text-left!";
export const STACK_CELL =
  "max-[621px]:border-0! max-[621px]:p-0! max-[621px]:text-left! " +
  "max-[621px]:before:block max-[621px]:before:text-[13px] max-[621px]:before:font-normal " +
  "max-[621px]:before:text-[var(--text-muted)] max-[621px]:before:content-[attr(data-l)]";

/**
 * What the design calls .desktop-only: the small in-row drawings and the rate
 * bar, which it drops once the panel is narrower than 1121px. Below that width
 * a sparkline is a few pixels wide and tells nobody anything, so the figure
 * beside it carries the row on its own.
 */
export const WIDE_ONLY = "max-[1121px]:hidden";

/** The two-letter tile the design puts in front of a hotel or an employee. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}

/** A name with its two-letter tile, as every first table cell in the design. */
export function NameCell({
  title,
  below,
  tone = "normal",
}: {
  title: string;
  below?: string;
  tone?: "normal" | "quiet";
}) {
  return (
    <span className="flex items-center gap-3">
      <span
        aria-hidden
        className={cn(
          "font-display grid size-9 flex-none place-items-center rounded-xl text-[13px] font-semibold tracking-normal",
          tone === "quiet"
            ? "bg-[var(--chip-quiet)] text-[var(--chip-quiet-text)]"
            : "bg-[var(--chip-normal)] text-[var(--chip-normal-text)]",
        )}
      >
        {initials(title)}
      </span>
      <span className="min-w-0">
        <span className="block font-semibold">{title}</span>
        {below ? (
          <span className="block text-[13px] text-[var(--text-muted)]">{below}</span>
        ) : null}
      </span>
    </span>
  );
}

/**
 * The design's .rate: the percentage with a short bar in front of it. The bar
 * repeats what the figure beside it already says, so it is hidden from a screen
 * reader and dropped altogether under 1121px, where there is no room for it.
 */
export function RateCell({ value }: { value: number }) {
  const width = Math.max(0, Math.min(100, value));
  return (
    <span className="flex items-center justify-end gap-2.5 max-[621px]:justify-start">
      <span
        aria-hidden
        className={cn(
          "h-[7px] w-16 flex-none overflow-hidden rounded-[7px] bg-[var(--line)]",
          "hidden min-[1121px]:block",
        )}
      >
        <span
          className="block h-full rounded-[7px] bg-[var(--red)]"
          style={{ width: `${width}%` }}
        />
      </span>
      <span className="tabular">{percent(value)}</span>
    </span>
  );
}

/**
 * The 84x28 trend the design draws inside a hotel's row. It is the same six
 * months the big chart shows, so it carries an aria-label rather than being
 * hidden: read on its own, a row then still says where the hotel is heading.
 */
export function Sparkline({ values, label }: { values: number[]; label: string }) {
  const n = values.length;
  if (n === 0) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min;
  const x = (i: number) => (n === 1 ? 42 : 3 + (i * 78) / (n - 1));
  const y = (v: number) => (span === 0 ? 14 : 24 - ((v - min) / span) * 20);
  const line = values
    .map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`)
    .join("");

  return (
    <svg
      role="img"
      aria-label={label}
      width="84"
      height="28"
      viewBox="0 0 84 28"
      className="inline-block align-middle"
    >
      <path
        d={`${line}L${x(n - 1).toFixed(1)} 28L${x(0).toFixed(1)} 28z`}
        className="fill-[var(--hour-lines-ground)]"
      />
      <path
        d={line}
        fill="none"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-[var(--red)]"
      />
      {/* An 8px marker, the smallest the mark specs allow, on the newest month. */}
      <circle cx={x(n - 1)} cy={y(values[n - 1])} r={4} className="fill-[var(--red)]" />
    </svg>
  );
}

/**
 * True when the reader has asked for less movement. globals.css switches CSS
 * animation off for them, but a chart animates in JavaScript, so it has to ask.
 */
const LESS_MOTION = "(prefers-reduced-motion: reduce)";

function watchMotion(onChange: () => void) {
  const query = window.matchMedia(LESS_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    watchMotion,
    () => window.matchMedia(LESS_MOTION).matches,
    // Nothing moves until the browser has told us, so the server says no.
    () => false,
  );
}

/** A 200ms load-in, or none at all when the reader has asked for less movement. */
export function useChartMotion() {
  const reduce = usePrefersReducedMotion();
  return { isAnimationActive: !reduce, animationDuration: 200 } as const;
}

// ---------------------------------------------------------------------------
// The six months, one line per hotel
// ---------------------------------------------------------------------------

export type HotelSeries = {
  id: string;
  /** The short tag drawn at the end of the line, e.g. TVT-SERY-2501. */
  tag: string;
  name: string;
  /** Approved hours, oldest month first, in step with `months`. */
  values: number[];
};

/** The most lines the chart may ever draw. Past six, the rest become "Others". */
export const MAX_LINES = 6;

/** Smallest gap, in px, that keeps two 13px end labels from touching. */
const LABEL_GAP = 16;

/**
 * Height of a plotted chart. Recharts fills the box it is handed and has none
 * of its own, and ChartFrame only sets a minimum height, so each chart here
 * states its own. 288px is that minimum, so the panel does not grow either.
 */
const CHART_BOX = "h-72 w-full";

/**
 * Pushes labels apart. Each one starts at the y of its line's last point; going
 * down the list, any label closer than LABEL_GAP to the one above it is moved
 * down, and the whole stack is then lifted by half of what it grew, so the
 * labels stay centred on the lines they belong to.
 *
 * The y values are the ones the chart actually drew with, so this needs to know
 * nothing about the panel's height or the axis scale and keeps working when
 * either changes.
 */
function nudge(ys: Array<number | null>): number[] {
  const order = ys
    .map((y, i) => ({ i, y }))
    .filter((e): e is { i: number; y: number } => e.y != null)
    .sort((a, b) => a.y - b.y);

  const placed = ys.map(() => 0);
  let cursor = Number.NEGATIVE_INFINITY;
  for (const e of order) {
    const at = Math.max(e.y, cursor + LABEL_GAP);
    placed[e.i] = at;
    cursor = at;
  }

  const lowest = order[order.length - 1];
  const lift = lowest ? (placed[lowest.i] - lowest.y) / 2 : 0;
  return ys.map((y, i) => (y == null ? 0 : placed[i] - lift - y));
}

/**
 * Approved hours for every hotel over the last six months.
 *
 * WHY THE LINES ARE LABELLED AND THE LABELS MUST STAY
 * ---------------------------------------------------
 * The line colours are HOTEL_LINES, the client's brand reds and greys, in a
 * fixed order. Read the comment above HOTEL_LINES in charts/theme.ts: the
 * palette validator FAILS on two pairs of them.
 *
 *   #f2797c against #8c8583   dE 3.7 for a red-blind reader - under even the
 *                             6-8 floor where a second encoding could help
 *   #f2797c against #df3139   dE 13.8 for full colour vision - under the 15 at
 *                             which two lines can be told apart at all
 *
 * The colours are the client's brand and are not ours to change, so colour is
 * never allowed to be the only thing that says which hotel a line is. Three
 * things carry that instead, and all three are load-bearing:
 *
 *   1. every line is labelled with the hotel's code at its own end, pushed
 *      clear of its neighbours by nudge() above;
 *   2. the legend under the chart ties each code to the hotel's full name;
 *   3. ChartFrame's table view shows the same figures with no chart at all.
 *
 * Do not "simplify" any of them away, and do not raise the line count above six
 * - past that the five largest hotels keep a line each and the rest are
 * gathered into one "Others" line, because a seventh colour would have to be a
 * repeat.
 */
export function HotelMonthsChart({
  months,
  series,
}: {
  months: Array<{ short: string; full: string }>;
  series: HotelSeries[];
}) {
  const motion = useChartMotion();
  const box = useRef<HTMLDivElement>(null);

  const data = useMemo(
    () =>
      months.map((m, i) => {
        const point: Record<string, string | number> = { month: m.short, full: m.full };
        series.forEach((s, k) => {
          point[`s${k}`] = s.values[i] ?? 0;
        });
        return point;
      }),
    [months, series],
  );

  const last = months.length - 1;

  /*
    Spacing the end labels needs the y the chart actually drew each line's last
    point at, which is only known once it is on the page. So each label is
    rendered at its own line's y and then moved by hand here: no state and no
    second render.

    It has to be watched for, not done once. Recharts holds the labels back
    until the load-in has finished, so when this effect first runs there is
    usually nothing to move yet, and it redraws them again on hover and when the
    panel changes width - the plot gets shorter when the legend below it wraps.
    The MutationObserver catches all of that; it watches childList only, so
    setting the transform below cannot set it off again.
  */
  useEffect(() => {
    const root = box.current;
    if (!root) return;

    const place = () => {
      const labels = Array.from(root.querySelectorAll<SVGTextElement>("[data-end-label]"));
      if (labels.length === 0) return;
      const ys: Array<number | null> = series.map(() => null);
      const at: Array<SVGTextElement | null> = series.map(() => null);
      for (const node of labels) {
        const k = Number(node.dataset.endLabel);
        if (!Number.isInteger(k) || k < 0 || k >= series.length) continue;
        ys[k] = Number(node.getAttribute("y"));
        at[k] = node;
      }
      const moved = nudge(ys);
      at.forEach((node, k) =>
        node?.setAttribute("transform", `translate(0 ${moved[k].toFixed(1)})`),
      );
    };

    place();
    const frame = requestAnimationFrame(place);
    const grown = new MutationObserver(place);
    grown.observe(root, { childList: true, subtree: true });
    const resized = new ResizeObserver(place);
    resized.observe(root);
    return () => {
      cancelAnimationFrame(frame);
      grown.disconnect();
      resized.disconnect();
    };
  }, [series, months]);

  /* Room on the right for the longest code, at 13px semibold. */
  const widest = series.reduce((w, s) => Math.max(w, s.tag.length), 0);
  const rightRoom = Math.min(112, Math.max(56, 14 + widest * 7.6));

  /*
    One renderer per line, kept between renders. Recharts re-renders on hover,
    and a renderer made fresh each time would be a new component type, so React
    would replace the <text> node and lose the offset the effect above put on
    it. Holding them steady means React updates the node instead.
  */
  const endLabels = useMemo(
    () =>
      series.map((s, k) => {
        const Tag = (props: LabelProps) => {
          const { x, y, index } = props;
          if (x == null || y == null || index !== last) return <></>;
          return (
            <text
              data-end-label={k}
              x={Number(x) + 8}
              y={Number(y)}
              textAnchor="start"
              dominantBaseline="middle"
              className="fill-[var(--black)] text-[13px] font-semibold"
            >
              {s.tag}
            </text>
          );
        };
        return Tag;
      }),
    [series, last],
  );

  return (
    <div ref={box} className={cn(CHART_BOX, "flex flex-col")}>
      <div
        role="img"
        aria-label={`Approved hours for each hotel, ${months[0]?.full ?? ""} to ${
          months[last]?.full ?? ""
        }. Each line is labelled with the hotel's ID; the table view lists the same figures.`}
        className="min-h-0 w-full flex-1"
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 12, right: rightRoom, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={AXIS.grid} vertical={false} />
            <XAxis dataKey="month" {...axisProps} minTickGap={22} interval="preserveStartEnd" />
            <YAxis {...axisProps} width={48} />
            <Tooltip
              content={<ChartTooltip format={(v) => `${v.toFixed(2)} h`} />}
              cursor={{ stroke: AXIS.grid }}
            />
            {series.map((s, k) => (
              <Line
                key={s.id}
                type="monotone"
                dataKey={`s${k}`}
                name={`${s.tag} — ${s.name}`}
                stroke={HOTEL_LINES[k]}
                {...LINE}
                {...motion}
              >
                <LabelList dataKey={`s${k}`} content={endLabels[k]} />
              </Line>
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* The legend is the second half of the end labels: the label at a line's
          end is the hotel's ID, and this is what each ID stands for. It sits
          outside the role="img" above so a screen reader can still read it. */}
      <ChartLegend
        items={series.map((s, k) => ({
          id: s.id,
          colour: HOTEL_LINES[k],
          label: `${s.tag} — ${s.name}`,
        }))}
      />
    </div>
  );
}

/** The design's legend: an 18x4 bar of the line's colour, then its name. */
function ChartLegend({
  items,
}: {
  items: Array<{ id: string; colour: string; label: string }>;
}) {
  return (
    <ul className="m-0 mt-3.5 flex flex-none list-none flex-wrap gap-x-[18px] gap-y-1.5 p-0 text-[13px] text-[var(--text-muted)]">
      {items.map((item) => (
        <li key={item.id} className="flex items-center gap-[7px]">
          <span
            aria-hidden
            className="h-1 w-[18px] flex-none rounded-[3px]"
            style={{ background: item.colour }}
          />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// One hotel
// ---------------------------------------------------------------------------

type EmployeeRow = PerformanceReport["employees"][number];

/**
 * One hotel's own six months and the people who recorded the hours, as the
 * design's last two panels on Performance.
 */
export function PerformanceView({
  hotelId,
  hotelName,
  month,
  currency = "USD",
}: {
  hotelId: string;
  hotelName?: string;
  month: string;
  currency?: string;
}) {
  const motion = useChartMotion();

  const { data, error, loading } = useAsync<PerformanceReport | null>(async () => {
    if (!hotelId) return null;
    return await rpc.performanceReport(createClient(), { hotelId, month });
  }, [hotelId, month]);

  const trend = useMemo(
    () =>
      (data?.trend ?? []).map((t) => ({
        month: monthLabel(t.period_month).slice(0, 3),
        full: monthLabel(t.period_month),
        total: Number((t.total_minutes / 60).toFixed(2)),
        approved: Number((t.approved_minutes / 60).toFixed(2)),
        amount: Number(t.amount ?? 0),
      })),
    [data],
  );

  if (!hotelId) return null;
  if (loading) return <LoadingState label="Working out performance" />;
  if (error) return <ErrorState error={error} />;
  if (!data) return null;

  const employees: EmployeeRow[] = data.employees ?? [];
  const rate = approvalRate(data.approved_minutes, data.total_minutes);
  const title = hotelName ? `Employees of ${hotelName}` : "Employees";

  return (
    <div className="grid gap-[22px]">
      <Card className="overflow-hidden pb-0">
        <div className={cn("mb-3 pt-[22px]", PAD)}>
          <CardTitle>{title}</CardTitle>
          <CardDescription className="mt-1">
            {hours(data.total_minutes)} hours recorded, {hours(data.approved_minutes)} approved,{" "}
            {percent(rate)} approved, over {data.days_recorded ?? 0}{" "}
            {data.days_recorded === 1 ? "day" : "days"} in {monthLabel(month)}
          </CardDescription>
        </div>

        <Table>
          <THead className="max-[621px]:sr-only">
            <TR>
              <TH scope="col">Employee</TH>
              <TH scope="col">Total hours</TH>
              <TH scope="col">Approved</TH>
              <TH scope="col">Approval rate</TH>
              <TH scope="col">Days recorded</TH>
            </TR>
          </THead>

          <TBody>
            {employees.length === 0 ? (
              <TR>
                <TD colSpan={5} className="py-10 text-center text-[var(--text-muted)]">
                  No hours recorded by any employee this month.
                </TD>
              </TR>
            ) : (
              employees.map((e) => {
                const own = approvalRate(e.approved_minutes, e.total_minutes);
                return (
                  <TR key={e.employee_id} className={STACK_ROW}>
                    <TH
                      scope="row"
                      className={cn(
                        "border-t border-[var(--line-table)] py-3 text-left text-sm font-normal text-[var(--black)]",
                        STACK_NAME,
                      )}
                    >
                      <NameCell title={e.full_name} below={e.employee_code} />
                    </TH>
                    <TD data-l="Total hours" className={cn("tabular", STACK_CELL)}>
                      {hours(e.total_minutes)}
                    </TD>
                    <TD data-l="Approved" className={cn("tabular", STACK_CELL)}>
                      {hours(e.approved_minutes)}
                    </TD>
                    <TD data-l="Approval rate" className={STACK_CELL}>
                      <RateCell value={own} />
                    </TD>
                    <TD data-l="Days recorded" className={cn("tabular", STACK_CELL)}>
                      {String(e.days_recorded ?? 0)}
                    </TD>
                  </TR>
                );
              })
            )}
          </TBody>

          {employees.length > 0 ? (
            <TFoot>
              <TR className={cn(STACK_ROW, "max-[621px]:bg-[var(--surface-total)]")}>
                <TH
                  scope="row"
                  className={cn(
                    "bg-[var(--surface-total)] py-3 text-left text-sm font-semibold text-[var(--black)]",
                    STACK_NAME,
                  )}
                >
                  All employees
                </TH>
                <TD data-l="Total hours" className={cn("tabular", STACK_CELL)}>
                  {hours(data.total_minutes)}
                </TD>
                <TD data-l="Approved" className={cn("tabular", STACK_CELL)}>
                  {hours(data.approved_minutes)}
                </TD>
                <TD data-l="Approval rate" className={cn("tabular", STACK_CELL)}>
                  {percent(rate)}
                </TD>
                <TD className={STACK_CELL} />
              </TR>
            </TFoot>
          ) : null}
        </Table>
      </Card>

      <div className="grid items-start gap-[22px] min-[1121px]:grid-cols-2">
        {/*
          Recorded against approved, two lines on one scale. The approval rate
          belongs to neither axis here: it is a percentage, so it stays in the
          tables and in its own panel rather than riding a second y axis.
        */}
        <ChartFrame
          title="Hours over the last 6 months"
          description="Recorded against approved. Only approved hours earn an amount."
          columns={["Month", "Total hours", "Approved hours", "Approval rate"]}
          rows={trend.map((t) => [
            t.full,
            t.total.toFixed(2),
            t.approved.toFixed(2),
            percent(approvalRate(t.approved, t.total)),
          ])}
        >
          <div className={cn(CHART_BOX, "flex flex-col")}>
            <div
              role="img"
              aria-label="Hours recorded against hours approved, month by month, for the last six months."
              className="min-h-0 w-full flex-1"
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trend} margin={{ top: 12, right: 16, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke={AXIS.grid} vertical={false} />
                  <XAxis dataKey="month" {...axisProps} minTickGap={22} />
                  <YAxis {...axisProps} width={48} />
                  <Tooltip
                    content={<ChartTooltip format={(v) => `${v.toFixed(2)} h`} />}
                    cursor={{ stroke: AXIS.grid }}
                  />
                  <Line
                    type="monotone"
                    dataKey="total"
                    name="Total hours"
                    stroke={HOURS.notApproved}
                    {...LINE}
                    {...motion}
                  />
                  <Line
                    type="monotone"
                    dataKey="approved"
                    name="Approved hours"
                    stroke={HOURS.approved}
                    {...LINE}
                    {...motion}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <ChartLegend
              items={[
                { id: "total", colour: HOURS.notApproved, label: "Total hours" },
                { id: "approved", colour: HOURS.approved, label: "Approved hours" },
              ]}
            />
          </div>
        </ChartFrame>

        {/* Amount is a different scale from hours, so it gets its own chart.
            Never two y axes on one plot. */}
        <ChartFrame
          title="Amount over the last 6 months"
          description="What the CRM owed for each month."
          columns={["Month", "Amount"]}
          rows={trend.map((t) => [t.full, money(t.amount, currency)])}
        >
          <div
            role="img"
            aria-label="The amount owed for each of the last six months, as bars."
            className={CHART_BOX}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trend} margin={{ top: 12, right: 16, bottom: 0, left: 0 }}>
                <CartesianGrid stroke={AXIS.grid} vertical={false} />
                <XAxis dataKey="month" {...axisProps} minTickGap={22} />
                <YAxis {...axisProps} width={64} />
                <Tooltip
                  content={<ChartTooltip format={(v) => money(v, currency)} />}
                  cursor={{ fill: AXIS.grid }}
                />
                <Bar
                  dataKey="amount"
                  name="Amount"
                  fill={HOURS.approved}
                  radius={[6, 6, 0, 0]}
                  {...motion}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartFrame>
      </div>
    </div>
  );
}
