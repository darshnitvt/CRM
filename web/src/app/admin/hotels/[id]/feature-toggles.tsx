"use client";

import * as React from "react";
import { createClient } from "@/lib/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Toggle } from "@/components/ui/toggle";
import { FEATURES, FEATURE_LABEL, FEATURE_NOTE, type Feature } from "@/lib/features";
import type { Hotel } from "@/lib/database.types";

/**
 * Which screens this hotel sees. Saved the moment a switch is moved, because a
 * Save button on five switches is a step that only hides what happened.
 *
 * Switching a feature off hides it from the hotel's sidebar and turns the page
 * itself away. It changes nothing about the data: hours already recorded stay
 * recorded, and the Super Admin still sees everything.
 */
export function FeatureToggles({ hotel, onDone }: { hotel: Hotel; onDone: () => void }) {
  const [saving, setSaving] = React.useState<Feature | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  // What the switches show: the saved value, plus whatever is in flight.
  const [draft, setDraft] = React.useState<Record<string, boolean>>({});
  const valueOf = (f: Feature) =>
    draft[f] ?? (hotel[`feature_${f}` as keyof Hotel] as boolean | undefined) ?? true;

  async function set(feature: Feature, next: boolean) {
    setDraft((d) => ({ ...d, [feature]: next }));
    setSaving(feature);
    setError(null);

    const { error: err } = await createClient()
      .from("hotels")
      .update({ [`feature_${feature}`]: next })
      .eq("id", hotel.id);

    setSaving(null);
    if (err) {
      // Put the switch back where it was: the database is the truth.
      setDraft((d) => {
        const rest = { ...d };
        delete rest[feature];
        return rest;
      });
      setError(err.message);
      return;
    }
    onDone();
  }

  const off = FEATURES.filter((f) => !valueOf(f));

  return (
    <Card className="mt-5">
      <CardHeader>
        <CardTitle className="text-base">Features for this hotel</CardTitle>
        <p className="mt-1 text-sm text-[var(--muted-foreground)]">
          A screen switched off disappears from this hotel&apos;s sidebar and cannot be opened by
          its login. Nothing is deleted, and you keep seeing all of it.
          {off.length > 0 ? (
            <>
              {" "}
              <strong>
                {off.length} of {FEATURES.length} switched off.
              </strong>
            </>
          ) : null}
        </p>
      </CardHeader>
      <CardContent>
        {error ? (
          <p className="mb-3 rounded-md border border-[var(--destructive)]/35 bg-[var(--destructive)]/8 px-3 py-2 text-sm text-[var(--destructive)]">
            {error}
          </p>
        ) : null}

        <ul className="divide-y">
          {FEATURES.map((f) => (
            <li key={f} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <div className="text-sm font-medium">{FEATURE_LABEL[f]}</div>
                <p className="text-xs text-[var(--muted-foreground)]">{FEATURE_NOTE[f]}</p>
              </div>
              <Toggle
                checked={valueOf(f)}
                disabled={saving === f}
                onChange={(next) => set(f, next)}
                label={`${FEATURE_LABEL[f]} for ${hotel.name}`}
              />
            </li>
          ))}
          <li className="flex items-center justify-between gap-4 py-3">
            <div className="min-w-0">
              <div className="text-sm font-medium">Employees</div>
              <p className="text-xs text-[var(--muted-foreground)]">
                Always on. Hours are recorded against an employee, so a hotel that cannot add
                employees cannot be recorded at all.
              </p>
            </div>
            <Toggle checked disabled onChange={() => {}} label="Employees, always on" />
          </li>
        </ul>
      </CardContent>
    </Card>
  );
}
