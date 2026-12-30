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
import { isOn, type Feature } from "@/lib/features";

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
    .select("id, role, full_name, hotel_id, is_demo, is_active, access_expires_at")
    .eq("id", user.id)
    .maybeSingle();

  if (!row || !isUserRole(row.role)) {
    return { ok: false, reason: "no_profile" };
  }

  const profile: AccessProfile = {
    id: row.id,
    role: row.role,
    full_name: row.full_name,
    hotel_id: row.hotel_id,
    is_demo: row.is_demo,
    is_active: row.is_active,
    access_expires_at: row.access_expires_at,
  };

  let hotel: AccessHotel | null = null;
  if (profile.role === "hotel_admin" && profile.hotel_id) {
    const { data: h } = await supabase
      .from("hotels")
      // One string literal, not a built-up one: supabase-js reads this at type level.
      .select("id, hotel_code, name, status, feature_hours, feature_amounts, feature_performance, feature_tickets, feature_history")
      .eq("id", profile.hotel_id)
      .maybeSingle();
    if (h) hotel = h as AccessHotel;
  }

  return evaluateAccess(profile, hotel);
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

/**
 * For a hotel screen the Super Admin can switch off. Sends the hotel back to its
 * own dashboard rather than showing an empty page, and leaves the Super Admin and
 * Niyojan alone, since the switches are per hotel.
 */
export async function requireFeature(role: UserRole, feature: Feature): Promise<Session> {
  const session = await requireRole(role);
  if (session.hotel && !isOn(session.hotel, feature)) {
    redirect(`${ROLE_HOME[role]}?off=${feature}`);
  }
  return session;
}
