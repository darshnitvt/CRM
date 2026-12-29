import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { DENIAL_MESSAGE, type DenialReason } from "@/lib/access";
import { isSupabaseConfigured } from "@/lib/env";

/**
 * Ends the session of a login that is blocked, expired or not set up, then sends
 * it to the login screen with the reason. A Server Component cannot sign a user
 * out (it may not write cookies), so layouts redirect here instead.
 */
export async function GET(request: NextRequest) {
  const reason = request.nextUrl.searchParams.get("reason") ?? "no_session";
  const known = reason in DENIAL_MESSAGE ? (reason as DenialReason) : "no_session";

  // With nothing configured there is no session to end; still explain why.
  if (isSupabaseConfigured()) {
    try {
      const supabase = await createClient();
      await supabase.auth.signOut();
    } catch {
      // Signing out is best effort: the redirect below still turns the user away.
    }
  }

  const url = new URL("/login", request.url);
  url.searchParams.set("denied", known);
  return NextResponse.redirect(url);
}
