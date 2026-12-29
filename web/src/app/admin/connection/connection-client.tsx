"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2, Mail, RefreshCw, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAsync } from "@/hooks/use-async";
import { StatusBadge } from "@/components/status-badge";
import { ErrorState, LoadingState } from "@/components/states";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { dateTime, titleCase } from "@/lib/format";
import type { ImportBatch } from "@/lib/database.types";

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

  return (
    <div className="space-y-6">
      <Alert variant={apiLive ? "info" : "warning"}>
        <AlertTitle>
          {apiLive ? "Hours are arriving by API" : "Hours arrive by upload or by typing"}
        </AlertTitle>
        <AlertDescription>
          {apiLive
            ? "The scheduled fetch has run at least once. Uploading and typing still work alongside it."
            : "No API fetch has run yet. The Minute app has no public API documentation, so the questions below must be answered before the automatic flow can be built. Everything else in the CRM works the same meanwhile."}
        </AlertDescription>
      </Alert>

      <div className="flex flex-wrap gap-2">
        <Button onClick={fetchNow} disabled={syncing}>
          {syncing ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          Fetch now
        </Button>
        <Button variant="outline" asChild>
          <Link href="/admin/hours/upload">
            <Upload />
            Upload hours instead
          </Link>
        </Button>
        <Button variant="ghost" asChild>
          <a href="mailto:it@useminute.app?subject=API%20access%20for%20an%20organization%20account">
            <Mail />
            Email it@useminute.app
          </a>
        </Button>
      </div>

      {syncMessage ? (
        <Alert variant="info">
          <AlertDescription className="flex items-center gap-2">
            <CheckCircle2 className="size-4" aria-hidden />
            {syncMessage}
          </AlertDescription>
        </Alert>
      ) : null}
      {syncError ? (
        <Alert variant="destructive">
          <AlertDescription>{syncError}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Still to confirm with Minute</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <THead>
              <TR>
                <TH>Question</TH>
                <TH>Why it matters</TH>
              </TR>
            </THead>
            <TBody>
              {QUESTIONS.map((row) => (
                <TR key={row.q}>
                  <TD className="font-medium">{row.q}</TD>
                  <TD className="text-[var(--muted-foreground)]">{row.why}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">What happens in each case</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <THead>
              <TR>
                <TH>If</TH>
                <TH>Then</TH>
              </TR>
            </THead>
            <TBody>
              {OUTCOMES.map((row) => (
                <TR key={row.when}>
                  <TD className="whitespace-nowrap font-medium">{row.when}</TD>
                  <TD className="text-[var(--muted-foreground)]">{row.then}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent imports</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <LoadingState label="Loading imports" />
          ) : error ? (
            <ErrorState error={error} />
          ) : batches.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--muted-foreground)]">
              No hours have been brought in yet.
            </p>
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Started</TH>
                  <TH>Came from</TH>
                  <TH>Name</TH>
                  <TH>Found</TH>
                  <TH>Saved</TH>
                  <TH>Not saved</TH>
                  <TH>Result</TH>
                </TR>
              </THead>
              <TBody>
                {batches.map((b) => (
                  <TR key={b.id}>
                    <TD className="whitespace-nowrap text-xs">{dateTime(b.started_at)}</TD>
                    <TD>
                      <Badge variant="outline" className="text-[10px]">
                        {titleCase(b.source)}
                      </Badge>
                    </TD>
                    <TD className="max-w-xs break-all text-xs">{b.name ?? "—"}</TD>
                    <TD className="tabular">{b.rows_received}</TD>
                    <TD className="tabular">{b.rows_saved}</TD>
                    <TD className="tabular">
                      {b.rows_failed > 0 ? (
                        <span className="text-[var(--destructive)]">{b.rows_failed}</span>
                      ) : (
                        0
                      )}
                    </TD>
                    <TD>
                      <StatusBadge value={b.status} />
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
