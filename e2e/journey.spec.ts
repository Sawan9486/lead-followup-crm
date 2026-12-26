import { expect, test } from "@playwright/test";
import { STANDINS } from "../playwright.config";
import { closeVisitors, failNext, newVisitor, openLead, outside, sendSample } from "./tools";

test.afterEach(closeVisitors);

test("from the form to the reply, with the CRM failing on the way", async ({
  browser,
  request,
}) => {
  test.setTimeout(180_000);
  // An empty account, so that everything in it comes from this request.
  await request.post(`${STANDINS}/control/reset`);
  await failNext(request, "contacts/batch/upsert", "503");
  const page = await newVisitor(browser);
  await sendSample(page, /1926 kitchen/);
  const thanks = page.url();

  // The email is there within moments, although the CRM is still failing.
  await page.getByRole("link", { name: /See the email/ }).click();
  await expect(page.frameLocator("iframe").getByText("Hi Alex")).toBeVisible({ timeout: 20_000 });
  await page.goto(thanks);

  await page.getByRole("button", { name: /owner’s side/ }).click();
  await expect(page.getByRole("heading", { name: "Alex Moreno", level: 1 })).toBeVisible();
  const track = page.getByRole("list", { name: "Steps of this request" });
  await expect(track.getByText("91 of 100, hot")).toBeVisible({ timeout: 20_000 });
  await expect(track.getByText("HubSpot: worked on try 2")).toBeVisible({ timeout: 90_000 });
  await expect(track.getByText("No answer")).toBeVisible();
  await expect(track.getByText("Error 503. One contact, one deal.")).toBeVisible();

  await page.getByRole("button", { name: "Approve and send" }).click();
  await expect(page.getByRole("heading", { name: "Sent to Alex" })).toBeVisible({
    timeout: 20_000,
  });

  const { contacts, deals, mails } = await outside(request);
  expect(contacts).toHaveLength(1);
  expect(deals).toHaveLength(1);
  expect(deals[0]!.properties).toMatchObject({ hr_fit_score: "91", hr_lead_band: "hot" });
  // The visitor's address got nothing. Only the owner was alerted.
  expect(mails.map(({ to }) => to)).toEqual([["owner@example.com"]]);

  await page.goto("/dashboard/emails?kind=reply");
  await page.getByRole("listitem").filter({ hasText: "Alex Moreno" }).getByRole("link").click();
  await expect(page.getByText("Kept here, not sent.")).toBeVisible();

  // Saving it once more changes nothing over there.
  await openLead(page, "Alex Moreno");
  await page.getByRole("button", { name: "Save to HubSpot" }).click();
  await expect(track.getByText("One contact, one deal.")).toBeVisible({ timeout: 20_000 });
  expect((await outside(request)).deals).toHaveLength(1);
});

test("on a phone, and too far away", async ({ browser }) => {
  const page = await newVisitor(browser, { viewport: { width: 390, height: 844 } });
  await sendSample(page, /Colorado Springs/);
  await page.getByRole("button", { name: /owner’s side/ }).click();
  await expect(page.getByRole("heading", { name: "Outside your area" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText("No reply was drafted.")).toBeVisible();
  await page.getByRole("button", { name: "Write a reply yourself" }).click();
  await page.getByLabel("Subject").fill("Your kitchen");
  await page
    .getByRole("textbox", { name: "Reply" })
    .fill("Hi Alex,\n\nThanks for asking. Colorado Springs is too far for us, sorry.\n\nKari");
  await page.getByRole("button", { name: "Approve and send" }).click();
  await expect(page.getByRole("heading", { name: "Sent to Alex" })).toBeVisible({
    timeout: 20_000,
  });
});

test("the form works without scripts, and says what is missing", async ({ browser }) => {
  const page = await newVisitor(browser, { javaScriptEnabled: false });
  await page.goto("/");
  await page.getByRole("button", { name: "Send my request" }).click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Sam Reed");
  await page.getByLabel("Email", { exact: true }).fill("sam@example.com");
  await page.getByLabel(/ZIP/).fill("80210");
  for (const list of await page.locator("form select").all()) await list.selectOption({ index: 1 });
  await page.locator("form textarea").fill("We would like a new bathroom with a walk-in shower.");
  await page.getByLabel(/You may contact me/).check();
  await page.getByLabel("Best way to reach you").selectOption("phone");
  await page.waitForTimeout(3100);
  await page.getByRole("button", { name: "Send my request" }).click();
  await expect(page.getByText("You’d like a phone call, so we need your number")).toBeVisible();
  await page.getByLabel(/^Phone/).fill("(303) 555-0100");
  await page.getByRole("button", { name: "Send my request" }).click();
  await expect(page).toHaveURL(/\/thanks/);
});
