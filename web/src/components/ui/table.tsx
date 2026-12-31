import * as React from "react";
import { cn } from "@/lib/utils";

/*
  The design's .table. 14px rows with tabular figures, a 13px grey head with no
  rule under it, a line above each row rather than below, and figures to the
  right - the first column is the name and stays left.

  A table too wide for its panel scrolls inside the panel, never the page.
*/
export function Table({ className, ...props }: React.HTMLAttributes<HTMLTableElement>) {
  return (
    <div className="w-full min-w-0 overflow-x-auto">
      <table
        className={cn(
          "w-full caption-bottom border-separate border-spacing-0 text-sm tabular-nums",
          className,
        )}
        {...props}
      />
    </div>
  );
}

export function THead({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={className} {...props} />;
}

export function TBody({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  // The hover lives here, not on TR: TR is used in the head too, and a head row
  // that lights up under the pointer looks like something you can click.
  return (
    <tbody
      className={cn("[&_tr:hover>*]:bg-[var(--row-hover)]", className)}
      {...props}
    />
  );
}

export function TFoot({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <tfoot
      className={cn("[&_td]:bg-[var(--surface-total)] [&_td]:font-semibold", className)}
      {...props}
    />
  );
}

export function TR({ className, ...props }: React.HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr className={cn("transition-colors", className)} {...props} />
  );
}

export function TH({ className, scope, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  /*
    scope="row" marks the cell that names its row - the hotel, the employee, the
    day. It sits in the body, so it takes the body's size and ink; only a column
    head gets the small grey look. Without this every screen has to undo the
    head styling by hand.
  */
  const rowHeader = scope === "row";
  return (
    <th
      scope={scope}
      className={cn(
        "px-2.5 align-middle first:pl-6 first:text-left last:pr-6",
        rowHeader
          ? "border-t border-[var(--line-table)] py-3 text-left text-sm font-semibold text-[var(--black)]"
          : "py-2 text-right text-[13px] font-normal text-[var(--text-muted)]",
        className,
      )}
      {...props}
    />
  );
}

export function TD({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td
      className={cn(
        "border-t border-[var(--line-table)] px-2.5 py-3 text-right align-middle text-sm",
        "first:pl-6 first:text-left last:pr-6",
        className,
      )}
      {...props}
    />
  );
}
