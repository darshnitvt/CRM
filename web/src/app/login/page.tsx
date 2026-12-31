import type { Metadata } from "next";
import { LoginForm } from "./login-form";
import { LoginArt } from "@/components/login-art";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { DENIAL_MESSAGE, type DenialReason } from "@/lib/access";
import { isSupabaseConfigured } from "@/lib/env";

/** Reads cookies and search params, so it renders per request. */
export const instant = false;


export const metadata: Metadata = { title: "Log in - TVT-CRM" };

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

  // Anything the page has to say before a word is typed. It sits inside the
  // clock with the form, which is the only place on this page that can hold
  // text, and keeps the wording the app already used.
  const notice =
    !isSupabaseConfigured() || denied ? (
      <div className="grid gap-3">
        {!isSupabaseConfigured() ? (
          <Alert variant="destructive">
            <AlertTitle>Supabase is not connected</AlertTitle>
            <AlertDescription>
              Copy <code>.env.local.example</code> to <code>.env.local</code> and fill in
              NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY, then restart the server.
            </AlertDescription>
          </Alert>
        ) : null}

        {denied ? (
          <Alert variant="warning">
            <AlertTitle>{denied.title}</AlertTitle>
            <AlertDescription>{denied.detail}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    ) : null;

  return (
    <main
      className={[
        "relative grid min-h-screen place-items-center overflow-hidden bg-[var(--black)]",
        "max-[1000px]:min-h-[1000px]",
        "max-[621px]:box-border max-[621px]:min-h-[max(100vh,230.7vw)] max-[621px]:pt-[42vw]",
      ].join(" ")}
    >
      <LoginArt />
      <LoginForm next={next} notice={notice} />
    </main>
  );
}
