"use client";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";
import { RANGE_LABEL, type RangeKind } from "@/lib/report-range";

/**
 * One period control, shared by Amounts and Financial analysis so the two
 * screens can never disagree about what "this month" means.
 *
 * Day / Week / Month / Year, plus custom dates, as the design's `.segmented`
 * pill group: one row of buttons on a grey track, the chosen one a black pill.
 * They are real buttons with aria-pressed, not a listbox, because the choice
 * takes effect at once rather than on a submit.
 *
 * The anchor is any day inside the period you want, which is less fiddly than
 * asking for a first and last day every time. It stays visible beside the pills
 * so you can always see which period is actually on screen.
 */
export function PeriodPicker({
  kind,
  anchor,
  customFrom,
  customTo,
  onKind,
  onAnchor,
  onCustomFrom,
  onCustomTo,
  idPrefix = "period",
}: {
  kind: RangeKind;
  anchor: string;
  customFrom: string;
  customTo: string;
  onKind: (k: RangeKind) => void;
  onAnchor: (v: string) => void;
  onCustomFrom: (v: string) => void;
  onCustomTo: (v: string) => void;
  idPrefix?: string;
}) {
  const kinds = Object.keys(RANGE_LABEL) as RangeKind[];

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div
        role="group"
        aria-label="Period"
        className="flex w-full flex-wrap gap-1 rounded-[22px] bg-[var(--ground-grey)] p-1 min-[621px]:w-fit min-[621px]:rounded-[24px]"
      >
        {kinds.map((k) => {
          const on = kind === k;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              onClick={() => onKind(k)}
              className={cn(
                "min-h-11 flex-1 rounded-[20px] px-3 text-sm font-semibold transition-colors",
                "min-[621px]:flex-none min-[621px]:px-4 min-[621px]:text-[15px]",
                on
                  ? "bg-[var(--black)] text-[var(--surface)]"
                  : "text-[var(--text-soft)] hover:bg-[var(--hour-lines-ground)]",
              )}
            >
              {RANGE_LABEL[k]}
            </button>
          );
        })}
      </div>

      {kind === "custom" ? (
        <>
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-from`}>From</Label>
            <Input
              id={`${idPrefix}-from`}
              type="date"
              value={customFrom}
              onChange={(e) => onCustomFrom(e.target.value)}
              className="w-44"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-to`}>To</Label>
            <Input
              id={`${idPrefix}-to`}
              type="date"
              value={customTo}
              onChange={(e) => onCustomTo(e.target.value)}
              className="w-44"
            />
          </div>
        </>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-anchor`}>
            {kind === "day" ? "Which day" : `Any day in that ${kind}`}
          </Label>
          <Input
            id={`${idPrefix}-anchor`}
            type="date"
            value={anchor}
            onChange={(e) => onAnchor(e.target.value)}
            className="w-44"
          />
        </div>
      )}
    </div>
  );
}
