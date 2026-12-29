"use client";

import { useState } from "react";
import { Loader2, Send } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAsync } from "@/hooks/use-async";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { dateTime } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/roles";
import type { MessageVisibility, TicketMessage, UserRoleEnum } from "@/lib/database.types";

const VISIBILITY_LABEL: Record<MessageVisibility, string> = {
  internal: "Internal note (only the Super Admin)",
  hotel: "Reply to the hotel",
  niyojan: "Reply to Niyojan",
};

/**
 * The conversation on a ticket. Row Level Security already limits which
 * messages each side can read; the Super Admin additionally chooses who a new
 * message is for, because an internal note must never reach a hotel or Niyojan.
 */
export function TicketThread({
  ticketId,
  role,
  canReply = true,
  allowedVisibilities,
}: {
  ticketId: string;
  role: UserRoleEnum;
  canReply?: boolean;
  /** Super Admin picks; the other roles always write as their own side. */
  allowedVisibilities: MessageVisibility[];
}) {
  const [body, setBody] = useState("");
  const [visibility, setVisibility] = useState<MessageVisibility>(allowedVisibilities[0]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data, loading, reload } = useAsync<TicketMessage[]>(async () => {
    const db = createClient();
    const { data, error } = await db
      .from("ticket_messages")
      .select("*")
      .eq("ticket_id", ticketId)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as TicketMessage[];
  }, [ticketId]);

  async function send() {
    if (!body.trim()) return;
    setSending(true);
    setError(null);

    const db = createClient();
    const { error } = await db.from("ticket_messages").insert({
      ticket_id: ticketId,
      body: body.trim(),
      visibility,
    });

    if (error) setError(error.message);
    else {
      setBody("");
      reload();
    }
    setSending(false);
  }

  const messages = data ?? [];

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        {loading ? (
          <p className="text-sm text-[var(--muted-foreground)]">Loading replies…</p>
        ) : messages.length === 0 ? (
          <p className="text-sm text-[var(--muted-foreground)]">No replies yet.</p>
        ) : (
          messages.map((m) => {
            const mine = m.author_role === role;
            return (
              <div
                key={m.id}
                className={`rounded-lg border p-3 ${
                  m.visibility === "internal"
                    ? "border-dashed bg-[var(--secondary)]"
                    : mine
                      ? "bg-[var(--accent)]"
                      : "bg-[var(--card)]"
                }`}
              >
                <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
                  <span className="font-medium text-[var(--foreground)]">
                    {ROLE_LABEL[m.author_role]}
                  </span>
                  <span>{dateTime(m.created_at)}</span>
                  {m.visibility === "internal" ? (
                    <Badge variant="outline" className="text-[10px]">
                      Internal
                    </Badge>
                  ) : null}
                </div>
                <p className="whitespace-pre-wrap text-sm">{m.body}</p>
              </div>
            );
          })
        )}
      </div>

      {canReply ? (
        <div className="space-y-2 rounded-lg border bg-[var(--card)] p-3">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          {allowedVisibilities.length > 1 ? (
            <div className="space-y-1.5">
              <Label htmlFor="visibility">Who can read this</Label>
              <Select
                id="visibility"
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as MessageVisibility)}
              >
                {allowedVisibilities.map((v) => (
                  <option key={v} value={v}>
                    {VISIBILITY_LABEL[v]}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}

          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write a reply"
            aria-label="Reply"
            rows={3}
          />
          <div className="flex justify-end">
            <Button onClick={send} disabled={sending || !body.trim()}>
              {sending ? <Loader2 className="animate-spin" /> : <Send />}
              Send reply
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
