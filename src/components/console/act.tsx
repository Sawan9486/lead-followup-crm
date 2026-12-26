"use client";

import { LoaderCircle } from "lucide-react";
import { useActionState, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { Done } from "@/lib/leads/work";

export type Act = (before: Done | null, form: FormData) => Promise<Done>;

/** One button that does one thing, and says so when it didn't work. */
export function ActButton({
  act,
  fields,
  busyLabel,
  className,
  children,
  ...look
}: {
  act: Act;
  fields: Record<string, string>;
  busyLabel: string;
  className?: string;
  children: ReactNode;
} & Pick<ComponentProps<typeof Button>, "look" | "size">) {
  const [result, send, busy] = useActionState(act, null);
  return (
    <form action={send} className={cn("grid justify-items-start gap-2", className)}>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Button type="submit" busy={busy} busyLabel={<Busy>{busyLabel}</Busy>} {...look}>
        {children}
      </Button>
      {result && !result.ok && (
        <p role="alert" className="text-red text-[15px] font-semibold">
          {result.message}
        </p>
      )}
    </form>
  );
}

export function Busy({ children }: { children: ReactNode }) {
  return (
    <>
      <LoaderCircle aria-hidden className="size-5 animate-spin" />
      {children}
    </>
  );
}
