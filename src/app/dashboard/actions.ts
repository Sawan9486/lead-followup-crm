"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requirePerson, signOutOwner } from "@/lib/auth";
import { refreshHouse } from "@/lib/demo/open";
import {
  approveReply,
  discardReply,
  dismissStopped,
  notSpam,
  runAgain,
  type Done,
} from "@/lib/leads/work";
import { visitorKey } from "@/lib/limits/ip";
import { allowStrictly } from "@/lib/limits/ratelimit";
import type { Person } from "@/lib/people";

const PER_HOUR = { demo: 40, owner: 400 };
/** A new cookie makes a new visitor, so the address and all visitors together are counted too. */
const PER_ADDRESS_HOUR = 100;
const DEMO_PER_DAY = 1000;

async function withinLimits(person: Person): Promise<boolean> {
  if (person.role === "owner") return allowStrictly("act:owner", PER_HOUR.owner, "1 h");
  return (
    (await allowStrictly(`act:${person.visitId}`, PER_HOUR.demo, "1 h")) &&
    (await allowStrictly(`act-from:${visitorKey(await headers())}`, PER_ADDRESS_HOUR, "1 h")) &&
    (await allowStrictly("act-all", DEMO_PER_DAY, "1 d"))
  );
}

/** Every button of the console: who is it, are they pressing too often, do it, show it. */
async function act(work: (person: Person) => Promise<Done>): Promise<Done> {
  const person = await requirePerson();
  if (!(await withinLimits(person)))
    return { ok: false, message: "That was a lot for one hour. Try again a little later." };
  const result = await work(person);
  revalidatePath("/dashboard", "layout");
  return result;
}
const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value.replaceAll("\r\n", "\n") : "";
};

export async function approve(_: Done | null, form: FormData): Promise<Done> {
  return act((person) =>
    approveReply(person, field(form, "leadId"), {
      draftId: field(form, "draftId") || null,
      subject: field(form, "subject"),
      body: field(form, "body"),
    }),
  );
}
export async function discard(_: Done | null, form: FormData): Promise<Done> {
  return act((person) => discardReply(person, field(form, "leadId")));
}
export async function runStep(_: Done | null, form: FormData): Promise<Done> {
  return act((person) => runAgain(person, field(form, "leadId"), field(form, "step")));
}
export async function dismiss(_: Done | null, form: FormData): Promise<Done> {
  return act((person) => dismissStopped(person, field(form, "stoppedId")));
}
export async function saysNotSpam(_: Done | null, form: FormData): Promise<Done> {
  return act((person) => notSpam(person, field(form, "leadId")));
}
export async function freshSamples(_: Done | null, _form: FormData): Promise<Done> {
  return act(async (person) => {
    if (person.role !== "owner") return { ok: false, message: "Only the owner can do this." };
    await refreshHouse();
    return { ok: true };
  });
}
export async function signOut(): Promise<void> {
  await signOutOwner();
  redirect("/login");
}
