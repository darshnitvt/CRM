import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  evaluateAccess,
  type AccessHotel,
  type AccessProfile,
  type AccessResult,
} from "@/lib/access";
import { ROLE_HOME, isUserRole, type UserRole } from "@/lib/roles";
import { isSupabaseConfigured } from "@/lib/env";

export type Session = { profile: AccessProfile; hotel: AccessHotel | null };

/**
 * Loads the logged-in user's profile and hotel and applies the access rules.
 * Returns null when there is no session at all.
 */
export async function loadAccess(): Promise<AccessResult | null> {
  // Read cookies before anything can return early. Every screen behind a login
  // is per-user, so touching cookies here keeps the route out of the prerender
  // even when Supabase is not configured -- otherwise a build with no
  // environment variables would bake "redirect to /login" into each dashboard.
  await cookies();

  // The access rules compare access_expires_at against the current time, and
  // Next 16 refuses to read the clock while prerendering: a cached answer to
  // "has this login expired?" would be wrong the moment it was cached. io()
  // says this render happens per request, which is true of every screen here.
  await io();

  if (!isSupabaseConfigured()) return null;

  const supabase = await createClient();

  // getUser() checks the token with Supabase; never trust getSession() alone on the server.
  let user = null;
  try {
    const result = await supabase.auth.getUser();
    user = result.data.user;
  } catch {
    return null;
  }
  if (!user) return null;

  const { data: row } = await supabase
    .from("profiles")
    .select("id, role, full_name, is_demo, is_active, access_expires_at")
    .eq("id", user.id)
    .maybeSingle();

  if (!row || !isUserRole(row.role)) {
    return { ok: false, reason: "no_profile" };
  }

  // Two-step verification, checked on the server.
  //
  // nextLevel is "aal2" once this login has a verified authenticator; until the
  // six-digit code is accepted the session is still "aal1". Supabase does not
  // refuse the session itself -- the password alone gets you a token -- so it is
  // this check that makes the second factor mean anything. Without it, enrolling
  // an authenticator would change nothing.
  try {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
      return { ok: false, reason: "mfa_required" };
    }
  } catch {
    // If the check itself cannot run, fall through rather than lock the only
    // administrator out of their own CRM.
  }

  const profile: AccessProfile = {
    id: row.id,
    role: row.role,
    full_name: row.full_name,
    is_demo: row.is_demo,
    is_active: row.is_active,
    access_expires_at: row.access_expires_at,
  };

  // No login belongs to a hotel now, so there is no hotel to load.
  return evaluateAccess(profile, null);
}

/**
 * Guard for every dashboard layout. Sends the user to the login screen with a
 * clear reason, or to their own dashboard if they asked for someone else's.
 */
export async function requireRole(role: UserRole): Promise<Session> {
  const result = await loadAccess();

  if (!result) redirect("/login");
  if (!result.ok) redirect(`/auth/denied?reason=${result.reason}`);

  if (result.profile.role !== role) {
    // A valid login that opened the wrong dashboard goes to its own, not to an error.
    redirect(ROLE_HOME[result.profile.role]);
  }

  return { profile: result.profile, hotel: result.hotel };
}
