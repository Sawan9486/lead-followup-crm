import Link from "next/link";
import { CircleAlert, LoaderCircle, RotateCw } from "lucide-react";
import { runStep, dismiss, saysNotSpam } from "@/app/dashboard/actions";
import { MOST, PART_NAMES } from "@/lib/ai/schemas";
import { PROJECTS, type Project } from "@/lib/business";
import type { StepName } from "@/lib/db/schema";
import type { Detail, Lead, Stopped } from "@/lib/leads/queries";
import { stoppedWords } from "@/lib/leads/stopped-words";
import type { Person } from "@/lib/people";
import { ACTION_WORDS, FLAG_WORDS, PART_WORDS } from "@/lib/words";
import type { Action, RedFlag } from "@/lib/ai/schemas";
import { when } from "@/lib/when";
import { ActButton } from "./act";
import { Checks, Paragraphs, ReplyBox, WriteReply } from "./reply";

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
/** "Kitchen and 14 windows, Mar Lee" once it is scored, before that what was picked in the form. */
export const jobLine = (lead: Lead) =>
  [lead.job ?? PROJECTS[lead.project_type as Project], lead.place || lead.zip]
    .filter(Boolean)
    .join(", ");
export const telOf = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

/** `next_step` holds an action, or already the words of one. */
export const nextWords = (step: string | null): string | null =>
  step && Object.hasOwn(ACTION_WORDS, step) ? ACTION_WORDS[step as Action] : step;

export const stepNames = (crm: string): Record<StepName, string> => ({
  ack_email: "Thank-you email",
  score: "Score",
  crm_sync: `Save to ${crm}`,
  draft_reply: "Draft a reply",
  notify_owner: "Alert to you",
  send_reply: "Send the reply",
});

/** The first sentence stands out, the rest explains it. */
export function Why({ text }: { text: string }) {
  const [, first = text, rest = ""] = /^(.+?[.!?])\s+(.+)$/s.exec(text) ?? [];
  return (
    <>
      <strong>{first}</strong> {rest}
    </>
  );
}

export function ScoreParts({ score }: { score: NonNullable<Detail["score"]> }) {
  return (
    <>
      <p className="mb-2 text-base">{score.summary}</p>
      {score.parts && (
        <dl>
          {PART_NAMES.map((name) => {
            const { points, why } = score.parts![name];
            return (
              <div key={name} className="border-line border-b py-2.5 last:border-0">
                <dt className="flex justify-between text-base font-bold">
                  {PART_WORDS[name]}
                  <span>
                    {points} of {MOST[name]}
                  </span>
                </dt>
                <dd>
                  <span
                    aria-hidden
                    className="border-ink mt-1 mb-1.5 block h-2 rounded-[2px] border-[1.5px] bg-white"
                  >
                    <span
                      className="bg-ink block h-full"
                      style={{ width: `${(points / MOST[name]) * 100}%` }}
                    />
                  </span>
                  <span className="text-soft block text-[15px]">{why}</span>
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      {score.capped_by && score.sum !== score.score && (
        <p className="text-soft mt-1 text-[15px]">
          The parts add up to {score.sum}. It counts as {score.score} because of the note below.
        </p>
      )}
      {score.red_flags.length > 0 && (
        <ul className="mt-2 grid gap-1 text-[15px] font-semibold">
          {score.red_flags.map((flag) => (
            <li key={flag} className="flex gap-2">
              <CircleAlert aria-hidden className="mt-0.5 size-4.5 shrink-0" />
              {FLAG_WORDS[flag as RedFlag] ?? flag}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function Said({ lead }: { lead: Lead }) {
  return (
    <blockquote className="border-line border-l-4 pl-3.5 text-base leading-normal wrap-anywhere whitespace-pre-line">
      {lead.message}
    </blockquote>
  );
}

export function StoppedNote({
  stopped,
  person,
  crm,
  main = false,
  running,
}: {
  stopped: Stopped;
  person: Person;
  crm: string;
  main?: boolean;
  /** It is being tried again right now. */
  running: boolean;
}) {
  if (running)
    return (
      <p
        role="status"
        className="border-line flex gap-2.5 rounded-lg border bg-white px-5 py-4 text-base font-bold"
      >
        <LoaderCircle aria-hidden className="mt-0.5 size-5 shrink-0 animate-spin" />
        Running again: {stepNames(crm)[stopped.step]}
      </p>
    );
  return (
    <div className="border-red rounded-lg border-2 bg-white px-5 py-4">
      <p className="font-bold">
        <span className="text-red">Stopped:</span> {stepNames(crm)[stopped.step]}
      </p>
      <p className="mt-1 text-base">{stoppedWords(stopped, crm)}</p>
      <p className="text-soft mt-1.5 text-sm wrap-anywhere">
        For your technician: {stopped.error_message}
        <br />
        {stopped.attempts === 1 ? "1 try" : `${stopped.attempts} tries`}, {when(stopped.created_at)}
      </p>
      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-2">
        <ActButton
          act={runStep}
          fields={{ leadId: stopped.lead_id, step: stopped.step }}
          look={main ? "main" : "dark"}
          busyLabel="Starting"
        >
          <RotateCw aria-hidden className="size-4.5" />
          Run this step again
        </ActButton>
        {person.role === "owner" && (
          <ActButton
            act={dismiss}
            fields={{ stoppedId: stopped.id }}
            look="plain"
            busyLabel="Moment"
          >
            Leave it
          </ActButton>
        )}
      </div>
    </div>
  );
}

/** The reply, wherever it is on its way. */
export function Reply({ detail, main, person }: { detail: Detail; main: boolean; person: Person }) {
  const { lead, drafts, running } = detail;
  const name = firstName(lead.name);
  const active = drafts.find(({ status }) => status !== "discarded");
  const box = { leadId: lead.id, to: lead.email, firstName: name };
  if (active?.status === "awaiting_approval" || active?.status === "blocked")
    return (
      <>
        <h2 className="mb-3 text-[26px]">
          {active.status === "blocked" ? "The reply needs a fix" : "Reply, ready for your OK"}
        </h2>
        <ReplyBox key={`${active.id} ${active.status}`} {...box} draft={active} main={main} />
      </>
    );
  if (active)
    return (
      <>
        <h2 className="mb-3 text-[26px]">
          {active.status === "sent" ? `Sent to ${name}` : "The reply is on its way"}
        </h2>
        <div className="border-line rounded-lg border bg-white px-5 py-4 text-base sm:px-6 sm:py-5">
          <p className="border-line mb-3 border-b pb-3 font-bold wrap-anywhere">{active.subject}</p>
          <Paragraphs>{active.body}</Paragraphs>
        </div>
        {active.status !== "sent" && <Checks checks={active.checks} />}
        {active.status === "sent" && (
          <p className="text-soft mt-3 text-[15px]">
            {when(active.updated_at)}. In this demo it isn’t really sent.{" "}
            <Link href="/dashboard/emails?kind=reply" className="underline underline-offset-3">
              Find it under Emails
            </Link>
          </p>
        )}
      </>
    );
  if (running)
    return (
      <>
        <h2 className="mb-3 text-[26px]">Reply</h2>
        <p role="status" className="border-line rounded-lg border bg-white p-5 text-base">
          The steps are still running. The reply shows up here by itself.
        </p>
      </>
    );
  if (lead.band === "spam")
    return (
      <>
        <h2 className="mb-3 text-[26px]">This one is spam</h2>
        <p className="mb-4 text-base">
          It stays out of your CRM and gets no reply. You were not alerted.
        </p>
        {person.role === "owner" && (
          <ActButton act={saysNotSpam} fields={{ leadId: lead.id }} busyLabel="Starting">
            This isn’t spam
          </ActButton>
        )}
      </>
    );
  return (
    <>
      <h2 className="mb-3 text-[26px]">{lead.in_area ? "No reply yet" : "Outside your area"}</h2>
      <p className="mb-4 text-base">
        {!lead.in_area
          ? "No reply was drafted."
          : drafts.length > 0
            ? "You discarded the last one."
            : "There is no draft for this request."}
      </p>
      <div className="flex flex-wrap items-start gap-2.5">
        <WriteReply {...box} />
        {lead.in_area && drafts.length > 0 && (
          <ActButton
            act={runStep}
            fields={{ leadId: lead.id, step: "draft_reply" }}
            look="plain"
            busyLabel="Asking"
          >
            Draft a new one
          </ActButton>
        )}
      </div>
    </>
  );
}
