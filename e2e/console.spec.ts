import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {
  arrived,
  closeVisitors,
  holdEmails,
  newVisitor,
  openDemo,
  openLead,
  outside,
  sendSample,
} from "./tools";

test.afterEach(closeVisitors);

test("a stopped step runs again and leaves the list", async ({ browser }) => {
  const page = await newVisitor(browser);
  await openDemo(page);
  await page.getByRole("link", { name: /Stopped steps/ }).click();
  await expect(page.getByText(/^HubSpot didn’t accept the project type\./)).toBeVisible();
  await page.getByRole("button", { name: "Run this step again" }).click();
  await expect(page.getByRole("heading", { name: "Nothing has stopped" })).toBeVisible({
    timeout: 30_000,
  });
  await openLead(page, "Marcus Bell");
  await expect(page.getByText("One contact, one deal.")).toBeVisible();
});

test("a reply that promises too much can't be sent", async ({ browser }) => {
  const page = await newVisitor(browser);
  await openDemo(page);
  await openLead(page, "Priya Venkataraman");
  await page.getByRole("button", { name: "Edit" }).click();
  await page
    .getByRole("textbox", { name: "Reply" })
    .fill("Hi Priya,\n\nWe do it for $9,999 on Monday.");
  await page.getByRole("button", { name: "Approve and send" }).click();
  await expect(page.getByText("$9,999 isn’t in our price list.")).toBeVisible();
  await expect(page.getByText("“Monday” reads like a promised date.")).toBeVisible();
  await page.getByRole("button", { name: "Undo my changes" }).click();
  await expect(page.getByText("$9,999 isn’t in our price list.")).toHaveCount(0);
  await expect(page.getByText("Something in the reply needs a change first.")).toHaveCount(0);
  await expect(page.getByText("Prices from your list")).toBeVisible();
  await page.getByRole("button", { name: "Approve and send" }).click();
  await expect(page.getByRole("heading", { name: "Sent to Priya" })).toBeVisible({
    timeout: 20_000,
  });
});

test("one visitor never sees what another one does", async ({ browser }) => {
  const one = await newVisitor(browser);
  await sendSample(one, /Back deck/, "Robin Private");
  await one.getByRole("button", { name: /owner’s side/ }).click();
  await expect(one.getByRole("heading", { name: "Robin Private", level: 1 })).toBeVisible();

  const other = await newVisitor(browser);
  await openDemo(other);
  await other.goto(one.url());
  await expect(other.getByRole("heading", { name: "It isn’t here any more" })).toBeVisible();
  await other.goto("/dashboard/leads");
  await expect(other.getByText("Robin Private")).toHaveCount(0);

  const nobody = await newVisitor(browser);
  await nobody.goto(one.url());
  await expect(nobody).toHaveURL(/\/login$/);
});

test("what somebody types stays text, everywhere", async ({ browser }) => {
  const page = await newVisitor(browser);
  await page.goto("/");
  let ran = false;
  page.on("dialog", (dialog) => {
    ran = true;
    void dialog.dismiss();
  });
  const nasty = `<img src=x onerror=alert(1)><script>alert(2)</script>`;
  await page.getByLabel("Name", { exact: true }).fill("Alex <b>Bold</b>");
  await page.getByLabel("Email", { exact: true }).fill("alex@example.com");
  await page.getByLabel(/ZIP/).fill("80210");
  for (const list of await page.locator("form select").all()) await list.selectOption({ index: 1 });
  await page.getByLabel("Best way to reach you").selectOption("email");
  await page.locator("form textarea").fill(`A new kitchen, please. ${nasty}`);
  await page.getByLabel(/You may contact me/).check();
  await page.waitForTimeout(3100);
  await page.getByRole("button", { name: "Send my request" }).click();
  await page.waitForURL(/thanks/);
  await page.getByRole("button", { name: /owner’s side/ }).click();
  await expect(page.getByText(nasty)).toBeVisible();
  await page.goto("/dashboard/emails?kind=ack");
  await page.getByRole("listitem").filter({ hasText: "<b>Bold</b>" }).getByRole("link").click();
  await expect(page.frameLocator("iframe").getByText("Hi Alex")).toBeVisible();
  await expect(page.locator("iframe")).toHaveAttribute("sandbox", "");
  expect(ran).toBe(false);
});

test("an email that is written late shows up on the open page by itself", async ({ browser }) => {
  const page = await newVisitor(browser);
  await openDemo(page);
  const hold = await holdEmails("writing");
  try {
    await sendSample(page, /Back deck/, "Robin Late");
    await page.goto("/dashboard/emails?kind=ack");
    await arrived(page);
    await expect(page.getByRole("listitem").filter({ hasText: "Robin Late" })).toHaveCount(0);
  } finally {
    await hold.letGo();
  }
  await expect(page.getByRole("listitem").filter({ hasText: "Robin Late" })).toBeVisible();
});

test("a page that waits for its data already has a heading", async ({ browser }) => {
  const page = await newVisitor(browser);
  await openDemo(page);
  const hold = await holdEmails("reading and writing");
  try {
    await page.goto("/dashboard/emails", { waitUntil: "commit" });
    await expect(page.getByRole("heading", { name: "Loading", level: 1 })).toBeVisible();
    // The page is still being sent, so the check can't wait for its end.
    const { violations } = await new AxeBuilder({ page }).setLegacyMode().analyze();
    expect(violations.map(({ id }) => id)).toEqual([]);
  } finally {
    await hold.letGo();
  }
  await arrived(page);
  await expect(page.getByRole("heading", { name: "Emails", level: 1 })).toBeVisible();
});

test("on a phone the list ends at a whole row", async ({ browser }) => {
  const page = await newVisitor(browser, { viewport: { width: 390, height: 844 } });
  await openDemo(page);
  for (const path of ["/dashboard", "/dashboard/leads", "/dashboard/emails"]) {
    await page.goto(path);
    const more = page.getByRole("button", { name: /^Show \d+ more/ });
    await expect(more).toBeVisible();
    const button = (await more.boundingBox())!;
    const bar = (await page.getByRole("navigation", { name: "Console" }).boundingBox())!;
    expect(button.y + button.height).toBeLessThanOrEqual(bar.y + 1);
    // Nothing else looks out from behind the bar.
    const after = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    expect(after).toBeLessThanOrEqual(1);
    const shown = await page.locator("main ol > li:visible").count();
    await more.click();
    expect(await page.locator("main ol > li:visible").count()).toBeGreaterThan(shown);
  }
});

test("the owner signs in with the link from the email", async ({ browser, request }) => {
  const page = await newVisitor(browser);
  const ask = async (email: string) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: /sign-in link/ }).click();
    await expect(page.getByRole("status")).toContainText("If that’s the owner’s address");
  };
  const links = async () =>
    (await outside(request)).mails.filter(({ subject }) => subject === "Your sign-in link");
  await ask("somebody@example.com");
  expect(await links()).toEqual([]);
  await ask("owner@example.com");
  const [mail] = await links();
  const link = /https?:\S+/.exec(mail!.text)![0];
  await page.goto(link);
  await page.getByRole("button", { name: "Open the console" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.goto("/dashboard/leads");
  await page.getByRole("button", { name: "Put the sample leads back" }).click();
  await expect(page.getByText("Priya Venkataraman")).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/login/);
  await page.goto(link);
  await page.getByRole("button", { name: "Open the console" }).click();
  await expect(page.getByText(/That link is used up/)).toBeVisible();
});
