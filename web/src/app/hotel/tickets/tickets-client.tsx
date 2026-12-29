"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useAsync } from "@/hooks/use-async";
import { StatusBadge } from "@/components/status-badge";
import { TicketThread } from "@/components/tickets/ticket-thread";
import { RaiseTicketDialog } from "@/components/tickets/raise-ticket-dialog";
import { ErrorState, LoadingState } from "@/components/states";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { dateTime, titleCase } from "@/lib/format";
import type { Ticket } from "@/lib/database.types";

export function HotelTicketsClient({ hotelId }: { hotelId: string }) {
  const [selected, setSelected] = useState<string | null>(null);

  const { data, error, loading, reload } = useAsync<Ticket[]>(async () => {
    const db = createClient();
    const { data, error } = await db
      .from("tickets")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []) as Ticket[];
  }, [hotelId]);

  if (loading) return <LoadingState label="Loading tickets" />;
  if (error) return <ErrorState error={error} />;

  const rows = data ?? [];
  const current = rows.find((t) => t.id === selected) ?? null;

  return (
    <>
      <div className="mb-4 flex justify-end">
        <RaiseTicketDialog mode="hotel" hotelId={hotelId} onDone={reload} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[22rem_1fr]">
        <div className="space-y-2">
          {rows.length === 0 ? (
            <Card>
              <CardContent className="p-6 text-center text-sm text-[var(--muted-foreground)]">
                You have not raised any tickets.
              </CardContent>
            </Card>
          ) : (
            rows.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelected(t.id)}
                className={`w-full rounded-lg border p-3 text-left transition-colors ${
                  selected === t.id
                    ? "border-[var(--primary)] bg-[var(--accent)]"
                    : "bg-[var(--card)] hover:bg-[var(--secondary)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="tabular font-mono text-xs text-[var(--muted-foreground)]">
                    #{t.ticket_no}
                  </span>
                  <StatusBadge value={t.status} />
                </div>
                <div className="mt-1 truncate text-sm font-medium">{t.subject}</div>
                <div className="mt-1 flex items-center gap-1.5">
                  <Badge variant="outline" className="text-[10px]">
                    {titleCase(t.category)}
                  </Badge>
                  <span className="text-xs text-[var(--muted-foreground)]">
                    {dateTime(t.created_at)}
                  </span>
                </div>
              </button>
            ))
          )}
        </div>

        {current ? (
          <Card>
            <CardContent className="space-y-5 p-5">
              <div>
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <span className="tabular font-mono text-sm text-[var(--muted-foreground)]">
                    #{current.ticket_no}
                  </span>
                  <StatusBadge value={current.status} />
                  <StatusBadge value={current.priority} />
                </div>
                <h2 className="text-lg font-semibold">{current.subject}</h2>
                <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                  Raised {dateTime(current.created_at)}
                </p>
              </div>

              <div className="rounded-lg border bg-[var(--secondary)] p-3">
                <p className="whitespace-pre-wrap text-sm">{current.description}</p>
              </div>

              <div>
                <h3 className="mb-3 text-sm font-semibold">Conversation</h3>
                <TicketThread
                  ticketId={current.id}
                  role="hotel_admin"
                  canReply={current.status !== "closed"}
                  allowedVisibilities={["hotel"]}
                />
                {current.status === "closed" ? (
                  <p className="mt-2 text-xs text-[var(--muted-foreground)]">
                    This ticket is closed. Raise a new one if the problem comes back.
                  </p>
                ) : null}
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="p-10 text-center text-sm text-[var(--muted-foreground)]">
              Choose a ticket to read it and reply.
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
