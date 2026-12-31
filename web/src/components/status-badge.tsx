import { Badge } from "@/components/ui/badge";
import { titleCase } from "@/lib/format";

type Variant = "normal" | "attention" | "quiet";

/*
  The design has three chip looks and sorts every state into one of them:
  settled, needs attention, or neither. There is no green and no amber, so the
  word in the chip is what carries the meaning - which is why titleCase(value)
  is always shown and never replaced by a colour.
*/
const MAP: Record<string, Variant> = {
  // hotels / employees / devices
  active: "normal",
  pending: "attention",
  inactive: "quiet",
  suspended: "attention",
  closed: "attention",
  available: "quiet",
  assigned: "normal",
  faulty: "attention",
  retired: "quiet",
  // recordings
  approved: "normal",
  partial: "quiet",
  rejected: "attention",
  // months
  open: "attention",
  locked: "normal",
  // imports
  running: "quiet",
  done: "normal",
  failed: "attention",
  skipped: "quiet",
};

export function StatusBadge({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-[var(--text-muted)]">&mdash;</span>;
  return <Badge variant={MAP[value] ?? "quiet"}>{titleCase(value)}</Badge>;
}
