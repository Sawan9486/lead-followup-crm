"use client";

import { Check, Pencil, Send, X } from "lucide-react";
import { useActionState, useState } from "react";
import { approve, discard, runStep } from "@/app/dashboard/actions";
import { Button } from "@/components/ui/button";
import type { GuardCheck, GuardResult } from "@/lib/scoring/guard";
import { ActButton, Busy } from "./act";

const PASSED: Record<GuardCheck, string> = {
  length: "Short enough",
  links: "Links only to your site",
  prices: "Prices from your list",
  dates: "No date promised",
  placeholders: "Nothing left to fill in",
};

/** A letter as paragraphs, before and after it was sent. */
export function Paragraphs({ children }: { children: string }) {
  return (
    <div className="grid gap-3 leading-normal wrap-anywhere">
      {children.split(/\n{2,}/).map((part, index) => (
        <p key={index} className="whitespace-pre-line">
          {part}
        </p>
      ))}
    </div>
  );
}

export function Checks({ checks }: { checks: GuardResult[] }) {
  return (
    <ul className="mt-3 flex flex-wrap gap-x-4.5 gap-y-1 text-sm font-semibold">
      {checks.map(({ check, passed, detail }) => (
        <li key={check} className={`flex gap-1.5 ${passed ? "text-green" : "text-red basis-full"}`}>
          {passed ? (
            <Check aria-hidden className="mt-0.5 size-4 shrink-0" />
          ) : (
            <X aria-hidden className="mt-0.5 size-4 shrink-0" />
          )}
          {passed ? PASSED[check] : detail}
        </li>
      ))}
    </ul>
  );
}

const FIELD =
  "border-field mt-1.5 block w-full rounded-md border-[1.5px] bg-white px-3 py-2.5 font-normal";

/**
 * The reply before it goes: read it, change it, approve it. There is no field for an address,
 * because a reply can only go to the person who asked.
 */
export function ReplyBox({
  leadId,
  to,
  firstName,
  draft,
  main,
}: {
  leadId: string;
  to: string;
  firstName: string;
  /** Null: there is no draft, so a person writes it from the start. */
  draft: { id: string; subject: string; body: string; checks: GuardResult[] } | null;
  /** Approving is the main thing to do on this screen. */
  main: boolean;
}) {
  const blocked = draft?.checks.some(({ passed }) => !passed) ?? false;
  const [editing, setEditing] = useState(!draft);
  const [subject, setSubject] = useState(draft?.subject ?? "");
  const [body, setBody] = useState(draft?.body ?? `Hi ${firstName},\n\n\n\nKari Halvorsen`);
  const [latest, send, busy] = useActionState(approve, null);
  // What was wrong with a changed reply goes away with the change.
  const [undone, setUndone] = useState<typeof latest>(null);
  const result = latest === undone ? null : latest;
  const checks = result && !result.ok && result.checks ? result.checks : (draft?.checks ?? []);
  const changed = !draft || subject !== draft.subject || body !== draft.body;

  return (
    <div>
      <form action={send}>
        <input type="hidden" name="leadId" value={leadId} />
        <input type="hidden" name="draftId" value={draft?.id ?? ""} />
        {editing ? (
          <div className="border-line grid gap-4 rounded-lg border bg-white p-5 text-base font-semibold">
            <p className="text-soft font-normal wrap-anywhere">To {to}</p>
            <label>
              Subject
              <input
                name="subject"
                required
                maxLength={120}
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                className={FIELD}
              />
            </label>
            <label>
              Reply
              <textarea
                name="body"
                required
                maxLength={2000}
                rows={12}
                value={body}
                onChange={(event) => setBody(event.target.value)}
                className={`${FIELD} field-sizing-content min-h-60 leading-normal`}
              />
            </label>
          </div>
        ) : (
          <div className="border-line rounded-lg border bg-white px-5 py-4 text-base sm:px-6 sm:py-5">
            <input type="hidden" name="subject" value={subject} />
            <input type="hidden" name="body" value={body} />
            <p className="text-soft text-[15px] wrap-anywhere">To {to}</p>
            <p className="border-line mt-0.5 mb-3 border-b pb-3 font-bold wrap-anywhere">
              {subject}
            </p>
            <Paragraphs>{body}</Paragraphs>
          </div>
        )}
        {checks.length > 0 && <Checks checks={checks} />}
        {result && !result.ok && (
          <p role="alert" className="text-red mt-3 text-[15px] font-semibold">
            {result.message}
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2.5">
          {(!blocked || editing) && (
            <Button
              type="submit"
              look={main ? "main" : "dark"}
              size={main ? "lg" : "md"}
              busy={busy}
              busyLabel={<Busy>Sending</Busy>}
              className="flex-auto px-4 sm:flex-none sm:px-6"
            >
              <Send aria-hidden className="size-5" />
              Approve and send
            </Button>
          )}
          {!editing && (
            <Button
              look={blocked ? (main ? "main" : "dark") : "outline"}
              size={main ? "lg" : "md"}
              onClick={() => setEditing(true)}
            >
              <Pencil aria-hidden className="size-4.5" />
              {blocked ? "Fix the reply" : "Edit"}
            </Button>
          )}
          {editing && draft && (
            <Button
              look="plain"
              onClick={() => {
                setSubject(draft.subject);
                setBody(draft.body);
                setUndone(latest);
                setEditing(false);
              }}
            >
              {changed ? "Undo my changes" : "Stop editing"}
            </Button>
          )}
        </div>
      </form>
      {draft && !editing && (
        <div className="mt-1.5 flex flex-wrap gap-x-4">
          <ActButton
            act={runStep}
            fields={{ leadId, step: "draft_reply" }}
            look="plain"
            busyLabel="Asking"
          >
            Write another version
          </ActButton>
          <ActButton act={discard} fields={{ leadId }} look="plain" busyLabel="Discarding">
            Discard
          </ActButton>
        </div>
      )}
    </div>
  );
}

/** No draft, and the owner decides to write one. */
export function WriteReply(props: { leadId: string; to: string; firstName: string }) {
  const [open, setOpen] = useState(false);
  return open ? (
    <div className="w-full">
      <ReplyBox {...props} draft={null} main={false} />
    </div>
  ) : (
    <Button look="outline" onClick={() => setOpen(true)}>
      <Pencil aria-hidden className="size-4.5" />
      Write a reply yourself
    </Button>
  );
}
