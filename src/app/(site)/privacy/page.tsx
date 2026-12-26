import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/site/frame";
import { isLive } from "@/lib/ai/mode";
import { crmLabel } from "@/lib/crm/label";
import { connection } from "next/server";

export const metadata: Metadata = { title: "Privacy" };

export default async function Privacy() {
  await connection();
  const crm = crmLabel();
  const rows = [
    [
      "Your project, ZIP code, budget and message",
      "To see if the job suits us and to answer you",
      `Our database and ${crm}`,
    ],
    ["Your name, email address and phone number", "To answer you", `Our database and ${crm}`],
    [
      "A scrambled form of your internet address",
      "To stop one address sending hundreds of requests",
      "The counter, for a day",
    ],
    [
      "A random number in a cookie",
      "To keep your demo apart from everybody else’s",
      "Your browser, for two days",
    ],
  ];
  return (
    <>
      <div className="on-navy bg-ink text-white">
        <SiteHeader />
      </div>
      <main className="px-4 py-12 text-[18px] leading-relaxed sm:px-8 lg:py-20 xl:px-16">
        <div className="mx-auto max-w-[820px] [&_h2]:mt-12 [&_h2]:mb-3 [&_h2]:text-[32px] [&_p+p]:mt-4">
          <h1 className="mb-6 text-[clamp(43px,8vw,72px)]">Privacy</h1>
          <p>
            This is a demo of a renovation firm that doesn’t exist. The form accepts only made-up
            addresses that end in example.com, so please don’t type anything real.
          </p>
          <h2>What we keep, and why</h2>
          <ul>
            {rows.map(([what, why, where]) => (
              <li key={what} className="border-line border-t py-4">
                <strong className="block">{what}</strong>
                {why}. <span className="text-soft">Kept in: {where}.</span>
              </li>
            ))}
          </ul>
          <h2>Who can see it</h2>
          <p>
            You, in your own copy of the demo, and the person who runs this demo. No other visitor
            sees what you typed.
          </p>
          <h2>When it goes away</h2>
          <p>
            A nightly clean-up deletes your requests here and in {crm}, together with your copy of
            the demo. If you’re using it at that moment, the next night’s clean-up does.
          </p>
          <h2>Who reads your request</h2>
          <p>
            {isLive()
              ? "Anthropic’s Claude reads the request to sort it and to draft a reply. A person decides what is sent."
              : "In this demo the scores and drafts are prepared samples, and your request isn’t sent to any AI service. In the live version Anthropic’s Claude reads it to sort it and to draft a reply. A person decides what is sent."}
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
