import type { ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const badge = cva("inline-flex items-center gap-1 whitespace-nowrap rounded-full font-semibold", {
  variants: {
    tone: {
      neutral: "bg-ob-sunken text-ob-muted",
      primary: "bg-ob-primary-soft text-ob-ink",
      brand: "bg-ob-brand-soft text-ob-brand-ink",
      success: "bg-ob-success-soft text-ob-success",
      warn: "bg-ob-warn-soft text-ob-warn",
      // Its own icon hides when the caller passes one
      danger: "bg-ob-danger-soft text-ob-danger [&:has(svg:not(.bw-auto-icon))_.bw-auto-icon]:hidden",
      dark: "bg-ob-dark text-ob-on-dark",
    },
    size: { sm: "px-2 py-0.5 text-[11.5px]", md: "px-2.5 py-1 text-xs" },
  },
  defaultVariants: { tone: "neutral", size: "md" },
});

export function Badge({ tone, size, className, children }: VariantProps<typeof badge> & { className?: string; children: ReactNode }) {
  return (
    <span className={cn(badge({ tone, size }), className)}>
      {/* Errors always carry an icon, so they never read as the brand red */}
      {tone === "danger" && <CircleAlert size={size === "sm" ? 11 : 12} className="bw-auto-icon shrink-0" aria-hidden="true" />}
      {children}
    </span>
  );
}
