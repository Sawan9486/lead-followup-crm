"use client";

import { Children, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

const BAR = 64;
const BUTTON = 60;
const PHONE = "(max-width: 759px)";

/**
 * A list that ends at a whole row on a phone: what doesn't fit above the bar waits behind a button
 * that says how many there are. On a wide screen, and without scripts, it is simply all there.
 */
export function FitList({
  children,
  what,
  after,
  className,
}: {
  children: ReactNode;
  what: string;
  /** Shown under the whole list, so nothing looks out from behind the bar before that. */
  after?: ReactNode;
  className?: string;
}) {
  const list = useRef<HTMLOListElement>(null);
  const [shown, setShown] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const total = Children.count(children);

  // After every render, because a refresh from the server can bring other rows.
  useLayoutEffect(() => {
    const measure = () => {
      const rows = [...(list.current?.children ?? [])] as HTMLElement[];
      for (const row of rows) row.hidden = false;
      let fits: number | null = null;
      if (!open && matchMedia(PHONE).matches) {
        const room = window.innerHeight - BAR;
        const ends = rows.map((row) => row.getBoundingClientRect().bottom + window.scrollY);
        if ((ends.at(-1) ?? 0) > room)
          fits = Math.max(1, ends.filter((end) => end <= room - BUTTON).length);
      }
      if (fits !== null) for (const row of rows.slice(fits)) row.hidden = true;
      setShown(fits);
    };
    measure();
    let gone = false;
    void document.fonts.ready.then(() => !gone && measure());
    window.addEventListener("resize", measure);
    return () => {
      gone = true;
      window.removeEventListener("resize", measure);
    };
  });

  return (
    <>
      <ol ref={list} className={cn("[&>[hidden]]:hidden!", className)}>
        {children}
      </ol>
      {shown === null && after}
      {shown !== null && (
        <button
          type="button"
          className="border-line h-[60px] w-full border-t bg-white font-semibold underline underline-offset-3"
          onClick={() => setOpen(true)}
        >
          Show {total - shown} more {what}
        </button>
      )}
    </>
  );
}
