/**
 * Roles come from public.profiles.role (enum public.user_role).
 * The Super Admin and the CRM are one side, not two separate users.
 */
export type UserRole = "super_admin" | "hotel_admin" | "niyojan";

export const ROLE_HOME: Record<UserRole, string> = {
  super_admin: "/admin",
  hotel_admin: "/hotel",
  niyojan: "/niyojan",
};

export const ROLE_LABEL: Record<UserRole, string> = {
  super_admin: "Super Admin",
  hotel_admin: "Hotel Admin",
  niyojan: "Niyojan AI",
};

/** Which URL prefix each role owns. Used to refuse another role's dashboard. */
export const ROLE_PREFIX: Record<UserRole, string> = ROLE_HOME;

export function isUserRole(value: unknown): value is UserRole {
  return value === "super_admin" || value === "hotel_admin" || value === "niyojan";
}

/** The role that owns a path, or null for a public path. */
export function roleForPath(pathname: string): UserRole | null {
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return "super_admin";
  if (pathname === "/hotel" || pathname.startsWith("/hotel/")) return "hotel_admin";
  if (pathname === "/niyojan" || pathname.startsWith("/niyojan/")) return "niyojan";
  return null;
}
