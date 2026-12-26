import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "@/components/site/frame";
import { buttonStyle } from "@/components/ui/button";
import { Keep } from "@/components/ui/keep";
import { LetterFrame } from "@/components/ui/letter";
import { RefreshWhile } from "@/components/ui/refresh";
import { leadByToken, thankYouFor } from "@/lib/leads/public";

export const metadata: Metadata = {
  title: "The email we wrote you",
  robots: { index: false, follow: false },
};

export default async function PublicOutbox({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const lead = await leadByToken(token);
  if (!lead) notFound();
  const mail = await thankYouFor(lead.id);
  return (
    <>
      <div className="on-navy bg-ink text-white">
        <SiteHeader />
      </div>
      <main className="bg-cool px-4 py-12 sm:px-8 lg:py-16 xl:px-16">
        <div className="mx-auto max-w-[760px]">
          <h1 className="text-[clamp(38px,7vw,60px)]">The email we wrote you</h1>
          <p className="text-soft mt-3 text-[18px]">
            This demo shows its emails here instead of sending them.
          </p>
          {mail ? (
            <div className="border-line mt-7 overflow-hidden rounded-lg border bg-white">
              <dl className="border-line grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 border-b px-6 py-4 text-base">
                <dt className="text-soft">To</dt>
                <dd className="wrap-anywhere">{mail.to}</dd>
                <dt className="text-soft">Subject</dt>
                <dd className="font-bold wrap-anywhere">
                  <Keep>{mail.subject}</Keep>
                </dd>
              </dl>
              <LetterFrame html={mail.html} text={mail.text} title={mail.subject} />
            </div>
          ) : (
            <div
              role="status"
              className="border-line mt-7 rounded-lg border bg-white p-6 text-[17px]"
            >
              It’s being written. This page shows it as soon as it’s ready.
            </div>
          )}
          <RefreshWhile active={!mail} />
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href={`/thanks?r=${encodeURIComponent(token)}`} className={buttonStyle()}>
              Back to your request
            </Link>
            <Link href="/#prices" className={buttonStyle("plain")}>
              See our prices
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
