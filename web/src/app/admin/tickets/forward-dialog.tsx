"use client";

import { useState } from "react";
import { Forward, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { rpc } from "@/lib/api/rpc";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";

/**
 * Niyojan reads this note instead of the hotel's own words, which may contain
 * names (section 3.5). The note is written by the Super Admin, never copied.
 */
export function ForwardDialog({
  ticketId,
  onDone,
}: {
  ticketId: string;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await rpc.forwardTicket(createClient(), { ticketId, note: note.trim() });
      setNote("");
      setOpen(false);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Forward />
        Forward to Niyojan
      </Button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Forward to Niyojan"
        description="Write what Niyojan should read. The hotel's own words are not sent."
      >
        <div className="space-y-4">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <Alert variant="warning">
            <AlertDescription>
              Niyojan must never see a hotel name, an employee name or any contact detail. Write
              the note using CRM IDs only.
            </AlertDescription>
          </Alert>

          <div className="space-y-1.5">
            <Label htmlFor="note">Note for Niyojan</Label>
            <Textarea
              id="note"
              rows={4}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Hours for EMP-0001-003 on 15 December look wrong. Please check."
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={send} disabled={busy || !note.trim()}>
              {busy ? <Loader2 className="animate-spin" /> : null}
              Forward
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
