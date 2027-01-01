"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { LogoMark } from "@/components/brand";
import { cn } from "@/lib/utils";

const schema = z.object({
  email: z.string().min(1, "Enter your email address.").email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

type FormValues = z.infer<typeof schema>;

/** The design's login field: a line under the text, red while it has focus. */
const LOGIN_FIELD = cn(
  "block w-full rounded-none border-0 border-b border-[var(--line-3)] bg-transparent",
  "h-[46px] p-0 text-[17px] text-[var(--black)] placeholder:text-[var(--text-muted)]",
  "hover:border-[var(--black)]",
  "focus:border-[var(--red)] focus:shadow-[0_2px_0_var(--red)] focus:outline-none",
);

export function LoginForm({ next, notice }: { next?: string; notice?: React.ReactNode }) {
  const router = useRouter();
  const [formError, setFormError] = React.useState<string | null>(null);
  const [showPassword, setShowPassword] = React.useState(false);
  const emailField = React.useRef<HTMLInputElement | null>(null);

  // Two-step verification. The password form gives way to a code field only
  // when this login actually has an authenticator enrolled.
  const [step, setStep] = React.useState<"password" | "code">("password");
  const [factorId, setFactorId] = React.useState<string | null>(null);
  const [challengeId, setChallengeId] = React.useState<string | null>(null);
  const [code, setCode] = React.useState("");
  const [checkingCode, setCheckingCode] = React.useState(false);
  const codeField = React.useRef<HTMLInputElement | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" },
  });

  const email = register("email");
  const password = register("password");

  // The cursor starts in Email on a desktop. On a phone it would open the
  // keyboard over the page before anyone has asked for it, so it does not.
  React.useEffect(() => {
    if (window.matchMedia("(min-width: 621px)").matches) emailField.current?.focus();
  }, []);

  React.useEffect(() => {
    if (step === "code") codeField.current?.focus();
  }, [step]);

  function goOn() {
    // The home page reads the role and sends the user to the right dashboard,
    // or signs them out again if the login is blocked, expired or suspended.
    const target = next ? `/?next=${encodeURIComponent(next)}` : "/";
    router.replace(target);
    router.refresh();
  }

  async function onSubmit(values: FormValues) {
    setFormError(null);
    const supabase = createClient();

    const { error } = await supabase.auth.signInWithPassword({
      email: values.email.trim(),
      password: values.password,
    });

    if (error) {
      // Never say which of the two was wrong.
      setFormError("That email address and password do not match a login.");
      return;
    }

    // The password is only the first factor. If an authenticator is enrolled,
    // the session is still aal1 and every screen will turn it away until the
    // six-digit code is accepted, so ask for it here rather than let the user
    // bounce off the dashboard.
    try {
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
        const { data: factors } = await supabase.auth.mfa.listFactors();
        const factor = factors?.totp?.[0];
        if (!factor) {
          setFormError("This login needs a verification code, but no authenticator is set up.");
          await supabase.auth.signOut();
          return;
        }
        const { data: challenge, error: chErr } = await supabase.auth.mfa.challenge({
          factorId: factor.id,
        });
        if (chErr || !challenge) {
          setFormError("Could not start verification. Try again.");
          await supabase.auth.signOut();
          return;
        }
        setFactorId(factor.id);
        setChallengeId(challenge.id);
        setCode("");
        setStep("code");
        return;
      }
    } catch {
      // If the check cannot run, carry on: the server checks it again, so a
      // login that should be stopped is still stopped there.
    }

    goOn();
  }

  async function onVerify(event: React.FormEvent) {
    event.preventDefault();
    if (!factorId || !challengeId) return;
    setFormError(null);
    setCheckingCode(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.mfa.verify({
        factorId,
        challengeId,
        code: code.replace(/\D/g, ""),
      });
      if (error) {
        setFormError("That code is not right. Check your authenticator app and try again.");
        setCode("");
        codeField.current?.focus();
        return;
      }
      goOn();
    } finally {
      setCheckingCode(false);
    }
  }

  async function cancelCode() {
    const supabase = createClient();
    await supabase.auth.signOut();
    setStep("password");
    setFactorId(null);
    setChallengeId(null);
    setCode("");
    setFormError(null);
  }

  const messages = [
    formError ? { id: "form-error", text: formError } : null,
    errors.email ? { id: "email-error", text: errors.email.message ?? "" } : null,
    errors.password ? { id: "password-error", text: errors.password.message ?? "" } : null,
  ].filter(Boolean) as Array<{ id: string; text: string }>;

  const head = (
    <>
      <div className="grid justify-items-center gap-2.5 text-center text-base text-[var(--black)]">
        <LogoMark size={46} />
        <span className="font-semibold">TVT-CRM</span>
      </div>

      <h1 className="-mt-1.5 text-center font-accent text-[62px] font-normal italic leading-none tracking-[-0.015em] max-[621px]:text-[54px]">
        {step === "code" ? (
          <>
            One more <span className="text-[var(--red)]">step</span>
          </>
        ) : (
          <>
            Welcome <span className="text-[var(--red)]">back</span>
          </>
        )}
      </h1>
    </>
  );

  const alerts = (
    <div role="alert" aria-live="polite" className="-my-2 empty:hidden">
      {messages.map((m) => (
        <p key={m.id} id={m.id} className="text-sm text-[var(--red-dark)]">
          {m.text}
        </p>
      ))}
    </div>
  );

  if (step === "code") {
    return (
      <form
        onSubmit={onVerify}
        noValidate
        className="relative grid w-[min(350px,74vw)] gap-[26px] max-[621px]:w-[min(280px,72vw)]"
      >
        {head}

        <p className="-mt-2 text-center text-sm text-[var(--text-quiet)]">
          Enter the six-digit code from your authenticator app.
        </p>

        <div>
          <Label htmlFor="mfa-code" className="mb-1 text-sm text-[var(--text-quiet)]">
            Verification code
          </Label>
          <input
            id="mfa-code"
            ref={codeField}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="000000"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            className={cn(LOGIN_FIELD, "text-center font-mono text-[28px] tracking-[0.4em]")}
          />
        </div>

        {alerts}

        <Button
          type="submit"
          disabled={checkingCode || code.length < 6}
          className="min-h-[54px] w-full rounded-[28px] text-base hover:border-[var(--black)] hover:bg-[var(--black)]"
        >
          {checkingCode ? (
            <>
              <Loader2 className="animate-spin" aria-hidden />
              Checking
            </>
          ) : (
            "Verify"
          )}
        </Button>

        <button
          type="button"
          onClick={cancelCode}
          className="-mt-3 text-center text-sm text-[var(--text-quiet)] underline hover:text-[var(--red-dark)]"
        >
          Use a different login
        </button>
      </form>
    );
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      className="relative grid w-[min(350px,74vw)] gap-[26px] max-[621px]:w-[min(280px,72vw)]"
    >
      {head}

      <div>
        <Label htmlFor="email" className="mb-1 text-sm text-[var(--text-quiet)]">
          Email
        </Label>
        <input
          id="email"
          type="email"
          autoComplete="username"
          placeholder="superadmin@yourcompany.com"
          aria-invalid={!!errors.email}
          aria-describedby={errors.email ? "email-error" : undefined}
          className={LOGIN_FIELD}
          {...email}
          ref={(node) => {
            email.ref(node);
            emailField.current = node;
          }}
        />
      </div>

      <div>
        <Label htmlFor="password" className="mb-1 text-sm text-[var(--text-quiet)]">
          Password
        </Label>
        <span className="relative block">
          <input
            id="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? "password-error" : undefined}
            className={cn(LOGIN_FIELD, "pr-[62px]")}
            {...password}
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-pressed={showPassword}
            className="absolute right-0 top-px h-11 px-1 text-sm text-[var(--text-quiet)] hover:text-[var(--red-dark)]"
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </span>
      </div>

      {notice}

      {alerts}

      <Button
        type="submit"
        disabled={isSubmitting}
        className="min-h-[54px] w-full rounded-[28px] text-base hover:border-[var(--black)] hover:bg-[var(--black)]"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="animate-spin" aria-hidden />
            Logging in
          </>
        ) : (
          "Log in"
        )}
      </Button>
    </form>
  );
}
