import Link from "next/link";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "subtle" | "success";
type Size = "sm" | "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium tracking-[-0.01em] transition-[background-color,border-color,color,box-shadow,transform] duration-150 select-none outline-none focus-visible:ring-4 focus-visible:ring-ink/10 active:scale-[0.98] disabled:pointer-events-none";

const variants: Record<Variant, string> = {
  primary: "bg-ink text-white hover:bg-black shadow-[0_1px_2px_rgb(0_0_0/0.2)]",
  secondary: "bg-surface text-ink border border-line-strong hover:border-ink/40 hover:bg-white",
  ghost: "text-ink-2 hover:bg-black/[0.05]",
  subtle: "bg-black/[0.05] text-ink hover:bg-black/[0.08]",
  danger: "text-bad border border-bad/25 bg-surface hover:bg-bad-soft",
  success: "bg-ok text-white hover:brightness-95 shadow-[0_1px_2px_rgb(0_0_0/0.2)]",
};

const sizes: Record<Size, string> = {
  sm: "h-8 px-3.5 text-[13px]",
  md: "h-10 px-5 text-sm",
  lg: "h-12 px-7 text-[15px]",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

type Common = { variant?: Variant; size?: Size };

export function Button({ variant, size, className, type = "button", ...props }: React.ComponentProps<"button"> & Common) {
  return <button type={type} className={buttonClass(variant, size, className)} {...props} />;
}

export function ButtonLink({ variant, size, className, ...props }: React.ComponentProps<typeof Link> & Common) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}
