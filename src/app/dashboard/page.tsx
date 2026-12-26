import { Check, Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { FitList } from "@/components/console/fit";
import { CallRow, isBusy } from "@/components/console/row";
import {
  firstName,
  jobLine,
  Reply,
  Said,
  StoppedNote,
  telOf,
  Why,
} from "@/components/console/work";
import { buttonStyle } from "@/components/ui/button";
import { RefreshWhile } from "@/components/ui/refresh";
import { Notice } from "@/components/ui/state";
import { Track } from "@/components/ui/track";
import { PART_NAMES } from "@/lib/ai/schemas";
import { requirePerson } from "@/lib/auth";
import { crmLabel } from "@/lib/crm/label";
import { callList, leadDetail } from "@/lib/leads/queries";
import { buildTrack } from "@/lib/leads/track";
import type { Person } from "@/lib/people";
import { weekdayClock } from "@/lib/when";

export const metadata: Metadata = { title: "Call list" };

export default async function CallList({
  searchParams,
}: {
  searchParams: Promise<{ lead?: string | string[] }>;
}) {
  const person = await requirePerson();
  const [rows, { lead: wanted }] = await Promise.all([callList(person), searchParams]);
  if (rows.length === 0)
    return (
      <div className="mx-auto w-full max-w-[760px] px-4 py-10 sm:px-6">
        <h1 className="mb-5 text-[40px]">Nobody is waiting</h1>
        <Notice title="Your list is clear">
          <p>New requests show up here by themselves, the best ones first.</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/dashboard/leads" className={buttonStyle()}>
              See all leads
            </Link>
            {person.role === "demo" && (
              <Link href="/login" className={buttonStyle()}>
                Add the sample leads
              </Link>
            )}
          </div>
        </Notice>
      </div>
    );

  const chosen = rows.find(({ lead }) => lead.id === wanted) ?? rows[0]!;
  const crm = crmLabel();
  const hot = rows.filter(({ lead }) => lead.band === "hot").length;
  return (
    <div className="flex-1 lg:grid lg:grid-cols-[minmax(380px,488px)_minmax(0,1fr)]">
      <section className="border-line bg-white lg:border-r">
        <header className="flex items-baseline justify-between gap-4 px-4 pt-3.5 pb-2.5 sm:px-6">
          <h1 className="text-[29px] whitespace-nowrap sm:text-[32px] lg:text-[34px]">
            {hot > 0 ? "Call these first" : "Waiting for you"}
          </h1>
          <p className="text-soft text-right text-sm">{weekdayClock(new Date())}</p>
        </header>
        <FitList what="leads">
          {rows.map((row, index) => (
            <li key={row.lead.id}>
              {index === hot && hot > 0 && (
                <p className="bg-cool border-line text-soft border-t px-4 py-1.5 text-sm font-semibold sm:px-6">
                  When the hot ones are done
                </p>
              )}
              <CallRow row={row} place={index + 1} selected={row === chosen} crm={crm} />
            </li>
          ))}
        </FitList>
      </section>
      <div className="hidden lg:block">
        <Beside person={person} leadId={chosen.lead.id} first={chosen === rows[0]} crm={crm} />
      </div>
      <RefreshWhile active={rows.some(isBusy)} />
    </div>
  );
}

/** The work on one lead, beside the list. */
async function Beside({
  person,
  leadId,
  first,
  crm,
}: {
  person: Person;
  leadId: string;
  first: boolean;
  crm: string;
}) {
  const detail = await leadDetail(person, leadId);
  if (!detail) return null;
  const { lead, score, stopped } = detail;
  const name = firstName(lead.name);
  const heading = "mt-6 mb-2 text-[24px]";
  return (
    <section
      aria-label={lead.name}
      className="grid grid-cols-[minmax(0,1fr)_240px] content-start gap-x-9 px-8 pt-6 pb-12 xl:px-11"
    >
      <header className="border-ink col-span-full flex items-end justify-between gap-6 border-b-2 pb-5">
        <div className="min-w-0">
          <h2 data-data className="text-[46px] wrap-anywhere xl:text-[52px]">
            {lead.name}
          </h2>
          <p className="mt-1.5 text-base">{jobLine(lead)}</p>
          <Link
            href={`/dashboard/leads/${lead.id}`}
            className="mt-1 inline-block py-1 font-semibold underline underline-offset-3"
          >
            Open the whole record
          </Link>
        </div>
        {lead.phone && (
          <a
            href={telOf(lead.phone)}
            className={`${buttonStyle(first ? "main" : "outline", "lg")} shrink-0`}
          >
            <Phone aria-hidden className="size-5" />
            {lead.phone}
          </a>
        )}
      </header>
      <div>
        {stopped.map((entry) => (
          <div key={entry.id} className="mt-5">
            <StoppedNote stopped={entry} person={person} crm={crm} running={detail.running} />
          </div>
        ))}
        {score?.parts && (
          <>
            <h3 className={heading}>
              {first ? `Why ${name} is first` : `Why ${name} has ${score.score}`}
            </h3>
            <ul className="grid gap-1.5 text-base">
              {PART_NAMES.map((part) => (
                <li key={part} className="flex gap-2.5">
                  <Check aria-hidden className="mt-0.5 size-5 shrink-0" />
                  <span>
                    <Why text={score.parts![part].why} />
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
        <h3 className={heading}>What {name} wrote</h3>
        <Said lead={lead} />
        <div className="mt-7">
          <Reply detail={detail} main={false} person={person} />
        </div>
      </div>
      <aside>
        <h3 className={`${heading} mb-4`}>Step by step</h3>
        <Track points={buildTrack(detail, crm)} across={false} />
      </aside>
    </section>
  );
}
