import * as React from "react";
import { cn } from "@/lib/utils";

/** The design's .label: 13px, grey, sitting just above its field. */
const Label = React.forwardRef<HTMLLabelElement, React.LabelHTMLAttributes<HTMLLabelElement>>(
  ({ className, ...props }, ref) => (
    <label
      ref={ref}
      className={cn("block text-[13px] leading-none text-[var(--text-muted)]", className)}
      {...props}
    />
  ),
);
Label.displayName = "Label";

export { Label };
