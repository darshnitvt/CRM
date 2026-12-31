"use client";

import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A small modal built on the native <dialog> element, so focus trapping and
 * Escape come from the browser rather than another dependency.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={onClose}
      className={cn(
        // 28px corners and no shadow, like a panel. On a phone the dialog fits
        // the screen and scrolls inside itself rather than pushing the page.
        "w-[min(32rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto",
        "rounded-[28px] border border-[var(--line)] bg-[var(--surface)] p-0 text-[var(--black)]",
        "backdrop:bg-[#141212]/45",
        className,
      )}
    >
      {open ? (
        <div className="p-[22px]">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-[18px] font-semibold tracking-[-0.01em]">
                {title}
              </h2>
              {description ? (
                <p className="mt-1 text-[13px] text-[var(--text-muted)]">{description}</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mr-1 -mt-1 grid size-9 shrink-0 place-items-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--hour-lines-ground)] hover:text-[var(--black)]"
            >
              <X className="size-[18px]" />
            </button>
          </div>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}
