import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

type Look = "main" | "dark" | "outline" | "plain";

const LOOKS: Record<Look, string> = {
  // The one main action of a screen. Nothing else is filled with orange.
  main: "bg-orange border-orange text-ink hover:border-ink",
  dark: "bg-ink border-ink text-white hover:bg-soft hover:border-soft",
  outline: "bg-white border-ink text-ink hover:bg-cool",
  plain:
    "border-transparent bg-transparent text-current underline underline-offset-3 hover:decoration-2",
};
const SIZES = { md: "min-h-[46px] text-[15px]", lg: "min-h-14 text-[18px] font-bold" };

export function buttonStyle(look: Look = "outline", size: keyof typeof SIZES = "md") {
  return cn(
    "inline-flex items-center justify-center gap-2.5 rounded-md border-[1.5px] font-semibold leading-tight no-underline transition-colors",
    "disabled:cursor-not-allowed disabled:opacity-60 active:translate-y-px",
    SIZES[size],
    look === "plain" ? "px-1" : size === "lg" ? "px-6" : "px-4.5",
    LOOKS[look],
  );
}

export function Button({
  look,
  size,
  busy,
  busyLabel,
  className,
  children,
  ...rest
}: ComponentProps<"button"> & {
  look?: Look;
  size?: keyof typeof SIZES;
  busy?: boolean;
  busyLabel?: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-busy={busy || undefined}
      disabled={busy || rest.disabled}
      className={cn(buttonStyle(look, size), className)}
      {...rest}
    >
      {busy && busyLabel ? busyLabel : children}
    </button>
  );
}
