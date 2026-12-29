import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";

/**
 * Every screen behind a login reads cookies, so it must be rendered per request
 * and never prerendered. Blocking render, not a cached shell.
 */
export const instant = false;

export default async function NiyojanLayout({ children }: { children: React.ReactNode }) {
  const session = await requireRole("niyojan");
  return <AppShell session={session}>{children}</AppShell>;
}
