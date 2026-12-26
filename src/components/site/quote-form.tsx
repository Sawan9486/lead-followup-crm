"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";
import { sendRequest, type FormState } from "@/app/(site)/actions";
import { Button } from "@/components/ui/button";
import { AREA, BUDGETS, CONTACTS, PROJECTS, TIMELINES } from "@/lib/business";
import type { FieldErrors } from "@/lib/leads/form";
import { AreaField, SelectField, TextField } from "./fields";

export interface PickedSample {
  id: string;
  label: string;
  result: string;
  values: Record<string, string>;
}

export function QuoteForm({ started, samples }: { started: string; samples: PickedSample[] }) {
  const first: FormState = { round: 0, message: "", errors: {}, values: {}, started };
  const [state, send, busy] = useActionState(sendRequest, first);
  const form = useRef<HTMLFormElement>(null);
  const [picked, setPicked] = useState<{
    count: number;
    /** The server's answer it was picked after. A newer answer wins. */
    after: number;
    values: Record<string, string>;
  }>();
  const [zip, setZip] = useState("");
  const [contact, setContact] = useState("email");

  // After an answer with errors the first field to fix has the focus.
  useEffect(() => {
    if (state.round > 0)
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]')?.focus();
  }, [state.round]);

  // A sample fills in the project. What was typed about the person stays.
  const pick = (sample: PickedSample) => {
    const now = Object.fromEntries(new FormData(form.current!)) as Record<string, string>;
    const values = { ...now, ...sample.values };
    if (!values.email) values.email = "you@example.com";
    if (!values.name) values.name = "Alex Moreno";
    // A sample that asks for a call brings a fictional number, or it couldn't be sent.
    if (values.contact === "phone" && !values.phone) values.phone = "(303) 555-0100";
    setContact(values.contact ?? "email");
    setPicked({ count: (picked?.count ?? 0) + 1, after: state.round, values });
    setZip(values.zip ?? "");
  };
  const fromSample = picked?.after === state.round ? picked.values : null;
  const current = fromSample ?? state.values;
  const errors: FieldErrors = fromSample ? {} : state.errors;
  const field = (name: keyof FieldErrors) => ({
    name,
    value: current[name],
    error: errors[name],
  });
  const place = AREA[zip];

  return (
    <form ref={form} action={send} noValidate className="text-base">
      <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-x-4">
        <p className="text-soft" aria-live="polite">
          {fromSample ? "Filled in. Tick the box and send it." : "Takes two minutes."}
        </p>
        <SamplePicker samples={samples} onPick={pick} />
      </div>
      {state.message && !fromSample && (
        <p
          role="alert"
          tabIndex={-1}
          className="border-red text-red mb-4 border-l-4 pl-3 font-semibold"
        >
          {state.message}
        </p>
      )}
      {/* A new round starts the fields from what the server or a sample gave. */}
      <div
        key={`${state.round}-${picked?.count ?? 0}`}
        className="grid gap-x-4 gap-y-3 sm:grid-cols-2"
      >
        <SelectField
          {...field("project")}
          label="Project"
          options={PROJECTS}
          placeholder="Pick the closest"
        />
        <TextField
          {...field("zip")}
          label="ZIP code"
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={5}
          onChange={setZip}
          note={
            /^\d{5}$/.test(zip) && (
              <p className="text-soft mt-1" aria-live="polite">
                {place ? `In our area: ${place}` : "Outside our area. We’ll still read it"}
              </p>
            )
          }
        />
        <SelectField
          {...field("budget")}
          label="Budget"
          options={BUDGETS}
          placeholder="Pick a range"
        />
        <SelectField
          {...field("timeline")}
          label="When"
          options={TIMELINES}
          placeholder="Pick a time"
        />
        <AreaField
          {...field("message")}
          label="What would you like done?"
          className="sm:col-span-2"
        />
        <TextField {...field("name")} label="Name" autoComplete="name" />
        <TextField
          {...field("phone")}
          label={contact === "phone" ? "Phone" : "Phone (optional)"}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
        />
        <TextField
          {...field("email")}
          label="Email"
          hint="Ends in example.com"
          type="email"
          inputMode="email"
          autoComplete="off"
        />
        <SelectField
          {...field("contact")}
          value={current.contact ?? "email"}
          label="Best way to reach you"
          options={CONTACTS}
          onChange={setContact}
        />
        <div className="sm:col-span-2">
          <label className="flex min-h-11 items-center gap-2.5">
            <input
              type="checkbox"
              name="consent"
              value="yes"
              defaultChecked={current.consent === "yes"}
              aria-invalid={errors.consent ? true : undefined}
              aria-describedby={errors.consent ? "consent-error" : undefined}
              className="accent-ink size-[22px] shrink-0"
            />
            You may contact me about this project.
          </label>
          {errors.consent && (
            <p id="consent-error" className="text-red font-semibold">
              {errors.consent}
            </p>
          )}
        </div>
      </div>
      <input type="hidden" name="started" value={state.started} />
      {/* Only robots fill this in. */}
      <div hidden>
        <label>
          Company website
          <input name="company_website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <Button
        type="submit"
        look="main"
        size="lg"
        busy={busy}
        busyLabel="Sending…"
        className="mt-2 w-full"
      >
        Send my request
      </Button>
      <p className="text-soft mt-3">
        Demo: the business is fictional, answers are samples and emails are shown here, not sent.
      </p>
    </form>
  );
}

function SamplePicker({
  samples,
  onPick,
}: {
  samples: PickedSample[];
  onPick: (sample: PickedSample) => void;
}) {
  // The dialog adds a style of its own, to hold the page still. The page's policy lets it in only
  // with the page's mark, and this is the name under which the dialog looks for it.
  const mark = () => {
    const nonce = document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce;
    Object.assign(globalThis, { __webpack_nonce__: nonce });
  };
  return (
    <Dialog.Root onOpenChange={mark}>
      <Dialog.Trigger className="min-h-11 underline underline-offset-3 hover:decoration-2">
        Use a sample request
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="bg-ink/60 fixed inset-0 z-40" />
        <Dialog.Content className="shadow-dialog fixed top-1/2 z-50 left-1/2 max-h-[92dvh] w-[min(560px,calc(100vw-24px))] -translate-1/2 overflow-y-auto rounded-xl bg-white p-6 text-base">
          <div className="flex items-start justify-between gap-4">
            <Dialog.Title className="text-[32px]">Pick a sample request</Dialog.Title>
            <Dialog.Close aria-label="Close" className="-m-2 grid size-11 place-items-center">
              <X className="size-6" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="text-soft mt-1.5">
            It fills in the form. These have a prepared score and reply, so you see how a real one
            looks.
          </Dialog.Description>
          <ul className="mt-4">
            {samples.map((sample) => (
              <li key={sample.id} className="border-line border-t">
                <Dialog.Close
                  onClick={() => onPick(sample)}
                  className="hover:bg-cool block min-h-14 w-full px-2 py-2.5 text-left"
                >
                  <span className="block font-bold">{sample.label}</span>
                  <span className="text-soft block">{sample.result}</span>
                </Dialog.Close>
              </li>
            ))}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
