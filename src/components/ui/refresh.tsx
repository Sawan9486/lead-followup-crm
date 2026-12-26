"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Often in the first minute, then now and then, and after ten minutes not at all. */
const pause = (waitedMs: number) => (waitedMs < 60_000 ? 2000 : waitedMs < 600_000 ? 15_000 : null);

/**
 * Asks the server for the page again while something on it is still being worked on. A page that
 * was left open doesn't go on asking for hours.
 */
export function RefreshWhile({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const start = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      const ms = pause(Date.now() - start);
      if (ms === null) return;
      timer = setTimeout(() => {
        if (document.visibilityState === "visible") router.refresh();
        next();
      }, ms);
    };
    next();
    return () => clearTimeout(timer);
  }, [active, router]);
  return null;
}
