"use client";

import { useState } from "react";
import { Check, Copy, Loader2, Pencil } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { rpc } from "@/lib/api/rpc";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";

/*
  The same shape the database enforces (hotels_hotel_code_shape): 3 to 20
  characters, capitals, digits and hyphens, starting and ending on a letter or
  digit. Checking it here only saves a round trip - set_hotel_code checks it
  again, and it is the check that counts.
*/
const SHAPE = /^[A-Z0-9][A-Z0-9-]{1,18}[A-Z0-9]$/;

/**
 * Change a hotel's ID. The database fills in TVT-SERY-2501 when the hotel is
 * created - four letters from the name, the year it registered, and its
 * sequence in that year. This replaces it.
 *
 * Keeping the TVT-ABCD- shape matters: set_hotel_code moves the hotel's four
 * letters with the code, so employees added afterwards get TVT-ABCD-EMP##. A
 * free-form code leaves the existing letters alone, and the two then disagree.
 */
export function HotelCodeDialog({
  hotelId,
  code,
  onDone,
}: {
  hotelId: string;
  code: string;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(code);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function start() {
    setValue(code);
    setError(null);
    setOpen(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const next = value.trim().toUpperCase();

    if (next === code) {
      setOpen(false);
      return;
    }
    if (!SHAPE.test(next)) {
      setError(
        "Use 3 to 20 characters: capital letters, digits and hyphens, starting and ending on a letter or digit.",
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await rpc.setHotelCode(createClient(), { hotelId, code: next });
      setOpen(false);
      onDone();
    } catch (err) {
      // A clash with another hotel's ID arrives here, as its own message.
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={start}>
        <Pencil aria-hidden />
        Edit ID
      </Button>

      <Dialog open={open} onClose={() => setOpen(false)} title="Edit the hotel ID">
        <form onSubmit={save} className="space-y-3.5" noValidate>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div>
            <Label htmlFor="hotel-code" className="mb-1">
              Hotel ID
            </Label>
            <Input
              id="hotel-code"
              value={value}
              autoComplete="off"
              spellCheck={false}
              maxLength={20}
              aria-invalid={!!error}
              className="font-mono tracking-[0.04em] uppercase"
              onChange={(e) => setValue(e.target.value.toUpperCase())}
            />
            <p className="mt-1 text-[14px] text-[var(--text-muted)]">
              Was {code}. Employee and device IDs already issued keep the old
              letters — an ID that has gone out on a report has to keep meaning
              what it meant.
            </p>
            <p className="mt-1 text-[14px] text-[var(--text-muted)]">
              This ID appears on every report Niyojan receives, so keep names and
              phone numbers out of it.
            </p>
          </div>

          <div className="flex flex-wrap justify-end gap-2.5">
            <Button
              type="button"
              variant="outline"
              className="max-[621px]:w-full"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving} className="max-[621px]:w-full">
              {saving ? <Loader2 className="animate-spin" /> : <Check aria-hidden />}
              Save ID
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

/** Copies a hotel ID, for the screens that show one beside the edit button. */
export function CopyCodeButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
      >
        <Copy aria-hidden />
        Copy
      </Button>
      <span aria-live="polite" className="text-[13px] text-[var(--text-muted)]">
        {copied ? "Copied to the clipboard." : ""}
      </span>
    </>
  );
}
