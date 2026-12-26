"use server";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { openOwnerLink, sendOwnerLink, signOutOwner } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { leads } from "@/lib/db/schema";
import { openDemo } from "@/lib/demo/open";
import { currentVisit, ensureVisit } from "@/lib/demo/visit";
import { visitorKey } from "@/lib/limits/ip";
import { allowStrictly } from "@/lib/limits/ratelimit";

/** For what must not end in a broken page when the database is away. */
async function orDown<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    console.error("demo not opened", error instanceof Error ? error.name : "unknown");
    redirect("/login?full=down");
  }
}

/** Opens the console with the visitor's own copy, at their own request if they just sent one. */
export async function openConsole(form: FormData): Promise<void> {
  const token = form.get("request");
  const key = visitorKey(await headers());
  const { own, visit, opened } = await orDown(async () => {
    const [own] =
      typeof token === "string" && /^[\w-]{32}$/.test(token)
        ? await getDb()
            .select({ id: leads.id, visitId: leads.visit_id })
            .from(leads)
            .where(eq(leads.public_token, token))
        : [];
    await signOutOwner();
    // A new visit is a row in the database, so an address can't make them without end.
    if (!(await currentVisit()) && !(await allowStrictly(`visit:${key}`, 20, "1 h")))
      return { own, visit: null, opened: "too_many" as const };
    const visit = await ensureVisit();
    return { own, visit, opened: await openDemo(visit.id, key) };
  });
  // Their own request can be opened even when no more copies are made today.
  if (own && own.visitId === visit?.id) redirect(`/dashboard/leads/${own.id}`);
  if (opened !== "ready") redirect(`/login?full=${opened === "full" ? "day" : "hour"}`);
  redirect("/dashboard");
}

export interface LinkState {
  sent: boolean;
  message: string;
}
export async function askForLink(_: LinkState | null, form: FormData): Promise<LinkState> {
  const email = z
    .email()
    .max(254)
    .safeParse(String(form.get("email") ?? "").trim());
  if (!email.success)
    return { sent: false, message: "Enter an email address, like name@example.com" };
  const key = visitorKey(await headers());
  if (!(await allowStrictly(`link:${key}`, 5, "1 h")))
    return { sent: false, message: "Too many tries for now. Try again in an hour." };
  // After the answer has gone: else a slower answer would tell whose address it is.
  after(async () => {
    try {
      await sendOwnerLink(email.data);
    } catch {
      console.error("sign-in link not sent");
    }
  });
  // The same words for every address, so nobody can find out whose console this is.
  return {
    sent: true,
    message: "If that’s the owner’s address, a link is on its way. It works for 10 minutes.",
  };
}

export async function openLink(form: FormData): Promise<void> {
  const token = form.get("token");
  const key = visitorKey(await headers());
  const ok =
    typeof token === "string" &&
    (await allowStrictly(`open-link:${key}`, 20, "1 h")) &&
    (await openOwnerLink(token));
  redirect(ok ? "/dashboard" : "/login?link=old");
}
