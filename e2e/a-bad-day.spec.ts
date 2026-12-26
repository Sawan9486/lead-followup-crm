import { expect, test } from "@playwright/test";
import { STANDINS } from "../playwright.config";
import { closeVisitors, failNext, newVisitor, outside, sendSample } from "./tools";

test.afterEach(closeVisitors);

// First of all files by its name, so that no request of another test is still on its way.
test("five requests on a bad day: every one is saved once, whatever goes wrong", async ({
  browser,
  request,
}) => {
  test.setTimeout(300_000);
  await request.post(`${STANDINS}/control/reset`);
  // Down, too busy, and the worst: saved, but the answer never arrives.
  await failNext(request, "contacts/batch/upsert", "503,429,lost_answer,503,500");
  await failNext(request, "deals/batch/upsert", "lost_answer,503,lost_answer");
  await failNext(request, "associations", "503,lost_answer");
  const samples = [
    /1926 kitchen/,
    /Flooded basement/,
    /Back deck/,
    /Colorado Springs/,
    /system note/,
  ];
  const pages = [];
  for (const [index, sample] of samples.entries()) {
    const page = await newVisitor(browser);
    await sendSample(page, sample, `Visitor ${index + 1}`);
    pages.push(page);
  }
  let failures = 0;
  for (const page of pages) {
    await expect(page.getByRole("heading", { name: "What happened to it" })).toBeVisible({
      timeout: 200_000,
    });
    await expect(page.getByText(/One contact, one deal\./)).toBeVisible();
    failures += await page.getByText(/^(Try \d+: )?(No answer|Too busy)$/).count();
  }
  const { contacts, deals, links } = await outside(request);
  console.log(`5 requests, 10 failed calls, ${contacts.length} contacts, ${deals.length} deals`);
  expect(failures).toBeGreaterThanOrEqual(5);
  expect(contacts).toHaveLength(5);
  expect(deals).toHaveLength(5);
  expect(new Set(deals.map(({ properties }) => properties.hr_lead_id)).size).toBe(5);
  expect(links).toHaveLength(5);
});
