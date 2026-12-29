import { redirect } from "next/navigation";
import { loadAccess } from "@/lib/auth";
import { ROLE_HOME, roleForPath } from "@/lib/roles";

/** Reads cookies and search params, so it renders per request. */
export const instant = false;


/**
 * The only place that decides where a signed-in user lands.
 * Section 12.1: "After login, read the role from profiles and route:
 * Super Admin to /admin, Hotel Admin to /hotel, Niyojan to /niyojan."
 */
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const result = await loadAccess();

  if (!result) redirect("/login");
  if (!result.ok) redirect(`/auth/denied?reason=${result.reason}`);

  const home = ROLE_HOME[result.profile.role];
  const next = (await searchParams).next;

  // Honour the page the user originally asked for, but only inside their own role.
  if (next?.startsWith("/") && !next.startsWith("//") && roleForPath(next) === result.profile.role) {
    redirect(next);
  }

  redirect(home);
}
