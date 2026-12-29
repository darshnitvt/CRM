"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { addMonths, monthLabel, monthStart } from "@/lib/format";

/** Moves a screen between months. period_month is always the first of the month. */
export function MonthNav({
  month,
  onChange,
}: {
  month: string;
  onChange: (month: string) => void;
}) {
  const thisMonth = monthStart();
  return (
    <div className="flex items-center gap-1">
      <Button
        variant="outline"
        size="icon"
        aria-label="Previous month"
        onClick={() => onChange(addMonths(month, -1))}
      >
        <ChevronLeft />
      </Button>
      <div className="min-w-40 text-center text-sm font-medium">{monthLabel(month)}</div>
      <Button
        variant="outline"
        size="icon"
        aria-label="Next month"
        disabled={month >= thisMonth}
        onClick={() => onChange(addMonths(month, 1))}
      >
        <ChevronRight />
      </Button>
    </div>
  );
}
