import { Badge } from "@/components/ui/badge";
import { titleCase } from "@/lib/format";

type Variant = "default" | "secondary" | "outline" | "success" | "warning" | "destructive";

const MAP: Record<string, Variant> = {
  // hotels / employees / devices
  active: "success",
  pending: "warning",
  inactive: "secondary",
  suspended: "destructive",
  closed: "destructive",
  available: "secondary",
  assigned: "success",
  faulty: "destructive",
  retired: "outline",
  // recordings
  approved: "success",
  partial: "warning",
  rejected: "destructive",
  // months
  open: "warning",
  locked: "success",
  // imports
  running: "secondary",
  done: "success",
  failed: "destructive",
  skipped: "outline",
  // tickets
  in_progress: "default",
  waiting: "warning",
  resolved: "success",
  // tickets priority
  low: "outline",
  normal: "secondary",
  high: "warning",
  urgent: "destructive",
};

export function StatusBadge({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-[var(--muted-foreground)]">&mdash;</span>;
  return <Badge variant={MAP[value] ?? "secondary"}>{titleCase(value)}</Badge>;
}
