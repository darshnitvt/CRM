import type { Metadata } from "next";
import { LoginForm } from "./login-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { DENIAL_MESSAGE, type DenialReason } from "@/lib/access";
import { isSupabaseConfigured } from "@/lib/env";

/** Reads cookies and search params, so it renders per request. */
export const instant = false;


export const metadata: Metadata = { title: "Sign in - ERP CRM" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string; next?: string }>;
}) {
  const params = await searchParams;
  const denied =
    params.denied && params.denied in DENIAL_MESSAGE
      ? DENIAL_MESSAGE[params.denied as DenialReason]
      : null;

  // Only ever follow an in-app path, never an absolute URL from the query string.
  const next = params.next?.startsWith("/") && !params.next.startsWith("//") ? params.next : undefined;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--secondary)] px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-7 text-center">
          <h1 className="text-xl font-semibold tracking-tight">Hotel &amp; Niyojan ERP CRM</h1>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">
            Sign in to open your dashboard.
          </p>
        </div>

        {!isSupabaseConfigured() ? (
          <Alert variant="destructive" className="mb-5">
            <AlertTitle>Supabase is not connected</AlertTitle>
            <AlertDescription>
              Copy <code>.env.local.example</code> to <code>.env.local</code> and fill in
              NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY, then restart the server.
            </AlertDescription>
          </Alert>
        ) : null}

        {denied ? (
          <Alert variant="warning" className="mb-5">
            <AlertTitle>{denied.title}</AlertTitle>
            <AlertDescription>{denied.detail}</AlertDescription>
          </Alert>
        ) : null}

        <div className="rounded-xl border bg-[var(--card)] p-6 shadow-sm">
          <LoginForm next={next} />
        </div>

        <p className="mt-5 text-center text-xs text-[var(--muted-foreground)]">
          Logins are issued by the Super Admin. There is no public sign-up.
        </p>
      </div>
    </main>
  );
}
