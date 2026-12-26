import { randomBytes } from "node:crypto";

export interface Answers {
  appUrl: string;
  ownerEmail: string;
  databaseUrl: string;
  redisUrl: string;
  redisToken: string;
  hubspotToken: string;
  hubspotPortal: string;
  resendKey: string;
  queueEventKey: string;
  queueSigningKey: string;
}

const secret = () => randomBytes(32).toString("hex");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Copy buttons often add the name, quotes or a command around the value. */
export const tidy = (typed: string) =>
  typed
    .trim()
    .replace(/^(export\s+)?[A-Z][A-Z0-9_]+=/, "")
    .replace(/^psql\s+/, "")
    .replace(/^(["'])(.*)\1$/, "$2")
    .trim();

/** The sentence that says what is wrong with an answer, without repeating the answer. */
export function problemWith(key: keyof Answers, value: string): string | null {
  const url = URL.parse(value);
  const say = (fine: boolean | undefined, sentence: string) => (fine ? null : sentence);
  switch (key) {
    case "appUrl":
      return say(
        url?.protocol === "https:" && url.pathname === "/" && !value.endsWith("/"),
        "This should look like https://name.vercel.app, with nothing after it.",
      );
    case "ownerEmail":
      return say(EMAIL.test(value), "This should be an email address.");
    case "databaseUrl":
      return say(
        !!url && /^postgres(ql)?:$/.test(url.protocol) && url.password !== "",
        "This should start with postgresql:// and hold a password. Use Neon's copy button.",
      );
    case "redisUrl":
      return say(url?.protocol === "https:", "This should start with https://.");
    case "hubspotToken":
      return say(value.startsWith("pat-") && value.length >= 20, "This should start with pat-.");
    case "redisToken":
    case "queueEventKey":
      return say(value.length >= 20, "This looks too short. Use the copy button.");
    case "hubspotPortal":
      return say(value === "" || /^\d+$/.test(value), "This should be only digits, or nothing.");
    case "resendKey":
      return say(value.startsWith("re_"), "This should start with re_.");
    case "queueSigningKey":
      return say(value.startsWith("signkey-"), "This should start with signkey-.");
  }
}

/** Neon's shared address is for the app. Making tables wants the direct one. */
export const directUrl = (url: string) => url.replace("-pooler.", ".");

/** Everything the online app needs. Secrets made on an earlier run stay as they were. */
export function onlineEnv(answers: Answers, before: Record<string, string | undefined> = {}) {
  return {
    APP_URL: answers.appUrl,
    OWNER_EMAIL: answers.ownerEmail,
    DATABASE_URL: answers.databaseUrl,
    UPSTASH_REDIS_REST_URL: answers.redisUrl,
    UPSTASH_REDIS_REST_TOKEN: answers.redisToken,
    CRM_PROVIDER: "hubspot",
    HUBSPOT_ACCESS_TOKEN: answers.hubspotToken,
    HUBSPOT_PORTAL_ID: answers.hubspotPortal,
    RESEND_API_KEY: answers.resendKey,
    INNGEST_EVENT_KEY: answers.queueEventKey,
    INNGEST_SIGNING_KEY: answers.queueSigningKey,
    BETTER_AUTH_SECRET: before.BETTER_AUTH_SECRET || secret(),
    IP_HASH_SALT: before.IP_HASH_SALT || secret(),
    FORM_SIGNING_SECRET: before.FORM_SIGNING_SECRET || secret(),
    CRON_SECRET: before.CRON_SECRET || secret(),
    AI_MODE: "fixture",
    // Makes Vercel use the package manager version this project names.
    ENABLE_EXPERIMENTAL_COREPACK: "1",
  };
}
