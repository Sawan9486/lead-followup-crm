"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { FieldErrors } from "@/lib/leads/form";
import { stampForm } from "@/lib/leads/form-time";
import { submitLead } from "@/lib/leads/submit";

export interface FormState {
  /** Counts the answers from the server, so the form can start from what was typed. */
  round: number;
  message: string;
  errors: FieldErrors;
  values: Record<string, string>;
  started: string;
}

/** Works the same with and without scripts in the browser. */
export async function sendRequest(before: FormState, form: FormData): Promise<FormState> {
  const values = Object.fromEntries(
    [...form].flatMap(([name, value]) =>
      typeof value === "string" && !name.startsWith("$") ? [[name, value.slice(0, 4000)]] : [],
    ),
  );
  const result = await submitLead(values, await headers());
  if (result.ok) redirect(`/thanks?r=${result.token}`);
  return {
    round: before.round + 1,
    message: result.message,
    errors: result.errors,
    values,
    // Somebody who has already filled it in isn't a robot for being quick now.
    started: values.started && result.message.includes("open for") ? stampForm() : before.started,
  };
}
