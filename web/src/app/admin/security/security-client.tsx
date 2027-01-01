"use client";

import * as React from "react";
import { Loader2, ShieldCheck, ShieldAlert, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type Factor = { id: string; friendly_name?: string; status: string; created_at?: string };

/**
 * Two-step verification for the Super Admin login.
 *
 * The password is the only thing standing between an attacker and every hotel,
 * employee and amount in the system, and there is exactly one account. An
 * authenticator app adds a second factor that a stolen or guessed password
 * cannot get past.
 *
 * Supabase issues a session on the password alone -- the second factor is what
 * raises it from aal1 to aal2 -- so the enforcement lives on the server, in
 * loadAccess(). This screen only enrols and removes the authenticator.
 */
export function SecurityClient() {
  const [factors, setFactors] = React.useState<Factor[] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<string | null>(null);

  // Enrolment in progress
  const [pending, setPending] = React.useState<{
    id: string;
    qr: string;
    secret: string;
  } | null>(null);
  const [code, setCode] = React.useState("");

  // No setState before the first await: this runs straight from an effect, and
  // setting state synchronously there sends React round again for nothing.
  const load = React.useCallback(async () => {
    const supabase = createClient();
    const { data, error: e } = await supabase.auth.mfa.listFactors();
    if (e) {
      setError(e.message);
      setFactors([]);
      return;
    }
    setError(null);
    setFactors((data?.totp ?? []) as Factor[]);
  }, []);

  // The first read happens here rather than by calling load(), so the state
  // updates sit plainly inside the promise callback: an effect that sets state
  // on its way through makes React render twice for nothing, and the lint rule
  // cannot see past a helper to tell that it does not.
  React.useEffect(() => {
    let alive = true;
    createClient()
      .auth.mfa.listFactors()
      .then(({ data, error: e }) => {
        if (!alive) return;
        if (e) {
          setError(e.message);
          setFactors([]);
          return;
        }
        setFactors((data?.totp ?? []) as Factor[]);
      });
    return () => {
      alive = false;
    };
  }, []);

  const verified = (factors ?? []).filter((f) => f.status === "verified");

  async function startEnrol() {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const supabase = createClient();
      // Clear out any half-finished attempt, or Supabase refuses a second one.
      const { data: existing } = await supabase.auth.mfa.listFactors();
      for (const f of (existing?.totp ?? []) as Factor[]) {
        if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error: e } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}`,
      });
      if (e || !data) {
        setError(e?.message ?? "Could not start setting up the authenticator.");
        return;
      }
      setPending({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  async function confirmEnrol(event: React.FormEvent) {
    event.preventDefault();
    if (!pending) return;
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data: challenge, error: chErr } = await supabase.auth.mfa.challenge({
        factorId: pending.id,
      });
      if (chErr || !challenge) {
        setError("Could not check the code. Try again.");
        return;
      }
      const { error: vErr } = await supabase.auth.mfa.verify({
        factorId: pending.id,
        challengeId: challenge.id,
        code: code.replace(/\D/g, ""),
      });
      if (vErr) {
        setError("That code is not right. Check the app and try again.");
        setCode("");
        return;
      }
      setPending(null);
      setDone("Two-step verification is on. You will be asked for a code each time you sign in.");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function cancelEnrol() {
    if (!pending) return;
    setBusy(true);
    try {
      const supabase = createClient();
      await supabase.auth.mfa.unenroll({ factorId: pending.id });
      setPending(null);
      setCode("");
      setError(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const supabase = createClient();
      const { error: e } = await supabase.auth.mfa.unenroll({ factorId: id });
      if (e) {
        setError(e.message);
        return;
      }
      setDone("The authenticator has been removed. Your password is now the only thing protecting this login.");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5">
      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Something went wrong</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {done ? (
        <Alert>
          <AlertTitle>Saved</AlertTitle>
          <AlertDescription>{done}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {verified.length ? (
              <ShieldCheck className="text-[var(--ok,#1f7a3d)]" aria-hidden />
            ) : (
              <ShieldAlert className="text-[var(--red)]" aria-hidden />
            )}
            Two-step verification
          </CardTitle>
          <CardDescription>
            {verified.length
              ? "On. Signing in needs your password and a six-digit code from your authenticator app."
              : "Off. Your password is the only thing protecting every hotel, employee and amount in this CRM."}
          </CardDescription>
        </CardHeader>

        <CardContent className="grid gap-5">
          {factors === null ? (
            <p className="flex items-center gap-2 text-sm text-[var(--text-quiet)]">
              <Loader2 className="animate-spin" aria-hidden /> Loading
            </p>
          ) : null}

          {/* ---- already enrolled ---- */}
          {verified.map((f) => (
            <div
              key={f.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--line-3)] p-4"
            >
              <div>
                <p className="text-sm font-semibold text-[var(--black)]">
                  {f.friendly_name || "Authenticator app"}
                </p>
                <p className="text-sm text-[var(--text-quiet)]">
                  Added {f.created_at ? f.created_at.slice(0, 10) : "-"}
                </p>
              </div>
              <Button variant="outline" disabled={busy} onClick={() => remove(f.id)}>
                <Trash2 aria-hidden />
                Remove
              </Button>
            </div>
          ))}

          {/* ---- enrolment in progress ---- */}
          {pending ? (
            <form onSubmit={confirmEnrol} className="grid gap-4">
              <ol className="grid gap-3 text-sm text-[var(--text-quiet)]">
                <li>
                  <span className="font-semibold text-[var(--black)]">1.</span> Open your
                  authenticator app (Google Authenticator, 1Password, Authy or similar).
                </li>
                <li>
                  <span className="font-semibold text-[var(--black)]">2.</span> Scan this code.
                </li>
              </ol>

              <div
                className="w-[200px] rounded-[10px] border border-[var(--line-3)] bg-white p-3"
                /* The QR arrives from Supabase as an SVG data URL, drawn here as an image. */
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={pending.qr} alt="QR code for the authenticator app" width={176} height={176} />
              </div>

              <div className="grid gap-1">
                <p className="text-sm text-[var(--text-quiet)]">
                  Cannot scan it? Type this key into the app instead:
                </p>
                <code className="select-all break-all rounded-[8px] bg-[var(--surface-2,#f4f2f2)] px-3 py-2 font-mono text-sm">
                  {pending.secret}
                </code>
              </div>

              <div className="grid gap-1">
                <Label htmlFor="enrol-code">
                  3. Enter the six-digit code the app shows
                </Label>
                <input
                  id="enrol-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="000000"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  className={cn(
                    "h-[46px] w-[200px] rounded-[8px] border border-[var(--line-3)] bg-transparent",
                    "px-3 text-center font-mono text-[22px] tracking-[0.3em] text-[var(--black)]",
                    "focus:border-[var(--red)] focus:outline-none",
                  )}
                />
              </div>

              <div className="flex flex-wrap gap-3">
                <Button type="submit" disabled={busy || code.length < 6}>
                  {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
                  Turn on two-step verification
                </Button>
                <Button type="button" variant="outline" disabled={busy} onClick={cancelEnrol}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : null}

          {/* ---- nothing enrolled, not enrolling ---- */}
          {factors !== null && !pending && verified.length === 0 ? (
            <div className="grid justify-items-start gap-3">
              <p className="text-sm text-[var(--text-quiet)]">
                You will need an authenticator app on your phone. Setting this up takes about a
                minute, and afterwards a stolen password is not enough to reach the CRM.
              </p>
              <Button disabled={busy} onClick={startEnrol}>
                {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
                Set up an authenticator
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>If you lose the phone</CardTitle>
          <CardDescription>
            There is no backup code and no second administrator, so plan for this before it
            happens.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-[var(--text-quiet)]">
            Keep the setup key above in a password manager when you enrol. With it you can add the
            account to a new phone. If both are lost, the authenticator has to be removed from the
            Supabase dashboard, under Authentication, by someone holding the project&apos;s
            credentials.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
