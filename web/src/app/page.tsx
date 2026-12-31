import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { loadAccess } from "@/lib/auth";
import { ROLE_HOME, roleForPath } from "@/lib/roles";

/** Reads cookies and search params, so it renders per request. */
export const instant = false;

/*
  This page renders nothing - every path through it redirects - so the only
  metadata worth setting is a title for the moment the tab exists. There is no
  description and no share image: TVT-CRM has one login and no public pages
  beyond /login, so there is nothing here for anyone to find or share.
*/
export const metadata: Metadata = {
  title: "TVT-CRM",
  robots: { index: false, follow: false },
};

/**
 * The front door. TVT-CRM has one interface and one login, so there is nothing
 * to show a visitor who has not signed in: they go straight to /login.
 *
 * A signed-in visitor goes to their own home instead, honouring the page they
 * asked for before signing in when that page belongs to their role.
 */
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const result = await loadAccess();
  const next = (await searchParams).next;

  if (!result) {
    // Carry the requested page through, so signing in lands where they meant.
    const safe = next?.startsWith("/") && !next.startsWith("//") ? next : null;
    redirect(safe ? `/login?next=${encodeURIComponent(safe)}` : "/login");
  }

  if (!result.ok) redirect(`/auth/denied?reason=${result.reason}`);

  // Honour the page the user originally asked for, but only inside their own role.
  if (next?.startsWith("/") && !next.startsWith("//") && roleForPath(next) === result.profile.role) {
    redirect(next);
  }

  redirect(ROLE_HOME[result.profile.role]);
}
