import { ArrowLeft, Phone, RotateCw } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { runStep } from "@/app/dashboard/actions";
import { ActButton } from "@/components/console/act";
import {
  firstName,
  jobLine,
  Reply,
  Said,
  ScoreParts,
  stepNames,
  StoppedNote,
  telOf,
} from "@/components/console/work";
import { BandMark } from "@/components/ui/band";
import { buttonStyle } from "@/components/ui/button";
import { Keep } from "@/components/ui/keep";
import { RefreshWhile } from "@/components/ui/refresh";
import { Track } from "@/components/ui/track";
import { requirePerson } from "@/lib/auth";
import {
  BUDGETS,
  CONTACTS,
  TIMELINES,
  type Budget,
  type Contact,
  type Timeline,
} from "@/lib/business";
import { crmLabel } from "@/lib/crm/label";
import { getCrm } from "@/lib/crm";
import type { StepName } from "@/lib/db/schema";
import { leadDetail } from "@/lib/leads/queries";
import { buildTrack } from "@/lib/leads/track";

export const metadata: Metadata = { title: "Lead" };

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const [person, { id }] = await Promise.all([requirePerson(), params]);
  const detail = await leadDetail(person, id);
  if (!detail) notFound();
  const { lead, score, stopped, link, running, steps } = detail;
  const crm = crmLabel();
  const name = firstName(lead.name);
  const robot = lead.spam_reason === "honeypot" || lead.spam_reason === "fill_time";
  const callFirst = lead.next_step?.startsWith("Call") || lead.next_step === "call_today";
  // Orange is for one thing: a stopped step, then the call, then the reply.
  const main = stopped.length > 0 ? "stopped" : callFirst && lead.phone ? "call" : "reply";
  const dealUrl = person.role === "owner" && link?.deal_id ? getCrm().dealUrl(link.deal_id) : null;
  const again = (["ack_email", "score", "crm_sync", "notify_owner"] as StepName[]).filter(
    (step) =>
      !stopped.some((entry) => entry.step === step) &&
      steps.some((row) => row.step === step && row.status === "succeeded"),
  );
  const heading = "mb-3 text-[26px]";

  return (
    <article>
      <div className="px-4 pt-4 sm:px-6 xl:px-10">
        <Link
          href="/dashboard"
          className="inline-flex min-h-11 items-center gap-2 font-semibold no-underline hover:underline"
        >
          <ArrowLeft aria-hidden className="size-5" />
          Call list
        </Link>
        <header className="flex flex-wrap items-end gap-x-7 gap-y-4 pt-1 pb-5">
          <div className="border-ink grid shrink-0 justify-items-center rounded-lg border-2 bg-white px-4 pt-2 pb-2">
            <span className="sign text-[52px]">{lead.score ?? "–"}</span>
            {lead.band ? (
              <BandMark band={lead.band} />
            ) : (
              <span className="text-sm font-bold">No score</span>
            )}
          </div>
          <div className="min-w-0 flex-1 basis-[230px]">
            <h1 data-data className="text-[clamp(34px,9vw,52px)] wrap-anywhere">
              {lead.name}
            </h1>
            <p className="mt-1.5 text-base">{jobLine(lead)}</p>
            <p className="text-soft">Request {lead.reference}</p>
          </div>
          {lead.phone && (
            <a
              href={telOf(lead.phone)}
              className={`${buttonStyle(main === "call" ? "main" : "outline", "lg")} w-full sm:w-auto`}
            >
              <Phone aria-hidden className="size-5" />
              {lead.phone}
            </a>
          )}
        </header>
      </div>

      <div className="border-ink border-y-2 bg-white px-4 py-6 sm:px-6 xl:px-10">
        <h2 className="sr-only">Step by step</h2>
        <Track points={buildTrack(detail, crm)} />
      </div>

      <div className="grid gap-x-12 gap-y-9 px-4 py-7 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,560px)] xl:px-10">
        <div className="grid content-start gap-5 lg:order-2">
          {stopped.map((entry) => (
            <StoppedNote
              key={entry.id}
              stopped={entry}
              person={person}
              crm={crm}
              main={main === "stopped"}
              running={running}
            />
          ))}
          <section>
            <Reply detail={detail} main={main === "reply"} person={person} />
          </section>
        </div>

        <div className="grid content-start gap-8">
          {score && (
            <section>
              <h2 className={heading}>Why {score.score} points</h2>
              <ScoreParts score={score} />
            </section>
          )}
          {robot && (
            <section>
              <h2 className={heading}>Why it’s spam</h2>
              <p className="text-base">
                {lead.spam_reason === "honeypot"
                  ? "A field that people can’t see was filled in."
                  : "The form was sent faster than anybody can type."}{" "}
                It was never read or scored.
              </p>
            </section>
          )}
          <section>
            <h2 className={heading}>What {name} wrote</h2>
            <Said lead={lead} />
            <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-1.5 text-base [&_dt]:text-soft">
              <dt>Budget</dt>
              <dd>{BUDGETS[lead.budget as Budget]}</dd>
              <dt>When</dt>
              <dd>{TIMELINES[lead.timeline as Timeline]}</dd>
              <dt>Best way</dt>
              <dd>{CONTACTS[lead.preferred_contact as Contact]}</dd>
              <dt>Email</dt>
              <dd className="wrap-anywhere">{lead.email}</dd>
              <dt>ZIP code</dt>
              <dd>{lead.zip}</dd>
              {link && (
                <>
                  <dt>{crm}</dt>
                  <dd>
                    {dealUrl ? (
                      <a href={dealUrl} target="_blank" rel="noreferrer">
                        Open the deal
                      </a>
                    ) : (
                      `Deal ${link.deal_id}`
                    )}
                  </dd>
                </>
              )}
            </dl>
          </section>
          {again.length > 0 && !running && !robot && (
            <section>
              <h2 className={heading}>Run a step again</h2>
              <p className="mb-3 text-base">
                <Keep>Safe to press: no second contact, deal or thank-you email.</Keep>
              </p>
              <div className="flex flex-wrap gap-2.5">
                {again.map((step) => (
                  <ActButton
                    key={step}
                    act={runStep}
                    fields={{ leadId: lead.id, step }}
                    busyLabel="Starting"
                  >
                    <RotateCw aria-hidden className="size-4.5" />
                    {stepNames(crm)[step]}
                  </ActButton>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
      <RefreshWhile active={running} />
    </article>
  );
}
