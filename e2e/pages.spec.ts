import { expect, test } from "@playwright/test";
import { closeVisitors, checkPage, newVisitor, openDemo, openLead, sendSample } from "./tools";

test.afterEach(closeVisitors);

test("the public pages at every width", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await newVisitor(browser);
  for (const path of [
    "/",
    "/privacy",
    "/login",
    "/login/open?token=x",
    "/thanks?r=x",
    "/no/such/page",
  ])
    await checkPage(page, path);
  await page.setViewportSize({ width: 1280, height: 900 });
  await sendSample(page, /Back deck/);
  const thanks = new URL(page.url());
  await checkPage(page, thanks.pathname + thanks.search);
  await checkPage(page, `/outbox/${thanks.searchParams.get("r")}`);
});

test("the console at every width", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await newVisitor(browser);
  await openDemo(page);
  const paths = [
    "/dashboard",
    "/dashboard/leads",
    "/dashboard/leads?show=running",
    "/dashboard/stopped",
    "/dashboard/emails",
    "/dashboard/leads/nope",
  ];
  for (const name of [
    "Priya Venkataraman",
    "Marcus Bell",
    "Luis Ibarra",
    "Ashley Turner",
    "bot123",
  ]) {
    await openLead(page, name);
    paths.push(new URL(page.url()).pathname);
  }
  await page.goto("/dashboard/emails");
  paths.push((await page.locator("main ol a").first().getAttribute("href"))!);
  for (const path of paths) await checkPage(page, path);
});

test("search engines find the site and not the console", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    "content",
    /^http:\/\/localhost:3301\/opengraph/,
  );
  await page.goto("/login");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  const text = async (path: string) => (await page.request.get(path)).text();
  expect(await text("/robots.txt")).toContain("Disallow: /dashboard");
  expect(await text("/sitemap.xml")).toContain("<loc>http://localhost:3301/privacy</loc>");
});
