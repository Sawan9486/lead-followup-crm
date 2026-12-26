import Link from "next/link";
import { connection } from "next/server";
import { SiteHeader } from "@/components/site/frame";
import { buttonStyle } from "@/components/ui/button";

export default async function NotFound() {
  // Made for each visit, so that its scripts carry the mark of the page's policy.
  await connection();
  return (
    <div className="on-navy bg-ink min-h-dvh text-white">
      <SiteHeader />
      <main className="px-4 pt-14 pb-20 sm:px-8 lg:pt-24 xl:px-16">
        <h1 className="max-w-[18ch] text-[clamp(43px,10vw,110px)]">
          This door doesn’t lead anywhere
        </h1>
        <p className="mt-6 text-[19px]">The page has moved, or the address has a typo in it.</p>
        <Link href="/" className={`${buttonStyle("main", "lg")} mt-9`}>
          Back to the front door
        </Link>
      </main>
    </div>
  );
}
