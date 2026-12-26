import { count, eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  approve,
  discard,
  dismiss,
  freshSamples,
  runStep,
  saysNotSpam,
} from "@/app/dashboard/actions";
import { askForLink, openConsole, openLink } from "@/app/login/actions";
import { getDb } from "@/lib/db";
import { leads, replyDrafts, stepRuns, visits } from "@/lib/db/schema";
import { copySamples } from "@/lib/demo/seed";
import type { Done } from "@/lib/leads/work";
import { inngest } from "@/lib/pipeline/client";
import { services } from "./services";

// Every server action, called as a browser could call it: by nobody, by the wrong visitor, and
// too often.
const jar = vi.hoisted(() => new Map<string, string>());
const from = vi.hoisted(() => ({ ip: "10.0.0.1" }));
const later = vi.hoisted(() => [] as (() => Promise<void>)[]);
const fakeHeaders = vi.hoisted(() => () => ({
  headers: () =>
    Promise.resolve(
      new Headers({
        cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; "),
        "x-forwarded-for": from.ip,
      }),
    ),
  cookies: () =>
    Promise.resolve({
      get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
      set: (name: string, value: string) => void jar.set(name, value),
    }),
}));
vi.mock("next/headers", fakeHeaders);
vi.mock("next/headers.js", fakeHeaders);
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", async (original) => ({
  ...(await original<object>()),
  after: (work: () => Promise<void>) => void later.push(work),
}));

const MINE = "aaaaaaaa-0000-4000-8000-000000000001";
const THEIRS = "bbbbbbbb-0000-4000-8000-000000000001";
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};
/** Where an action sends the browser. */
const goesTo = async (work: Promise<unknown>) => {
  try {
    await work;
  } catch (error) {
    return (error as { digest?: string }).digest?.split(";")[2];
  }
  return undefined;
};
let theirLead = "";
let draftId = "";

beforeEach(async () => {
  jar.clear();
  later.length = 0;
  from.ip = `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  vi.spyOn(inngest, "send").mockResolvedValue({ ids: ["x"] });
  await getDb()
    .insert(visits)
    .values([{ id: MINE }, { id: THEIRS }]);
  await getDb().transaction((tx) => copySamples(tx, THEIRS));
  const [row] = await getDb()
    .select({ lead: leads.id, draft: replyDrafts.id })
    .from(replyDrafts)
    .innerJoin(leads, eq(leads.id, replyDrafts.lead_id))
    .where(eq(replyDrafts.status, "awaiting_approval"));
  theirLead = row!.lead;
  draftId = row!.draft;
});

const doors: [string, (state: Done | null, data: FormData) => Promise<Done>][] = [
  ["approve", approve],
  ["discard", discard],
  ["run a step", runStep],
  ["dismiss", dismiss],
  ["not spam", saysNotSpam],
  ["fresh samples", freshSamples],
];
const everything = () =>
  form({
    leadId: theirLead,
    draftId,
    step: "crm_sync",
    stoppedId: draftId,
    subject: "Hello",
    body: "Hi there",
  });

describe.each(doors)("%s", (_, door) => {
  test("sends somebody who isn't signed in to the sign-in page", async () => {
    expect(await goesTo(door(null, everything()))).toBe("/login");
    jar.set("hr_visit", "cccccccc-0000-4000-8000-000000000001");
    expect(await goesTo(door(null, everything()))).toBe("/login");
    jar.set("hr_visit", "' or 1=1 --");
    expect(await goesTo(door(null, everything()))).toBe("/login");
  });

  test("changes nothing for the wrong visitor", async () => {
    const state = async () => [
      await getDb().select().from(leads).orderBy(leads.id),
      await getDb().select().from(replyDrafts).orderBy(replyDrafts.id),
      await getDb().select({ total: count() }).from(stepRuns),
    ];
    const before = await state();
    jar.set("hr_visit", MINE);
    expect((await door(null, everything())).ok).toBe(false);
    expect((await door(null, form({ leadId: "x", stoppedId: "x", step: "x" }))).ok).toBe(false);
    expect(await state()).toEqual(before);
    expect(inngest.send).not.toHaveBeenCalled();
  });
});

describe("too often", () => {
  const press = () => discard(null, form({ leadId: theirLead }));

  test("a visitor has 40 presses an hour", async () => {
    const id = "eeeeeeee-0000-4000-8000-000000000001";
    await getDb().insert(visits).values({ id });
    jar.set("hr_visit", id);
    for (let n = 0; n < 40; n++)
      expect(await press()).toMatchObject({ message: "This lead isn’t here any more." });
    expect(await press()).toMatchObject({ message: expect.stringContaining("a lot for one hour") });
  });

  test("new cookies don't help one address", async () => {
    let refused = 0;
    for (let visitor = 0; visitor < 4; visitor++) {
      const id = `dddddddd-0000-4000-8000-00000000000${visitor}`;
      await getDb().insert(visits).values({ id });
      jar.set("hr_visit", id);
      for (let n = 0; n < 30; n++) {
        const result = await press();
        if (!result.ok && result.message.includes("a lot for one hour")) refused++;
      }
    }
    expect(refused).toBe(20);
  });

  test("one address can't fill the database with visits", async () => {
    const total = async () => (await getDb().select({ total: count() }).from(visits))[0]!.total;
    const before = await total();
    const goals = new Set<string | undefined>();
    for (let n = 0; n < 30; n++) {
      jar.clear();
      goals.add(await goesTo(openConsole(new FormData())));
    }
    expect(goals).toEqual(new Set(["/dashboard", "/login?full=hour"]));
    expect((await total()) - before).toBe(20);
  }, 30_000);

  test("sign-in links: five tries an hour, and strangers can't use up the owner's", async () => {
    const ask = async (email: string) => {
      const answer = await askForLink(null, form({ email }));
      for (const work of later.splice(0)) await work();
      return answer;
    };
    for (let stranger = 0; stranger < 6; stranger++) {
      from.ip = `10.9.9.${stranger}`;
      for (let n = 0; n < 5; n++)
        expect((await ask(["somebody", "example.com"].join("@"))).sent).toBe(true);
      expect((await ask(["somebody", "example.com"].join("@"))).sent).toBe(false);
    }
    expect(services.mails.size).toBe(0);
    from.ip = "10.9.8.1";
    expect((await ask(process.env.OWNER_EMAIL!)).sent).toBe(true);
    expect(services.mails.size).toBe(1);
  });
});

test("the sign-in page answers before it looks whose address it is", async () => {
  const answers = [
    await askForLink(null, form({ email: process.env.OWNER_EMAIL! })),
    await askForLink(null, form({ email: ["somebody", "example.com"].join("@") })),
  ];
  expect(answers[0]).toEqual(answers[1]);
  // Nothing was looked up or sent yet, for either of them.
  expect(services.mails.size).toBe(0);
  expect(later).toHaveLength(2);
});

test("a made-up link opens nothing, and somebody else's request isn't opened by its number", async () => {
  expect(await goesTo(openLink(form({ token: "x".repeat(32) })))).toBe("/login?link=old");
  expect(await goesTo(openLink(new FormData()))).toBe("/login?link=old");
  const [lead] = await getDb().select().from(leads).where(eq(leads.id, theirLead));
  jar.set("hr_visit", MINE);
  expect(await goesTo(openConsole(form({ request: lead!.public_token })))).toBe("/dashboard");
});
