"use client";

import * as React from "react";
import { daysRemaining } from "@/lib/access";

/**
 * How many days a demo login has left.
 *
 * This is read on the client, after mount, on purpose. Working it out needs the
 * current time, and Next 16 refuses an unstable value such as Date.now() during
 * render: the answer would be baked into whatever is cached. The expiry notice is
 * chrome, so appearing a tick late costs nothing, and it also keeps the server and
 * the browser from disagreeing about the date.
 */
const NEVER_CHANGES = () => () => {};

function useDaysLeft(expiresAt: string | null): number | null {
  // useSyncExternalStore, not an effect: the server snapshot is null and the
  // client snapshot reads the clock, so there is no setState during render and
  // no hydration mismatch. The number is stable within a day, which is all
  // getSnapshot has to promise.
  return React.useSyncExternalStore(
    NEVER_CHANGES,
    React.useCallback(() => daysRemaining(expiresAt), [expiresAt]),
    () => null,
  );
}

/** The line under the user's name in the sidebar. */
export function DemoExpiryNote({ expiresAt }: { expiresAt: string | null }) {
  const left = useDaysLeft(expiresAt);
  return (
    <span className="block text-[13px] text-[var(--on-black-muted)]">
      Demo login
      {left !== null ? ` - ${left} day${left === 1 ? "" : "s"} left` : ""}
    </span>
  );
}

/** The warning strip, shown only in the last week. */
export function DemoExpiryBanner({ expiresAt }: { expiresAt: string | null }) {
  const left = useDaysLeft(expiresAt);
  if (left === null || left > 7) return null;

  return (
    <div className="border-b border-[var(--red-soft-line)] bg-[var(--red-soft)] px-[clamp(16px,2.6vw,34px)] py-2.5 text-sm text-[var(--red-dark)]">
      This demo login ends in {left} day{left === 1 ? "" : "s"}. Ask the Super Admin to extend it
      before it expires.
    </div>
  );
}
