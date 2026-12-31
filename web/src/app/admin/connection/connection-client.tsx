"use client";

import { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  PencilLine,
  RefreshCw,
  Smartphone,
  Upload,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAsync } from "@/hooks/use-async";
import { StatusBadge } from "@/components/status-badge";
import { ErrorState, LoadingState } from "@/components/states";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { dateTime, titleCase } from "@/lib/format";
import type { ImportBatch } from "@/lib/database.types";

/*
  The design's Minute app screen: the connection state across the top in red,
  then the three ways hours arrive joining into one Recordings block, then the
  open questions beside the note about failed rows.

  Below 620px the import table turns each row into a block, the way the
  design's `.stack-on-phone` does.
*/
const STACK_ROW =
  "max-[621px]:grid max-[621px]:grid-cols-3 max-[621px]:gap-2.5 " +
  "max-[621px]:border-t max-[621px]:border-[var(--line-table)] max-[621px]:px-4 max-[621px]:py-3.5";

const STACK_TH =
  "max-[621px]:col-span-3 max-[621px]:border-0 max-[621px]:p-0! max-[621px]:text-left";

const STACK_TD =
  "max-[621px]:border-0 max-[621px]:p-0! max-[621px]:text-left " +
  "max-[621px]:before:block max-[621px]:before:text-[13px] max-[621px]:before:font-normal " +
  "max-[621px]:before:text-[var(--text-muted)] max-[621px]:before:content-[attr(data-l)]";

/** The four questions from section 9, still to be asked of the Minute app's owner. */
const QUESTIONS = [
  {
    q: "Is there an API, webhook or export for an organization account?",
    why: "Without one, hours must be uploaded.",
  },
  {
    q: "Can we store our Employee ID for a user, or read the user's email?",
    why: "Needed to match hours to the right employee.",
  },
  {
    q: "Does it give total and approved minutes for each recording?",
    why: "The amount is based on approved minutes.",
  },
  {
    q: "When is a recording approved, and can it change later?",
    why: "Decides when a month can be locked.",
  },
];

const OUTCOMES = [
  {
    when: "There is an API",
    then: "A Supabase Edge Function runs on a schedule, reads new recordings and passes them to ingest_recordings.",
  },
  {
    when: "The app cannot store our Employee ID",
    then: "The employee's Minute account uses the CRM login email (emp-0001-001@ your domain) and hours are matched by that email. Minute may send a code to it, so the domain then needs a shared mailbox.",
  },
  {
    when: "There is no API",
    then: "You upload files or a folder, or type the hours. The rest of the system works exactly the same.",
  },
];

export function ConnectionClient() {
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const { data, error, loading, reload } = useAsync<ImportBatch[]>(async () => {
    const db = createClient();
    const { data, error } = await db
      .from("import_batches")
      .select("*")
      .order("started_at", { ascending: false })
      .limit(25);
    if (error) throw new Error(error.message);
    return (data ?? []) as ImportBatch[];
  }, []);

  /**
   * Asks the Edge Function to fetch now. It only exists once the Minute API is
   * confirmed, so a missing function is reported plainly rather than as a crash.
   */
  async function fetchNow() {
    setSyncing(true);
    setSyncError(null);
    setSyncMessage(null);

    try {
      const db = createClient();
      const { data, error } = await db.functions.invoke("minute-sync", { body: {} });
      if (error) throw new Error(error.message);
      const result = data as { rows_saved?: number; rows_failed?: number } | null;
      setSyncMessage(
        `Fetch finished. ${result?.rows_saved ?? 0} row(s) saved, ${result?.rows_failed ?? 0} not saved.`,
      );
      reload();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setSyncError(
        /not found|404|non-2xx|failed to send/i.test(message)
          ? "The minute-sync Edge Function is not deployed yet. It can only be built once the Minute app's API is confirmed. Until then, use Upload hours."
          : message,
      );
    } finally {
      setSyncing(false);
    }
  }

  const batches = data ?? [];
  const apiBatches = batches.filter((b) => b.source === "api");
  const apiLive = apiBatches.length > 0;

  const ways = [
    {
      icon: Smartphone,
      dark: false,
      title: "Minute app",
      text: "The normal way. Employees record on their phones and the API brings the hours in.",
      chip: apiLive
        ? { label: "Working", variant: "normal" as const }
        : { label: "To connect", variant: "attention" as const },
    },
    {
      icon: Upload,
      dark: true,
      title: "CSV or Excel",
      text: "For a day the API has not delivered. One file or a whole folder.",
      chip: { label: "Working", variant: "normal" as const },
    },
    {
      icon: PencilLine,
      dark: true,
      title: "Typed by hand",
      text: "One recording at a time, on the Hours screen.",
      chip: { label: "Working", variant: "normal" as const },
    },
  ];

  return (
    <div className="space-y-5">
      {/* The design's .upload-panel: the connection state, said once, in full red. */}
      <Card
        className={cn(
          "on-dark flex flex-wrap items-center gap-4 p-[22px] text-[var(--surface)]",
          apiLive
            ? "border-[var(--black)] bg-[var(--black)]"
            : "border-[var(--red)] bg-[var(--red)]",
        )}
      >
        <span className="grid size-[58px] flex-none place-items-center rounded-[18px] bg-[var(--surface)] text-[var(--red)]">
          <Smartphone className="size-7" aria-hidden />
        </span>
        <div className="min-w-0 flex-[1_1_260px]">
          <h2 className="font-display text-[22px] font-semibold leading-tight tracking-[-0.01em]">
            {apiLive ? "Hours are arriving by API" : "API not connected yet"}
          </h2>
          <p className="mt-1">
            {apiLive
              ? "The scheduled fetch has run at least once. Uploading and typing still work alongside it."
              : "Until it is, bring hours in by upload or type them. Nothing else in the system changes."}
          </p>
        </div>
        <div className="flex w-full flex-wrap gap-2.5 min-[621px]:w-auto">
          <Button
            asChild
            className="flex-1 border-[var(--black)] bg-[var(--black)] text-[var(--surface)] hover:border-[var(--sidebar)] hover:bg-[var(--sidebar)] min-[621px]:flex-none"
          >
            <Link href="/admin/hours">
              <Clock aria-hidden />
              Open Hours
            </Link>
          </Button>
          <Button
            onClick={fetchNow}
            disabled={syncing}
            className="flex-1 border-[var(--surface)] bg-[var(--surface)] text-[var(--black)] hover:border-[var(--sidebar)] hover:bg-[var(--sidebar)] hover:text-[var(--surface)] min-[621px]:flex-none"
          >
            {syncing ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <RefreshCw aria-hidden />
            )}
            Fetch now
          </Button>
        </div>
      </Card>

      {syncMessage ? (
        <Alert variant="info">
          <AlertDescription className="flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0" aria-hidden />
            {syncMessage}
          </AlertDescription>
        </Alert>
      ) : null}
      {syncError ? (
        <Alert variant="destructive">
          <AlertDescription>{syncError}</AlertDescription>
        </Alert>
      ) : null}

      {/* Three ways in, one record. */}
      <Card>
        <CardHeader className="pb-0">
          <CardTitle>Three ways in, one record</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <ol className="m-0 mt-4 grid list-none grid-cols-1 gap-4 p-0 text-center min-[621px]:grid-cols-3 min-[621px]:gap-0">
            {ways.map((way) => {
              const Icon = way.icon;
              return (
                <li
                  key={way.title}
                  className="grid content-start justify-items-center gap-2 px-[18px] pb-3.5"
                >
                  <span
                    className={cn(
                      "grid size-12 place-items-center rounded-xl text-[var(--surface)]",
                      way.dark ? "bg-[var(--black)]" : "bg-[var(--red)]",
                    )}
                  >
                    <Icon className="size-6" aria-hidden />
                  </span>
                  <h3 className="mt-1 font-display text-[19px] font-semibold leading-tight tracking-[-0.01em]">
                    {way.title}
                  </h3>
                  <p className="m-0 max-w-[22em] text-[var(--text-soft)]">{way.text}</p>
                  <Badge variant={way.chip.variant}>{way.chip.label}</Badge>
                </li>
              );
            })}
          </ol>

          {/* The three lines joining into one record. */}
          <div aria-hidden className="h-10 min-[621px]:h-[90px]">
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="block h-full w-full overflow-visible"
            >
              <path
                d="M16.67 -1C16.67 60 50 40 50 101"
                className="hidden min-[621px]:block"
                fill="none"
                stroke="var(--red)"
                strokeWidth={4}
                vectorEffect="non-scaling-stroke"
              />
              <path
                d="M50 -1C50 60 50 40 50 101"
                fill="none"
                stroke="var(--red)"
                strokeWidth={4}
                vectorEffect="non-scaling-stroke"
              />
              <path
                d="M83.33 -1C83.33 60 50 40 50 101"
                className="hidden min-[621px]:block"
                fill="none"
                stroke="var(--red)"
                strokeWidth={4}
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          </div>

          <div className="mx-auto grid w-fit max-w-full rounded-[20px] bg-[var(--black)] px-6 py-[18px] text-center text-[var(--surface)]">
            <span className="display text-[24px]">Recordings</span>
            <span className="text-[var(--on-black-muted)]">
              One row per employee, device and day
            </span>
          </div>
        </CardContent>
      </Card>

      <div className="grid items-start gap-5 min-[1121px]:grid-cols-[minmax(0,2.1fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 pb-3">
            <CardTitle>To confirm with the Minute app team</CardTitle>
            <Badge variant="attention">{QUESTIONS.length} open</Badge>
          </CardHeader>
          <CardContent className="pt-0">
            {QUESTIONS.map((row) => (
              <div
                key={row.q}
                className="flex items-start gap-3 border-t border-[var(--line-table)] py-[11px]"
              >
                <span
                  aria-hidden
                  className="mt-0.5 size-[22px] flex-none rounded-[7px] border-2 border-[var(--red)]"
                />
                <span className="min-w-0">
                  <span className="font-semibold">{row.q}</span>
                  <span className="block text-[13px] text-[var(--text-muted)]">{row.why}</span>
                </span>
              </div>
            ))}
            <div className="pt-4">
              <Button variant="outline" asChild>
                <a href="mailto:it@useminute.app?subject=API%20access%20for%20an%20organization%20account">
                  <Mail aria-hidden />
                  Email it@useminute.app
                </a>
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card tone="grey">
          <CardHeader className="pb-3">
            <CardTitle>A bad row never stops a good one</CardTitle>
          </CardHeader>
          <CardContent className="pt-0 text-[var(--text-soft)]">
            Good rows are saved. A row with a mistake goes to the failed rows on the Hours
            screen, with its reason.
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle>What happens in each case</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {OUTCOMES.map((row) => (
            <div
              key={row.when}
              className="grid gap-1 border-t border-[var(--line-table)] py-3 min-[901px]:grid-cols-[minmax(0,1fr)_minmax(0,2.2fr)] min-[901px]:gap-5"
            >
              <span className="font-semibold">{row.when}</span>
              <span className="text-[var(--text-soft)]">{row.then}</span>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader className="pb-3">
          <CardTitle>Recent imports</CardTitle>
        </CardHeader>
        {loading ? (
          <div className="px-[22px] pb-[22px]">
            <LoadingState label="Loading imports" />
          </div>
        ) : error ? (
          <div className="px-[22px] pb-[22px]">
            <ErrorState error={error} />
          </div>
        ) : batches.length === 0 ? (
          <p className="px-[22px] pb-[22px] text-[var(--text-muted)]">
            No hours have been brought in yet.
          </p>
        ) : (
          <Table>
            <THead className="max-[621px]:sr-only">
              <TR className="hover:[&>*]:bg-transparent">
                <TH scope="col">Started</TH>
                <TH scope="col" className="text-left">
                  Came from
                </TH>
                <TH scope="col" className="text-left">
                  Name
                </TH>
                <TH scope="col">Found</TH>
                <TH scope="col">Saved</TH>
                <TH scope="col">Not saved</TH>
                <TH scope="col" className="text-left">
                  Result
                </TH>
              </TR>
            </THead>
            <TBody>
              {batches.map((b) => (
                <TR key={b.id} className={STACK_ROW}>
                  <TH scope="row" className={cn("font-semibold", STACK_TH)}>
                    {dateTime(b.started_at)}
                  </TH>
                  <TD data-l="Came from" className={cn("text-left", STACK_TD)}>
                    <Badge variant="quiet">{titleCase(b.source)}</Badge>
                  </TD>
                  <TD
                    data-l="Name"
                    className={cn(
                      "max-w-[22ch] truncate text-left max-[621px]:col-span-3 max-[621px]:max-w-none max-[621px]:whitespace-normal max-[621px]:[overflow-wrap:anywhere]",
                      STACK_TD,
                    )}
                    title={b.name ?? undefined}
                  >
                    {b.name ?? "\u2014"}
                  </TD>
                  <TD data-l="Found" className={cn("tabular", STACK_TD)}>
                    {b.rows_received}
                  </TD>
                  <TD data-l="Saved" className={cn("tabular", STACK_TD)}>
                    {b.rows_saved}
                  </TD>
                  <TD data-l="Not saved" className={cn("tabular", STACK_TD)}>
                    {b.rows_failed > 0 ? (
                      <span className="font-semibold text-[var(--red-dark)]">
                        {b.rows_failed}
                      </span>
                    ) : (
                      0
                    )}
                  </TD>
                  <TD data-l="Result" className={cn("text-left", STACK_TD)}>
                    <StatusBadge value={b.status} />
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
