import * as React from "react";
import { cn } from "@/lib/utils";

/*
  The design's .panel: 28px corners, a 1px line, no shadow. Most panels are
  white; `tone` gives the three the design also uses - grey for information,
  pale red for something that needs an answer, black for a main figure card.
*/
const TONE = {
  surface: "bg-[var(--surface)] border-[var(--line)] text-[var(--black)]",
  grey: "bg-[var(--block-grey)] border-[var(--block-grey)] text-[var(--black)]",
  attention: "bg-[var(--red-soft)] border-[var(--red-soft)] text-[var(--black)]",
  dark: "bg-[var(--black)] border-[var(--black)] text-[var(--surface)]",
} as const;

export type CardTone = keyof typeof TONE;

export function Card({
  className,
  tone = "surface",
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { tone?: CardTone }) {
  return (
    <div
      className={cn("rounded-[28px] border min-w-0", TONE[tone], className)}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1.5 p-[22px]", className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={cn(
        "font-display text-[18px] font-semibold leading-tight tracking-[-0.01em]",
        className,
      )}
      {...props}
    />
  );
}

export function CardDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-[13px] text-[var(--text-muted)]", className)} {...props} />;
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-[22px] pt-0", className)} {...props} />;
}

export function CardFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex items-center p-[22px] pt-0", className)} {...props} />;
}
