/**
 * One interface, one role.
 *
 * Hotels and Niyojan do not sign in: they are sent reports generated here. The
 * type is kept rather than dropped because `profiles.role` still exists in the
 * database, and because a single named role reads better at call sites than a
 * string literal scattered about.
 */
export type UserRole = "super_admin";

export const ROLE_HOME: Record<UserRole, string> = {
  super_admin: "/admin",
};

export const ROLE_LABEL: Record<UserRole, string> = {
  super_admin: "Super Admin",
};

export function isUserRole(value: unknown): value is UserRole {
  return value === "super_admin";
}

/** The role that owns a path, or null for a public path. */
export function roleForPath(pathname: string): UserRole | null {
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return "super_admin";
  return null;
}
