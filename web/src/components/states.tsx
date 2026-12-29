import { AlertCircle, Inbox, Loader2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export function LoadingState({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-10 text-sm text-[var(--muted-foreground)]">
      <Loader2 className="size-4 animate-spin" aria-hidden />
      {label}
    </div>
  );
}

export function EmptyState({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border bg-[var(--card)] py-12 text-center">
      <Inbox className="size-6 text-[var(--muted-foreground)]" aria-hidden />
      <p className="font-medium">{title}</p>
      {detail ? (
        <p className="max-w-sm text-sm text-[var(--muted-foreground)]">{detail}</p>
      ) : null}
    </div>
  );
}

/**
 * Database errors are shown as they come back. A failed role check from a
 * function reads as "Not allowed", which is the honest message to show.
 */
export function ErrorState({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : String(error);
  return (
    <Alert variant="destructive">
      <AlertTitle className="flex items-center gap-2">
        <AlertCircle className="size-4" aria-hidden />
        Could not load this
      </AlertTitle>
      <AlertDescription className="mt-1">{message}</AlertDescription>
    </Alert>
  );
}
