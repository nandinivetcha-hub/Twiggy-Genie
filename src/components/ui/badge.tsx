import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-tight transition-colors",
  {
    variants: {
      variant: {
        default: "bg-forest-100 text-forest-800",
        veg: "bg-emerald-50 text-emerald-800 border border-emerald-200",
        jain: "bg-amber-50 text-amber-800 border border-amber-200",
        egg: "bg-yellow-50 text-yellow-800 border border-yellow-300",
        nonveg: "bg-rose-50 text-rose-800 border border-rose-200",
        spice: "bg-saffron-50 text-saffron-700 border border-saffron-200",
        danger: "bg-red-50 text-red-700 border border-red-200",
        neutral: "bg-cream-200 text-forest-700 border border-cream-300",
        open: "bg-emerald-600 text-white",
        closed: "bg-stone-200 text-stone-600",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
