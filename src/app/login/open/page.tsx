import type { Metadata } from "next";
import { SiteHeader } from "@/components/site/frame";
import { buttonStyle } from "@/components/ui/button";
import { openLink } from "../actions";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** A button, not an instant sign-in: mail programs open links to check them and would use it up. */
export default async function OpenLink({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  return (
    <div className="on-navy bg-ink min-h-dvh text-white">
      <SiteHeader />
      <main className="px-4 pt-14 pb-20 sm:px-8 lg:pt-24 xl:px-16">
        <h1 className="text-[clamp(43px,8vw,88px)]">Welcome back, Kari</h1>
        <form action={openLink} className="mt-8">
          <input type="hidden" name="token" value={typeof token === "string" ? token : ""} />
          <button type="submit" className={buttonStyle("main", "lg")}>
            Open the console
          </button>
        </form>
      </main>
    </div>
  );
}
