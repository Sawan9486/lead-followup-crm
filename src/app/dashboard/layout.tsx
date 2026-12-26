import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ConsoleNav } from "@/components/console/nav";
import { buttonStyle } from "@/components/ui/button";
import { isLive } from "@/lib/ai/mode";
import { requirePerson } from "@/lib/auth";
import { FIRM } from "@/lib/business";
import { stoppedCount } from "@/lib/leads/queries";
import { signOut } from "./actions";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function Console({ children }: { children: ReactNode }) {
  const person = await requirePerson();
  const stopped = await stoppedCount(person);
  return (
    <div className="bg-cool flex min-h-dvh flex-col pb-16 text-[15px] md:pb-0">
      <header className="border-line flex min-h-14 items-center gap-4 border-b bg-white px-4 sm:px-6 md:min-h-[60px] md:gap-7">
        <Link
          href="/"
          className="sign py-2 text-[20px] whitespace-nowrap no-underline md:text-[22px]"
        >
          {FIRM.short}
        </Link>
        <ConsoleNav stopped={stopped} />
        <div className="text-soft ml-auto flex items-center gap-3 text-right text-sm">
          {isLive() ? "Live answers" : "Demo mode: sample answers"}
          {person.role === "owner" && (
            <form action={signOut}>
              <button type="submit" className={`${buttonStyle("plain")} text-ink`}>
                Sign out
              </button>
            </form>
          )}
        </div>
      </header>
      <main className="flex flex-1 flex-col">{children}</main>
      <ConsoleNav stopped={stopped} bar />
    </div>
  );
}
