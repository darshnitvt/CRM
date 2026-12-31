import * as React from "react";
import { cn } from "@/lib/utils";

/*
  The design's .input: 12px corners, 44px high, no shadow, 16px text so an
  iPhone does not zoom the page in when the field takes focus.
*/
const FIELD =
  "flex min-h-11 w-full rounded-xl border border-[var(--line-input)] bg-[var(--surface)] px-3.5 py-2 text-base text-[var(--black)] transition-colors " +
  "placeholder:text-[var(--text-muted)] " +
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[var(--black)] " +
  "disabled:cursor-not-allowed disabled:opacity-50 " +
  "aria-[invalid=true]:border-[var(--red-dark)]";

const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => (
    <input type={type} ref={ref} className={cn(FIELD, className)} {...props} />
  ),
);
Input.displayName = "Input";

export { Input, FIELD };
