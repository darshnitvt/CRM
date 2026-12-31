import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/*
  The design has exactly three chip looks, all flat, plus two specials. Red is
  also the main action colour and the current menu item, so a chip never carries
  its meaning by colour alone - the words inside it always say the state.

    normal     Active, Final, Saved, Approved, Assigned
    attention  To review, To lock, Faulty, Partly saved, Not taken
    quiet      Estimate, Part approved, Available
    estimate   the Estimate label on the black figure card
    count      a number in the sidebar menu

  The old shadcn names are kept as aliases so existing call sites keep working
  and keep reading correctly; there is no green or amber behind them any more.
*/
const badgeVariants = cva(
  "inline-flex items-center rounded-full px-2.5 py-0.5 text-[13px] font-semibold whitespace-nowrap",
  {
    variants: {
      variant: {
        normal: "bg-[var(--chip-normal)] text-[var(--chip-normal-text)]",
        attention: "bg-[var(--chip-attention)] text-[var(--chip-attention-text)]",
        quiet: "bg-[var(--chip-quiet)] text-[var(--chip-quiet-text)]",
        estimate: "bg-[var(--estimate)] text-[var(--estimate-text)]",
        count: "bg-[var(--menu-badge)] text-[var(--menu-badge-text)]",

        // Aliases.
        default: "bg-[var(--chip-normal)] text-[var(--chip-normal-text)]",
        success: "bg-[var(--chip-normal)] text-[var(--chip-normal-text)]",
        warning: "bg-[var(--chip-attention)] text-[var(--chip-attention-text)]",
        destructive: "bg-[var(--chip-attention)] text-[var(--chip-attention-text)]",
        secondary: "bg-[var(--chip-quiet)] text-[var(--chip-quiet-text)]",
        outline: "bg-[var(--chip-quiet)] text-[var(--chip-quiet-text)]",
      },
    },
    defaultVariants: { variant: "normal" },
  },
);

export function Badge({
  className,
  variant,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
