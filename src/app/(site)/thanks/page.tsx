import type { Metadata } from "next";
import Link from "next/link";
import { OpenConsole } from "@/components/site/open-console";
import { SiteFooter, SiteHeader } from "@/components/site/frame";
import { buttonStyle } from "@/components/ui/button";
import { RefreshWhile } from "@/components/ui/refresh";
import { Track } from "@/components/ui/track";
import { FIRM } from "@/lib/business";
import { replyWindow } from "@/lib/email/templates";
import { crmLabel } from "@/lib/crm/label";
import { leadByToken } from "@/lib/leads/public";
import { recordOf, type Lead } from "@/lib/leads/queries";
import { buildTrack, forSender } from "@/lib/leads/track";

export const metadata: Metadata = {
  title: "We got your request",
  robots: { index: false, follow: false },
};

export default async function Thanks({
  searchParams,
}: {
  searchParams: Promise<{ r?: string | string[] }>;
}) {
  const { r } = await searchParams;
  const lead = await leadByToken(r);
  return (
    <>
      <div className="on-navy bg-ink text-white">
        <SiteHeader />
        <main className="mx-auto min-h-[62vh] max-w-[1440px] px-4 pt-10 pb-20 sm:px-8 lg:pt-16 xl:px-16">
          {lead ? (
            <div className="grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
              <div>
                <p className="text-[19px]">Your request number</p>
                <h1 className="mt-1 text-[clamp(46px,14vw,104px)] whitespace-nowrap">
                  {lead.reference}
                </h1>
                <ol className="border-orange mt-8 max-w-[640px] border-t-4 pt-5 text-[19px] leading-normal">
                  <li>We’ve written you an email with this number and our prices.</li>
                  <li className="mt-3">
                    Kari reads your request and replies {replyWindow(new Date())}.
                  </li>
                  <li className="mt-3">
                    If it’s urgent, call {FIRM.phone}, Monday to Friday, 7&nbsp;am to 5&nbsp;pm.
                  </li>
                </ol>
                <div className="mt-9 flex flex-wrap items-center gap-4">
                  <Link href={`/outbox/${lead.public_token}`} className={onNavy}>
                    See the email we just wrote
                  </Link>
                </div>
                <p className="mt-6 max-w-[56ch] text-[17px]">
                  This demo shows its emails here instead of sending them. Everything you typed is
                  deleted within a day or so.
                </p>
              </div>
              <Behind lead={lead} />
            </div>
          ) : (
            <>
              <h1 className="text-[clamp(43px,8vw,80px)]">We can’t find that request</h1>
              <p className="mt-5 max-w-[56ch] text-[19px]">
                Requests in this demo are deleted every night. You can send a new one in two
                minutes.
              </p>
              <Link href="/#quote" className={`${buttonStyle("main", "lg")} mt-8`}>
                Request a quote
              </Link>
            </>
          )}
        </main>
      </div>
      <SiteFooter />
    </>
  );
}

const isSlow = (since: Date) => Date.now() - since.getTime() > 3 * 60_000;
const onNavy = `${buttonStyle("outline", "lg")}`;

/** What the owner's side does with it, while it happens. */
async function Behind({ lead }: { lead: Lead }) {
  const record = await recordOf(lead);
  const slow = record.running && isSlow(lead.created_at);
  return (
    <section className="text-ink self-start rounded-xl bg-white p-6 sm:p-7">
      <h2 className="text-[30px]">
        {record.running ? "Working on it now" : "What happened to it"}
      </h2>
      <p className="text-soft mt-1 mb-6 text-base">
        On a real site the customer never sees this. It’s here because this is a demo.
      </p>
      {slow && (
        <p role="status" className="border-ink mb-6 border-l-4 pl-3.5 text-base font-semibold">
          This takes longer than usual. Your request is saved, and the steps go on by themselves.
        </p>
      )}
      <Track points={forSender(buildTrack(record, crmLabel()))} across={false} />
      <OpenConsole
        request={lead.public_token}
        className={`${buttonStyle("main", "lg")} mt-7 w-full`}
      >
        See it from the owner’s side
      </OpenConsole>
      <RefreshWhile active={record.running} />
    </section>
  );
}
