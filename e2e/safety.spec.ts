import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { serverEnv } from "../playwright.config";

const EVERYWHERE = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "same-origin",
  "permissions-policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
};

test("every kind of answer sends the security headers", async ({ request }) => {
  const get = async (path: string) => {
    const answer = await request.get(path, { maxRedirects: 0 });
    expect(answer.headers(), path).toMatchObject(EVERYWHERE);
    return answer;
  };
  for (const path of ["/", "/login", "/dashboard", "/no/such/page"]) {
    const policy = (await get(path)).headers()["content-security-policy"];
    expect(policy, path).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic';/);
    expect(policy, path).not.toContain("'unsafe-eval'");
    expect(policy, path).toContain("frame-ancestors 'none'");
    expect(policy, path).toContain("connect-src 'self'");
  }
  for (const path of ["/api/health", "/kitchen.jpg", "/robots.txt"]) await get(path);
  expect((await request.get("/dashboard", { maxRedirects: 0 })).status()).toBe(307);
});

test("the schedule's address and the form's address say no to strangers", async ({ request }) => {
  expect((await request.get("/api/cron/nightly")).status()).toBe(401);
  expect((await request.post("/api/cron/nightly")).status()).toBe(405);
  expect((await request.post("/api/leads", { data: { name: "x" } })).status()).toBe(422);
  // The sign-in library's own addresses don't exist.
  expect((await request.post("/api/auth/sign-in/magic-link", { data: {} })).status()).toBe(404);
});

test("no secret, and no name of one, is in the files a browser gets", () => {
  const secret = (name: string) => /SECRET|TOKEN|KEY|SALT|DATABASE|OWNER|WEBHOOK/.test(name);
  const names = Object.keys(serverEnv).filter(secret);
  // A value like "1" is in every file and gives nothing away.
  const isLong = (value = "") => value.length >= 12;
  const values = names
    .map((name) => serverEnv[name as keyof typeof serverEnv] ?? "")
    .filter(Boolean);
  // What the build could have picked up from the developer's own settings.
  const before = new Set(Object.keys(process.env));
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // On another machine there may be none.
  }
  for (const [name, value] of Object.entries(process.env))
    if (!before.has(name) && secret(name) && value && isLong(value)) values.push(value);

  const files = readdirSync(".next/static", { recursive: true, encoding: "utf8" }).filter((file) =>
    /\.(js|css|json|map|html)$/.test(file),
  );
  expect(files.length).toBeGreaterThan(5);
  const found = files.flatMap((file) => {
    const text = readFileSync(join(".next/static", file), "utf8");
    return [
      ...names.filter((name) => text.includes(name)).map((name) => `${file}: ${name}`),
      // The value itself is never shown.
      ...(values.some((value) => text.includes(value)) ? [`${file}: a secret value`] : []),
    ];
  });
  expect(found).toEqual([]);
});
