import type { HotelFeatures } from "./features";
import type { UserRole } from "./roles";

/** Why a login was refused. Each one gets its own clear message on the login screen. */
export type DenialReason =
  | "no_session"
  | "no_profile"
  | "blocked"
  | "expired"
  | "hotel_suspended"
  | "hotel_missing"
  | "wrong_role";

export const DENIAL_MESSAGE: Record<DenialReason, { title: string; detail: string }> = {
  no_session: {
    title: "Please sign in",
    detail: "Your session has ended. Sign in again to continue.",
  },
  no_profile: {
    title: "This login is not set up",
    detail:
      "The account exists but has no role in the CRM. Ask the Super Admin to link it to a role and a hotel.",
  },
  blocked: {
    title: "This login has been blocked",
    detail: "The Super Admin has turned off access for this account. Contact the Super Admin.",
  },
  expired: {
    title: "This demo login has ended",
    detail:
      "The access period for this demo account has passed. Ask the Super Admin for a new login.",
  },
  hotel_suspended: {
    title: "This hotel is not active",
    detail:
      "The hotel linked to this login is suspended or closed, so all of its logins are blocked.",
  },
  hotel_missing: {
    title: "No hotel linked to this login",
    detail: "This hotel login is not linked to a hotel. Ask the Super Admin to fix it.",
  },
  wrong_role: {
    title: "You cannot open that dashboard",
    detail: "This login does not have access to that part of the CRM.",
  },
};

export type AccessProfile = {
  id: string;
  role: UserRole;
  full_name: string;
  hotel_id: string | null;
  is_demo: boolean;
  is_active: boolean;
  access_expires_at: string | null;
};

export type AccessHotel = {
  id: string;
  hotel_code: string;
  name: string;
  status: "active" | "suspended" | "closed";
} & HotelFeatures;

export type AccessResult =
  | { ok: true; profile: AccessProfile; hotel: AccessHotel | null }
  | { ok: false; reason: DenialReason };

/**
 * The single place that decides whether a profile may use the CRM.
 * Mirrors the rules in section 2 and section 11 of the Final Documentation:
 * blocked logins, expired demo logins and suspended hotels are all refused.
 */
export function evaluateAccess(
  profile: AccessProfile | null,
  hotel: AccessHotel | null,
  now: Date = new Date(),
): AccessResult {
  if (!profile) return { ok: false, reason: "no_profile" };
  if (!profile.is_active) return { ok: false, reason: "blocked" };

  if (profile.access_expires_at) {
    const expires = new Date(profile.access_expires_at);
    if (!Number.isNaN(expires.getTime()) && expires.getTime() <= now.getTime()) {
      return { ok: false, reason: "expired" };
    }
  }

  if (profile.role === "hotel_admin") {
    if (!profile.hotel_id) return { ok: false, reason: "hotel_missing" };
    // A hotel admin must be able to read its own hotel (RLS policy hotel_read_own).
    if (!hotel) return { ok: false, reason: "hotel_missing" };
    if (hotel.status !== "active") return { ok: false, reason: "hotel_suspended" };
  }

  return { ok: true, profile, hotel };
}

/** Days left on a demo login, or null when it never expires. */
export function daysRemaining(expiresAt: string | null, now: Date = new Date()): number | null {
  if (!expiresAt) return null;
  const expires = new Date(expiresAt);
  if (Number.isNaN(expires.getTime())) return null;
  return Math.max(0, Math.ceil((expires.getTime() - now.getTime()) / 86_400_000));
}
