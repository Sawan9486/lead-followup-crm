import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

// The built app with its queue and the stand-ins for every outside service, all on this machine,
// and a database of its own.
if (existsSync(".local/e2e.env")) process.loadEnvFile(".local/e2e.env");
if (!process.env.DATABASE_URL) throw new Error("e2e needs DATABASE_URL: an empty test database");

export const STANDINS = "http://127.0.0.1:3302";
const APP = "http://localhost:3301";

export const serverEnv = {
  LOCAL_STACK: "true",
  APP_URL: APP,
  DATABASE_URL: process.env.DATABASE_URL,
  AI_MODE: "fixture",
  FIXTURE_LATENCY_MS: "0",
  BETTER_AUTH_SECRET: "test-only-secret-test-only-secret",
  IP_HASH_SALT: "test-only-salt-test-only-salt-test",
  FORM_SIGNING_SECRET: "test-only-form-test-only-form-test",
  CRON_SECRET: "test-only-cron-test-only-cron-test",
  OWNER_EMAIL: "owner@example.com",
  CRM_PROVIDER: "hubspot",
  HUBSPOT_ACCESS_TOKEN: "test-only-hubspot-token",
  HUBSPOT_BASE_URL: `${STANDINS}/hubspot`,
  RESEND_API_KEY: "test-only-resend-key",
  RESEND_BASE_URL: `${STANDINS}/resend`,
  INNGEST_DEV: "http://127.0.0.1:8288",
  // Empty, so that nothing from a developer's own settings gets in.
  ANTHROPIC_API_KEY: "",
  SLACK_WEBHOOK_URL: "",
  UPSTASH_REDIS_REST_URL: "",
  UPSTASH_REDIS_REST_TOKEN: "",
};

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: { baseURL: APP, browserName: "chromium", trace: "retain-on-failure" },
  webServer: [
    { command: "node scripts/stand-ins.ts", url: `${STANDINS}/control/state` },
    {
      command:
        "node scripts/e2e-empty.ts && node scripts/migrate.ts && node scripts/seed.ts && pnpm exec next start -H 127.0.0.1 -p 3301",
      url: `${APP}/api/health`,
      env: serverEnv,
    },
    {
      command: "node scripts/inngest-dev.ts",
      url: "http://127.0.0.1:8288",
      env: { APP_URL: "http://127.0.0.1:3301" },
    },
  ],
});
