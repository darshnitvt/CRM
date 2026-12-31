import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/*
  Fully rounded, at least 44px high, 600 weight - the design's .btn, including
  its .theme layer. Every size keeps the 44px floor on purpose: the design uses
  one button height everywhere, and anything shorter is below the touch target
  a phone needs.
*/
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[var(--black)] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-[var(--red)] text-[var(--surface)] border border-[var(--red)] hover:bg-[var(--red-hover)] hover:border-[var(--red-hover)]",
        secondary:
          "bg-[var(--ground-grey)] text-[var(--black)] border border-[var(--ground-grey)] hover:bg-[var(--block-grey)] hover:border-[var(--block-grey)]",
        outline:
          "bg-[var(--surface)] text-[var(--black)] border border-[var(--black)] hover:bg-[var(--hour-lines-ground)]",
        ghost:
          "text-[var(--black)] border border-transparent hover:bg-[var(--hour-lines-ground)]",
        destructive:
          "bg-[var(--red-dark)] text-[var(--surface)] border border-[var(--red-dark)] hover:bg-[var(--link-hover)] hover:border-[var(--link-hover)]",
        link: "text-[var(--red-hover)] underline-offset-4 hover:underline hover:text-[var(--link-hover)]",
      },
      size: {
        default: "min-h-11 px-5 text-[15px]",
        sm: "min-h-11 px-4 text-sm",
        lg: "min-h-12 px-7 text-[15px]",
        icon: "size-11",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  /** Render the single child instead of a <button>, keeping the button styling. */
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild, children, ...props }, ref) => {
    const classes = cn(buttonVariants({ variant, size, className }));

    if (asChild && React.isValidElement(children)) {
      const child = children as React.ReactElement<{ className?: string }>;
      return React.cloneElement(child, {
        className: cn(classes, child.props.className),
        ...props,
      } as Partial<typeof child.props>);
    }

    return (
      <button ref={ref} className={classes} {...props}>
        {children}
      </button>
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
