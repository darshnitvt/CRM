import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";

/**
 * Every screen behind a login reads cookies, so it must be rendered per request
 * and never prerendered. Blocking render, not a cached shell.
 */
export const instant = false;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireRole("super_admin");
  return <AppShell session={session}>{children}</AppShell>;
}
