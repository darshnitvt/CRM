"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useAsync } from "@/hooks/use-async";
import { StatusBadge } from "@/components/status-badge";
import { TicketThread } from "@/components/tickets/ticket-thread";
import { ErrorState, LoadingState } from "@/components/states";
import { Card, CardContent } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { ForwardDialog } from "./forward-dialog";
import { dateTime, titleCase } from "@/lib/format";
import type { Ticket, TicketPriority, TicketStatus } from "@/lib/database.types";

type Row = Ticket & {
  hotels: { hotel_code: string; name: string } | null;
  employees: { employee_code: string } | null;
  devices: { device_code: string } | null;
  ticket_forwards: { id: string; note: string; forwarded_at: string }[];
};

export function TicketsClient() {
  const [status, setStatus] = useState<"" | TicketStatus>("");
  const [selected, setSelected] = useState<string | null>(null);

  const { data, error, loading, reload } = useAsync<Row[]>(async () => {
    const db = createClient();
    let query = db
      .from("tickets")
      .select(
        "*, hotels(hotel_code, name), employees(employee_code), devices(device_code), ticket_forwards(id, note, forwarded_at)",
      )
      .order("created_at", { ascending: false });
    if (status) query = query.eq("status", status);

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as Row[];
  }, [status]);

  async function patch(id: string, changes: Partial<Ticket>) {
    const db = createClient();
    const { error } = await db.from("tickets").update(changes).eq("id", id);
    if (error) alert(error.message);
    reload();
  }

  if (loading) return <LoadingState label="Loading tickets" />;
  if (error) return <ErrorState error={error} />;

  const rows = data ?? [];
  const current = rows.find((t) => t.id === selected) ?? null;

  return (
    <div className="grid gap-5 lg:grid-cols-[22rem_1fr]">
      <div className="space-y-3">
        <Select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => setStatus(e.target.value as TicketStatus | "")}
        >
          <option value="">All tickets</option>
          <option value="open">Open</option>
          <option value="in_progress">In progress</option>
          <option value="waiting">Waiting</option>
          <option value="resolved">Resolved</option>
          <option value="closed">Closed</option>
        </Select>

        <div className="space-y-2">
          {rows.length === 0 ? (
            <Card>
              <CardContent className="p-6 text-center text-sm text-[var(--muted-foreground)]">
                No tickets.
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
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
                  <Badge variant="outline" className="text-[10px]">
                    {titleCase(t.source)}
                  </Badge>
                  {t.hotels ? <span className="tabular font-mono">{t.hotels.hotel_code}</span> : null}
                  {t.ticket_forwards?.length > 0 ? (
                    <Badge variant="secondary" className="text-[10px]">
                      Forwarded
                    </Badge>
                  ) : null}
                </div>
              </button>
            ))
          )}
        </div>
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
                <Badge variant="outline">{titleCase(current.category)}</Badge>
              </div>
              <h2 className="text-lg font-semibold">{current.subject}</h2>
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                Raised by {titleCase(current.source)} on {dateTime(current.created_at)}
                {current.hotels ? ` · ${current.hotels.hotel_code} ${current.hotels.name}` : ""}
                {current.employees ? ` · ${current.employees.employee_code}` : ""}
                {current.devices ? ` · ${current.devices.device_code}` : ""}
              </p>
            </div>

            <div className="rounded-lg border bg-[var(--secondary)] p-3">
              <p className="whitespace-pre-wrap text-sm">{current.description}</p>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="status">Status</Label>
                <Select
                  id="status"
                  className="w-40"
                  value={current.status}
                  onChange={(e) => patch(current.id, { status: e.target.value as TicketStatus })}
                >
                  <option value="open">Open</option>
                  <option value="in_progress">In progress</option>
                  <option value="waiting">Waiting</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="priority">Priority</Label>
                <Select
                  id="priority"
                  className="w-36"
                  value={current.priority}
                  onChange={(e) =>
                    patch(current.id, { priority: e.target.value as TicketPriority })
                  }
                >
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </Select>
              </div>

              {current.ticket_forwards?.length === 0 ? (
                <ForwardDialog ticketId={current.id} onDone={reload} />
              ) : null}
            </div>

            {current.ticket_forwards?.length > 0 ? (
              <div className="rounded-lg border border-dashed p-3">
                <div className="mb-1 text-xs font-medium text-[var(--muted-foreground)]">
                  Forwarded to Niyojan on {dateTime(current.ticket_forwards[0].forwarded_at)} — this
                  is all Niyojan can read:
                </div>
                <p className="whitespace-pre-wrap text-sm">{current.ticket_forwards[0].note}</p>
              </div>
            ) : null}

            <div>
              <h3 className="mb-3 text-sm font-semibold">Conversation</h3>
              <TicketThread
                ticketId={current.id}
                role="super_admin"
                allowedVisibilities={
                  current.ticket_forwards?.length > 0
                    ? ["hotel", "niyojan", "internal"]
                    : current.source === "niyojan"
                      ? ["niyojan", "internal"]
                      : ["hotel", "internal"]
                }
              />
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
  );
}
