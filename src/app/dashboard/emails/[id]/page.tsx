import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonStyle } from "@/components/ui/button";
import { Keep } from "@/components/ui/keep";
import { LetterFrame } from "@/components/ui/letter";
import { requirePerson } from "@/lib/auth";
import { KINDS, oneEmail } from "@/lib/leads/queries";
import { when } from "@/lib/when";

export const metadata: Metadata = { title: "Email" };

export default async function Email({ params }: { params: Promise<{ id: string }> }) {
  const [person, { id }] = await Promise.all([requirePerson(), params]);
  const found = await oneEmail(person, id);
  if (!found) notFound();
  const { email, lead } = found;
  return (
    <div className="mx-auto w-full max-w-[800px] px-4 pt-4 pb-10 sm:px-6">
      <Link
        href="/dashboard/emails"
        className="inline-flex min-h-11 items-center gap-2 font-semibold no-underline hover:underline"
      >
        <ArrowLeft aria-hidden className="size-5" />
        Emails
      </Link>
      <h1 data-data className="mt-1 text-[clamp(30px,7vw,42px)] wrap-anywhere">
        <Keep>{email.subject}</Keep>
      </h1>
      <p className="mt-2 text-base">
        {email.delivered ? "Sent to your inbox." : "Kept here, not sent."}
      </p>
      <div className="border-line mt-5 overflow-hidden rounded-lg border bg-white">
        <dl className="border-line [&_dt]:text-soft grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 border-b px-6 py-4 text-base">
          <dt>Kind</dt>
          <dd>{KINDS[email.kind]}</dd>
          <dt>To</dt>
          <dd className="wrap-anywhere">
            {email.kind === "owner_alert" ? "You" : email.intended_to}
          </dd>
          <dt>Written</dt>
          <dd>{when(email.created_at)}</dd>
        </dl>
        <LetterFrame html={email.html} text={email.text_body} title={email.subject} />
      </div>
      <Link href={`/dashboard/leads/${lead.id}`} className={`${buttonStyle()} mt-6`}>
        Open the lead
      </Link>
    </div>
  );
}
