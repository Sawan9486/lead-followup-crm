import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import pg from "pg";
import { STANDINS } from "../playwright.config";

export interface Outside {
  contacts: { id: string; properties: Record<string, string> }[];
  deals: { id: string; properties: Record<string, string> }[];
  links: string[];
  mails: { to: string[]; subject: string; text: string }[];
}
/** What the pretend HubSpot and mail service have got. */
export const outside = async (request: APIRequestContext) =>
  (await (await request.get(`${STANDINS}/control/state`)).json()) as Outside;
export const failNext = (request: APIRequestContext, match: string, faults: string) =>
  request.post(`${STANDINS}/control/fail?match=${encodeURIComponent(match)}&faults=${faults}`);

/** E2E_SLOWER=5 makes the browser's processor five times slower, like an old phone. */
const SLOWER = Number(process.env.E2E_SLOWER ?? 1);

/** Holds up everybody else who wants to use the emails in this way, until it's let go. */
export async function holdEmails(what: "writing" | "reading and writing") {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  await client.query("begin");
  await client.query(
    `lock table emails in ${what === "writing" ? "share row exclusive" : "access exclusive"} mode`,
  );
  // Closing the connection gives the lock back, also when a test fails before that.
  return { letGo: () => client.end() };
}

let visitors = 0;
const open: BrowserContext[] = [];
/** What the page's own policy stopped. Nothing of ours should ever be in here. */
const blocked: string[] = [];
export const closeVisitors = async () => {
  for (const context of open.splice(0)) await context.close();
  expect(blocked.splice(0)).toEqual([]);
};
/** Somebody new, with an address of their own, so the limits count them apart. */
export async function newVisitor(
  browser: Browser,
  options: Parameters<Browser["newContext"]>[0] = {},
) {
  const context = await browser.newContext({
    ...options,
    extraHTTPHeaders: { "x-forwarded-for": `10.0.0.${++visitors}` },
  });
  open.push(context);
  const page = await context.newPage();
  if (SLOWER > 1) {
    const browserTools = await context.newCDPSession(page);
    await browserTools.send("Emulation.setCPUThrottlingRate", { rate: SLOWER });
  }
  page.on("console", (message) => {
    if (/Content Security Policy/.test(message.text())) blocked.push(message.text());
  });
  // The app must work without ever asking a browser to talk to somebody else.
  await page.route(
    (url) => !["localhost", "127.0.0.1"].includes(url.hostname),
    (route) => {
      throw new Error(`The page called ${new URL(route.request().url()).host}`);
    },
  );
  return page;
}

export async function sendSample(page: Page, sample: RegExp, name = "Alex Moreno") {
  await page.goto("/");
  await page.getByRole("button", { name: "Use a sample request" }).click();
  await page.getByRole("dialog").getByRole("button", { name: sample }).click();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel(/You may contact me/).check();
  // Nobody fills in a form in less than three seconds.
  await page.waitForTimeout(3100);
  await page.getByRole("button", { name: "Send my request" }).click();
  await page.waitForURL(/\/thanks/);
}

export async function openDemo(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Open the demo" }).click();
  await expect(page.getByRole("heading", { name: "Call these first" })).toBeVisible();
}
export async function openLead(page: Page, name: string) {
  await page.goto("/dashboard/leads");
  await page.getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
}

const WIDTHS = [320, 375, 768, 1280, 1440];

/** Headings that end with one word alone. Names of people and subjects are as long as they are. */
const looseHeadings = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("h1, h2, h3")].flatMap((heading) => {
      if (heading.offsetParent === null || heading.dataset.data !== undefined) return [];
      const lines = new Map<number, number>();
      const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        if (node.parentElement?.closest(".sr-only")) continue;
        for (const word of node.data.matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(node, word.index);
          range.setEnd(node, word.index + word[0].length);
          const top = Math.round(range.getBoundingClientRect().top / 6);
          lines.set(top, (lines.get(top) ?? 0) + 1);
        }
      }
      return lines.size > 1 && [...lines.values()].at(-1) === 1 ? [heading.innerText] : [];
    }),
  );

/** The page itself, not the grey bars that stand there until its data has arrived. */
export async function arrived(page: Page) {
  await expect(page.getByRole("heading", { name: "Loading", exact: true })).toHaveCount(0);
  await expect(page.locator("h1:visible")).toHaveCount(1);
}

/** The same questions to every page: headings, sideways scrolling, accessibility, errors. */
export async function checkPage(page: Page, path: string) {
  const errors: string[] = [];
  const listen = (message: { type(): string; text(): string }) =>
    void (
      message.type() === "error" &&
      !/status of 404/.test(message.text()) &&
      // The accessibility check tries to look into the closed frame of an email. It stays closed.
      !message.text().includes("about:srcdoc") &&
      errors.push(message.text())
    );
  const crash = (error: Error) => void errors.push(error.message);
  page.on("console", listen).on("pageerror", crash);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width < 700 ? 844 : 900 });
    await page.goto(path);
    await arrived(page);
    await page.evaluate(() => document.fonts.ready);
    expect(await looseHeadings(page), `${path} at ${width} px`).toEqual([]);
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(over, `${path} at ${width} px`).toBe(0);
    if (width !== 375 && width !== 1440) continue;
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target).join(" | ")}`),
      `${path} at ${width} px`,
    ).toEqual([]);
  }
  page.off("console", listen).off("pageerror", crash);
  expect(errors, path).toEqual([]);
}
