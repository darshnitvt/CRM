import * as React from "react";
import { cn } from "@/lib/utils";
import { FIELD } from "./input";

/*
  The chevron is the design's own: an inline SVG in the background, so the
  control needs no extra element and no library.
*/
const CHEVRON =
  "appearance-none bg-no-repeat pr-10 " +
  "bg-[url('data:image/svg+xml,%3Csvg%20xmlns=%27http://www.w3.org/2000/svg%27%20width=%2716%27%20height=%2716%27%20fill=%27none%27%20stroke=%27%23141212%27%20stroke-width=%271.8%27%3E%3Cpath%20d=%27M4%206l4%204%204-4%27/%3E%3C/svg%3E')] " +
  "bg-[position:right_14px_center]";

const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <select ref={ref} className={cn(FIELD, CHEVRON, className)} {...props}>
    {children}
  </select>
));
Select.displayName = "Select";

export { Select };
