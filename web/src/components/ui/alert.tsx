import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/*
  Information is grey, something that needs an answer is pale red. Both are
  flat, both keep the panel's 1px line and no shadow. The words carry the
  meaning; the colour only sets the tone.
*/
const alertVariants = cva("relative w-full rounded-[18px] border p-4 text-sm", {
  variants: {
    variant: {
      default: "bg-[var(--surface)] border-[var(--line)] text-[var(--black)]",
      info: "bg-[var(--block-grey)] border-[var(--block-grey)] text-[var(--black)]",
      warning: "bg-[var(--red-soft)] border-[var(--red-soft-line)] text-[var(--black)]",
      destructive: "bg-[var(--red-soft)] border-[var(--red-soft-line)] text-[var(--red-dark)]",
    },
  },
  defaultVariants: { variant: "default" },
});

export function Alert({
  className,
  variant,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>) {
  return <div role="alert" className={cn(alertVariants({ variant }), className)} {...props} />;
}

export function AlertTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn("mb-1 text-[15px] font-semibold leading-none", className)} {...props} />;
}

export function AlertDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <div className={cn("text-sm text-[var(--text-soft)]", className)} {...props} />;
}
