import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

export const TEST_ENV = {
  LOCAL_STACK: "true",
  APP_URL: "http://localhost:3301",
  BETTER_AUTH_SECRET: "test-only-secret-test-only-secret",
  IP_HASH_SALT: "test-only-salt-test-only-salt-test",
  FORM_SIGNING_SECRET: "test-only-form-test-only-form-test",
  CRON_SECRET: "test-only-cron-test-only-cron-test",
  OWNER_EMAIL: "owner@example.com",
  AI_MODE: "fixture",
  ANTHROPIC_API_KEY: "",
  FIXTURE_LATENCY_MS: "0",
  CRM_PROVIDER: "hubspot",
  HUBSPOT_ACCESS_TOKEN: "pretend-token",
  HUBSPOT_BASE_URL: "https://api.hubapi.com",
  RESEND_API_KEY: "pretend-key",
  RESEND_BASE_URL: "https://api.resend.com",
  SLACK_WEBHOOK_URL: "",
  INNGEST_DEV: "1",
  UPSTASH_REDIS_REST_URL: "",
  UPSTASH_REDIS_REST_TOKEN: "",
};

/** CI sets DATABASE_URL. On a developer's machine it can come from this ignored file. */
export default function setup() {
  if (existsSync(".local/test.env")) process.loadEnvFile(".local/test.env");
  if (!process.env.DATABASE_URL) throw new Error("These tests need DATABASE_URL: a test database");
  execFileSync("node", ["scripts/migrate.ts"], {
    env: { ...process.env, ...TEST_ENV },
    stdio: ["ignore", "ignore", "inherit"],
  });
}
