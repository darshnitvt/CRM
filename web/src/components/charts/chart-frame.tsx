"use client";

import { useState } from "react";
import { BarChart3, Table2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";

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
  children,
}: {
  title: string;
  description?: string;
  /** Table column headings, matching the order of each row's cells. */
  columns: string[];
  rows: Array<Array<string | number>>;
  children: React.ReactNode;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");

  return (
    <Card>
      <CardContent className="p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-semibold">{title}</h3>
            {description ? (
              <p className="mt-0.5 text-sm text-[var(--muted-foreground)]">{description}</p>
            ) : null}
          </div>
          <div className="flex gap-1">
            <Button
              size="sm"
              variant={view === "chart" ? "secondary" : "ghost"}
              onClick={() => setView("chart")}
              aria-pressed={view === "chart"}
            >
              <BarChart3 /> Chart
            </Button>
            <Button
              size="sm"
              variant={view === "table" ? "secondary" : "ghost"}
              onClick={() => setView("table")}
              aria-pressed={view === "table"}
            >
              <Table2 /> Table
            </Button>
          </div>
        </div>

        {view === "chart" ? (
          rows.length === 0 ? (
            <p className="py-10 text-center text-sm text-[var(--muted-foreground)]">
              Nothing to show for this month yet.
            </p>
          ) : (
            <div className="h-72 w-full">{children}</div>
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
