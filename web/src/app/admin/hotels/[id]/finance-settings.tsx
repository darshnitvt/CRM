"use client";

import * as React from "react";
import { Check, Loader2, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { rpc, type ReferralPartnerRow } from "@/lib/api/rpc";
import { useAsync } from "@/hooks/use-async";
import { Card, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { percent } from "@/lib/format";

/**
 * The two percentages Financial Analysis is built from, for one hotel:
 *
 *   TVT's fee, as a percentage of what this hotel earns, and
 *   the referral partner's commission, taken out of that fee.
 *
 * Both are read live rather than stored against a period, so changing one
 * changes what every report says, including a past month. That is deliberate
 * while the split model is still being settled; once it is fixed, these become
 * dated the way hourly_rates already are.
 */
export function FinanceSettings({
  hotelId,
  feePct,
  onDone,
}: {
  hotelId: string;
  feePct: number;
  onDone: () => void;
}) {
  const partners = useAsync<ReferralPartnerRow[]>(() => rpc.referralPartners(createClient()), []);

  const link = useAsync<{ partner_id: string; commission_pct: number } | null>(async () => {
    const { data, error } = await createClient()
      .from("hotel_partners")
      .select("partner_id, commission_pct")
      .eq("hotel_id", hotelId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  }, [hotelId]);

  const current = (partners.data ?? []).find((p) => p.partner_id === link.data?.partner_id);

  function reload() {
    partners.reload();
    link.reload();
    onDone();
  }

  return (
    <Card tone="attention" className="p-[22px]">
      <CardTitle className="mb-3">Fee and referral partner</CardTitle>

      <dl className="m-0 grid gap-4">
        <div className="border-t border-[var(--red-soft-line)] pt-3">
          <dt className="text-[13px] text-[var(--text-quiet)]">
            TVT fee, % of the hotel amount
          </dt>
          <dd className="tabular m-0 mt-0.5 font-display text-[22px] font-semibold tracking-[-0.02em]">
            {percent(feePct)}
          </dd>
          <dd className="m-0 mt-0.5 text-[13px] text-[var(--text-quiet)]">
            of what this hotel earns from approved hours
          </dd>
        </div>

        <div className="border-t border-[var(--red-soft-line)] pt-3">
          <dt className="text-[13px] text-[var(--text-quiet)]">Referral partner</dt>
          <dd className="m-0 mt-0.5 font-display text-[22px] font-semibold tracking-[-0.02em] [overflow-wrap:anywhere]">
            {link.loading ? "…" : current ? current.name : "None"}
          </dd>
          <dd className="m-0 mt-0.5 text-[13px] text-[var(--text-quiet)]">
            {current
              ? `${current.partner_code} · ${percent(link.data?.commission_pct ?? 0)} of the hotel amount`
              : "No commission is taken on this hotel"}
          </dd>
        </div>
      </dl>

      <div className="mt-4 grid gap-2.5">
        <FeeDialog hotelId={hotelId} current={feePct} onDone={reload} />
        <PartnerDialog
          hotelId={hotelId}
          partners={partners.data ?? []}
          currentPartnerId={link.data?.partner_id ?? null}
          currentPct={link.data?.commission_pct ?? 0}
          onDone={reload}
        />
      </div>

      <p className="mt-3 mb-0 text-[14px] text-[var(--text-quiet)]">
        Both start at 0%. At 0% the report shows a true zero, not a missing setting.
      </p>
    </Card>
  );
}

function FeeDialog({
  hotelId,
  current,
  onDone,
}: {
  hotelId: string;
  current: number;
  onDone: () => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [pct, setPct] = React.useState(String(current));
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await rpc.setTvtFee(createClient(), { hotelId, pct: Number(pct) });
      setOpen(false);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the fee.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        className="w-full"
        onClick={() => {
          setPct(String(current));
          setError(null);
          setOpen(true);
        }}
      >
        Set TVT fee
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="TVT fee"
        description="A percentage of what this hotel earns from its approved hours."
      >
        <div className="space-y-3.5">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <div>
            <Label htmlFor="fee-pct" className="mb-1">
              TVT fee, % of the hotel amount
            </Label>
            <Input
              id="fee-pct"
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={pct}
              onChange={(e) => setPct(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2.5">
            <Button
              variant="outline"
              className="max-[621px]:w-full"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button onClick={save} disabled={busy} className="max-[621px]:w-full">
              {busy ? <Loader2 className="animate-spin" /> : <Check aria-hidden />} Save
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}

function PartnerDialog({
  hotelId,
  partners,
  currentPartnerId,
  currentPct,
  onDone,
}: {
  hotelId: string;
  partners: ReferralPartnerRow[];
  currentPartnerId: string | null;
  currentPct: number;
  onDone: () => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [partnerId, setPartnerId] = React.useState(currentPartnerId ?? "");
  const [pct, setPct] = React.useState(String(currentPct));
  const [newName, setNewName] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  function start() {
    setPartnerId(currentPartnerId ?? "");
    setPct(String(currentPct));
    setNewName("");
    setAdding(false);
    setError(null);
    setOpen(true);
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const db = createClient();
      let id = partnerId;

      if (adding) {
        if (!newName.trim()) throw new Error("Give the new partner a name.");
        id = await rpc.saveReferralPartner(db, { name: newName.trim() });
      }

      if (!id) {
        // No partner chosen: take this hotel off whoever it was on.
        await rpc.clearHotelPartner(db, hotelId);
      } else {
        await rpc.setHotelPartner(db, {
          hotelId,
          partnerId: id,
          commissionPct: Number(pct),
        });
      }

      setOpen(false);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the partner.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="outline" className="w-full" onClick={start}>
        {currentPartnerId ? "Change partner" : "Add partner"}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Referral partner"
        description="Who referred this hotel, and what they earn on it."
      >
        <div className="space-y-3.5">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          {adding ? (
            <div>
              <Label htmlFor="partner-name" className="mb-1">
                New partner&rsquo;s name
              </Label>
              <Input
                id="partner-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Who referred this hotel"
              />
              <Button
                variant="link"
                size="sm"
                className="mt-1 px-0"
                onClick={() => setAdding(false)}
              >
                Choose an existing partner instead
              </Button>
            </div>
          ) : (
            <div>
              <Label htmlFor="partner" className="mb-1">
                Referral partner
              </Label>
              <Select
                id="partner"
                value={partnerId}
                onChange={(e) => setPartnerId(e.target.value)}
              >
                <option value="">No partner — no commission on this hotel</option>
                {partners.map((p) => (
                  <option key={p.partner_id} value={p.partner_id}>
                    {p.partner_code} — {p.name}
                  </option>
                ))}
              </Select>
              <Button
                variant="ghost"
                size="sm"
                className="mt-2"
                onClick={() => setAdding(true)}
              >
                <Plus aria-hidden /> New partner
              </Button>
            </div>
          )}

          {adding || partnerId ? (
            <div>
              <Label htmlFor="commission-pct" className="mb-1">
                Commission, % of the hotel amount
              </Label>
              <Input
                id="commission-pct"
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={pct}
                onChange={(e) => setPct(e.target.value)}
              />
              <p className="mt-1 text-[14px] text-[var(--text-muted)]">
                Taken out of TVT&rsquo;s fee, as a percentage of what the hotel earns.
              </p>
            </div>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2.5">
            <Button
              variant="outline"
              className="max-[621px]:w-full"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button onClick={save} disabled={busy} className="max-[621px]:w-full">
              {busy ? <Loader2 className="animate-spin" /> : <Check aria-hidden />} Save
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
