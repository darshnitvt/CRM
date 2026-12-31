"use client";

import { useState } from "react";
import { BarChart3, Table2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/utils";

/**
 * Wraps a chart with a table view of the same numbers.
 * Every chart here offers one: it is the relief the palette's contrast warning
 * requires, and it is also how the figures stay readable without colour.
 */
export function ChartFrame({
  title,
  description,
  columns,
  rows,
  fluid = false,
  children,
}: {
  title: string;
  description?: string;
  /** Table column headings, matching the order of each row's cells. */
  columns: string[];
  rows: Array<Array<string | number>>;
  /** For a panel drawn by hand, which sets its own height. Never for Recharts. */
  fluid?: boolean;
  children: React.ReactNode;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");

  return (
    <Card>
      <CardContent className="p-[22px]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h2 className="font-display text-[18px] font-semibold tracking-[-0.01em]">{title}</h2>
            {description ? (
              <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">{description}</p>
            ) : null}
          </div>

          {/* The design's segmented control: one pill, the chosen half filled. */}
          <div
            role="group"
            aria-label="View"
            className="flex w-fit flex-wrap gap-1 rounded-[24px] bg-[var(--ground-grey)] p-[3px] max-[621px]:w-full"
          >
            {(["chart", "table"] as const).map((which) => (
              <button
                key={which}
                type="button"
                onClick={() => setView(which)}
                aria-pressed={view === which}
                className={cn(
                  "inline-flex min-h-10 flex-auto items-center justify-center gap-2 rounded-[20px] px-3.5",
                  "text-sm font-semibold text-[var(--text-soft)] max-[901px]:min-h-11",
                  view === which && "bg-[var(--black)] text-[var(--surface)]",
                )}
              >
                {which === "chart" ? (
                  <BarChart3 className="size-4" aria-hidden />
                ) : (
                  <Table2 className="size-4" aria-hidden />
                )}
                {which === "chart" ? "Chart" : "Table"}
              </button>
            ))}
          </div>
        </div>

        {view === "chart" ? (
          rows.length === 0 ? (
            <p className="py-10 text-center text-sm text-[var(--text-muted)]">
              Nothing to show for this period yet.
            </p>
          ) : (
            /*
              Recharts needs a parent of DEFINITE height: its ResponsiveContainer
              asks the box how tall it is, and inside an auto-height parent the
              answer is zero and the chart never appears. So the default here is
              a fixed 288px box.

              `fluid` is for the panels drawn by hand - the split pie, amount by
              hotel, amount by month. They size themselves from their own content
              and were being clipped by that fixed box, so they get a minimum
              instead and grow past it.
            */
            <div className={fluid ? "min-h-72 w-full" : "h-72 w-full"}>{children}</div>
          )
        ) : (
          <Table>
            <THead>
              <TR>
                {columns.map((c) => (
                  <TH key={c}>{c}</TH>
                ))}
              </TR>
            </THead>
            <TBody>
              {rows.map((r, i) => (
                <TR key={i}>
                  {r.map((cell, j) => (
                    <TD key={j} className={j === 0 ? "" : "tabular"}>
                      {cell}
                    </TD>
                  ))}
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
