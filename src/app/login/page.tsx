import type { Metadata } from "next";
import { OpenConsole } from "@/components/site/open-console";
import { SiteFooter, SiteHeader } from "@/components/site/frame";
import { buttonStyle } from "@/components/ui/button";
import { LinkForm } from "./link-form";

export const metadata: Metadata = {
  title: "The owner’s side",
  robots: { index: false, follow: false },
};

const PROBLEMS: Record<string, string> = {
  day: "A lot of people opened the demo today. It opens again tomorrow.",
  hour: "The demo was opened many times from your network. Try again in an hour.",
  down: "The demo doesn’t open right now. Please try again a little later.",
  old: "That link is used up or too old. Ask for a new one below.",
};

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { full, link } = await searchParams;
  const key = String(full ?? link ?? "");
  const problem = Object.hasOwn(PROBLEMS, key) ? PROBLEMS[key] : undefined;
  return (
    <>
      <div className="on-navy bg-ink text-white">
        <SiteHeader />
        <main className="mx-auto grid max-w-[1440px] gap-x-16 gap-y-12 px-4 pt-8 pb-16 sm:px-8 lg:min-h-[62vh] lg:grid-cols-[minmax(0,1fr)_480px] lg:pt-14 xl:px-16">
          <div>
            <h1 className="max-w-[14ch] text-[clamp(43px,8vw,88px)]">
              See who the owner calls first
            </h1>
            {problem && (
              <p
                role="alert"
                className="border-orange mt-6 max-w-[56ch] border-l-4 pl-4 text-[19px] font-semibold"
              >
                {problem}
              </p>
            )}
            <p className="mt-6 max-w-[52ch] text-[19px] leading-normal">
              Requests from the form are scored, saved to the CRM and answered with a draft. You get
              your own copy with sample leads. Approve a reply, change one, or run a stopped step
              again. Nobody else sees what you do.
            </p>
            <OpenConsole className={`${buttonStyle("main", "lg")} mt-8`}>Open the demo</OpenConsole>
            <p className="mt-5 max-w-[52ch] text-[17px]">
              No account needed. Your copy is deleted within a day or so.
            </p>
          </div>
          <section className="text-ink self-start rounded-xl bg-white p-6 text-base sm:p-8">
            <h2 className="mb-1 text-[30px]">Owner sign-in</h2>
            <p className="text-soft mb-5">
              For the person who runs this site. You get a link by email.
            </p>
            <LinkForm />
          </section>
        </main>
      </div>
      <SiteFooter />
    </>
  );
}
