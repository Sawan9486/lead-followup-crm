"use client";

import { Inbox, List, Mail, OctagonAlert } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const PLACES = [
  { href: "/dashboard", name: "Call list", short: "Call list", icon: List },
  { href: "/dashboard/stopped", name: "Stopped steps", short: "Stopped", icon: OctagonAlert },
  { href: "/dashboard/emails", name: "Emails", short: "Emails", icon: Mail },
  { href: "/dashboard/leads", name: "All leads", short: "All leads", icon: Inbox },
];

/** The four places: across the top on a wide screen, a bar at the bottom on a phone. */
export function ConsoleNav({ stopped, bar = false }: { stopped: number; bar?: boolean }) {
  const path = usePathname();
  const here = (href: string) =>
    // An opened lead belongs to the call list, where its way back leads.
    href === "/dashboard"
      ? path === href || path.startsWith("/dashboard/leads/")
      : href === "/dashboard/leads"
        ? path === href
        : path.startsWith(href);
  return (
    <nav
      aria-label="Console"
      className={
        bar
          ? "border-line fixed inset-x-0 bottom-0 z-30 grid h-16 grid-cols-4 border-t bg-white md:hidden"
          : "hidden self-stretch md:flex"
      }
    >
      {PLACES.map(({ href, name, short, icon: Icon }) => {
        const count = href.endsWith("stopped") && stopped > 0 && (
          <span
            className={cn(
              "bg-red rounded-sm px-1.5 text-sm font-bold text-white",
              bar && "absolute top-1 left-[calc(50%+8px)] leading-[18px]",
            )}
          >
            {stopped}
          </span>
        );
        return (
          <Link
            key={href}
            href={href}
            aria-current={here(href) ? "page" : undefined}
            className={cn(
              "relative flex items-center no-underline",
              bar
                ? "flex-col justify-center gap-1 border-t-4 text-sm"
                : "gap-2 border-y-4 border-t-transparent px-3.5",
              here(href)
                ? cn("font-bold", bar ? "border-t-orange" : "border-b-orange")
                : "border-transparent font-medium",
            )}
          >
            {bar && <Icon aria-hidden className="size-5" />}
            {bar ? short : name}
            {count}
          </Link>
        );
      })}
    </nav>
  );
}
