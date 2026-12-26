import { z } from "zod";

const flag = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true");
const secret = z.string().min(32, "must be at least 32 characters");
const text = z.string().min(1);

const schema = z
  .object({
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    APP_URL: z.url(),
    BETTER_AUTH_SECRET: secret,
    IP_HASH_SALT: secret,
    FORM_SIGNING_SECRET: secret,
    CRON_SECRET: secret,
    OWNER_EMAIL: z.email(),

    AI_MODE: z.enum(["fixture", "live"]).optional(),
    ANTHROPIC_API_KEY: text.optional(),
    ANTHROPIC_MODEL: z.string().default("claude-opus-5-6"),
    FIXTURE_LATENCY_MS: z.coerce.number().min(0).max(5000).default(800),
    DEMO_DAILY_AI_CAP: z.coerce.number().int().min(0).default(60),

    CRM_PROVIDER: z.enum(["hubspot", "gohighlevel"]).default("hubspot"),
    HUBSPOT_ACCESS_TOKEN: text.optional(),
    HUBSPOT_BASE_URL: z.url().default("https://api.hubapi.com"),
    HUBSPOT_PORTAL_ID: z.string().regex(/^\d+$/).optional(),
    HUBSPOT_DEAL_PIPELINE: z.string().default("default"),
    HUBSPOT_DEAL_STAGE_NEW: z.string().default("appointmentscheduled"),
    GOHIGHLEVEL_TOKEN: text.optional(),
    GOHIGHLEVEL_LOCATION_ID: text.optional(),
    GOHIGHLEVEL_PIPELINE_ID: text.optional(),
    GOHIGHLEVEL_STAGE_ID: text.optional(),
    GOHIGHLEVEL_BASE_URL: z.url().default("https://services.leadconnectorhq.com"),

    RESEND_API_KEY: text.optional(),
    RESEND_BASE_URL: z.url().default("https://api.resend.com"),
    EMAIL_FROM: z.string().default("Halvorsen & Ruiz (demo) <onboarding@resend.dev>"),
    OWNER_ALERT_DAILY_CAP: z.coerce.number().int().min(0).default(20),
    SLACK_WEBHOOK_URL: z.url().optional(),

    INNGEST_EVENT_KEY: text.optional(),
    INNGEST_SIGNING_KEY: text.optional(),
    INNGEST_DEV: z.string().optional(),

    UPSTASH_REDIS_REST_URL: z.url().optional(),
    UPSTASH_REDIS_REST_TOKEN: text.optional(),

    /** Says "this is a developer's machine or a test". Refused on the host. */
    LOCAL_STACK: flag,
    NODE_ENV: z.string().optional(),
    VERCEL: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    const wrong = (name: keyof typeof env, message: string) =>
      ctx.addIssue({ code: "custom", path: [name], message });
    if (env.AI_MODE === "live" && !env.ANTHROPIC_API_KEY)
      wrong("ANTHROPIC_API_KEY", "is needed for AI_MODE=live");
    if (env.VERCEL && env.LOCAL_STACK) wrong("LOCAL_STACK", "must not be set online");
    if (!isOnline(env)) return;

    // Online nothing may be missing quietly: no limits, an open queue or a pretend CRM.
    const crm = {
      hubspot: ["HUBSPOT_ACCESS_TOKEN"],
      gohighlevel: [
        "GOHIGHLEVEL_TOKEN",
        "GOHIGHLEVEL_LOCATION_ID",
        "GOHIGHLEVEL_PIPELINE_ID",
        "GOHIGHLEVEL_STAGE_ID",
      ],
    } as const;
    for (const name of [
      "UPSTASH_REDIS_REST_URL",
      "UPSTASH_REDIS_REST_TOKEN",
      "INNGEST_EVENT_KEY",
      "INNGEST_SIGNING_KEY",
      "RESEND_API_KEY",
      ...crm[env.CRM_PROVIDER],
    ] as const)
      if (!env[name]) wrong(name, "is needed online");
    if (env.INNGEST_DEV) wrong("INNGEST_DEV", "must not be set online: it turns signatures off");
    if (!env.APP_URL.startsWith("https://")) wrong("APP_URL", "must start with https:// online");
    const only = {
      HUBSPOT_BASE_URL: "api.hubapi.com",
      GOHIGHLEVEL_BASE_URL: "services.leadconnectorhq.com",
      RESEND_BASE_URL: "api.resend.com",
    } as const;
    for (const [name, host] of Object.entries(only) as [keyof typeof only, string][]) {
      const url = new URL(env[name]);
      if (url.protocol !== "https:" || url.host !== host) wrong(name, `must be https://${host}`);
    }
    if (env.SLACK_WEBHOOK_URL && new URL(env.SLACK_WEBHOOK_URL).host !== "hooks.slack.com")
      wrong("SLACK_WEBHOOK_URL", "must be an address at hooks.slack.com");
  });

export type Env = z.infer<typeof schema>;

/** A built app counts as online unless the machine says it is a developer's own. */
export const isOnline = (env: { NODE_ENV?: string; LOCAL_STACK: boolean; VERCEL?: string }) =>
  Boolean(env.VERCEL) || (env.NODE_ENV === "production" && !env.LOCAL_STACK);

/** Throws one readable error that names every missing or wrong variable. Never prints values. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  // An empty value in a .env file means "not set".
  const set = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ""));
  const result = schema.safeParse(set);
  if (result.success) return result.data;
  const lines = result.error.issues.map((issue) => {
    const name = issue.path.join(".");
    return set[name] === undefined && issue.code !== "custom"
      ? `${name} is missing`
      : `${name} ${issue.message}`;
  });
  throw new Error(`Environment is not set up:\n- ${lines.join("\n- ")}`);
}

let cached: Env | undefined;

export function getEnv(): Env {
  return (cached ??= parseEnv(process.env));
}
