import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "../db/index.ts";
import { accounts, sessions, users, verifications } from "../db/schema.ts";
import { currentVisit } from "../demo/visit.ts";
import { sendToOwner } from "../email/deliver.ts";
import { signInLink } from "../email/templates.ts";
import { getEnv } from "../env.ts";
import { allowStrictly } from "../limits/ratelimit.ts";
import type { Person } from "../people.ts";

const stamps = { createdAt: "created_at", updatedAt: "updated_at" };

/**
 * The owner's sign-in by a link in an email. Used only from server code: the library's own web
 * address is left out, so nothing can be tried there without the limits of the sign-in page.
 */
function createAuth() {
  const env = getEnv();
  return betterAuth({
    appName: "Lead follow-up",
    baseURL: env.APP_URL,
    secret: env.BETTER_AUTH_SECRET,
    telemetry: { enabled: false },
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: {
        user: users,
        session: sessions,
        account: accounts,
        verification: verifications,
      },
    }),
    user: { fields: { emailVerified: "email_verified", ...stamps } },
    session: {
      fields: {
        userId: "user_id",
        expiresAt: "expires_at",
        ipAddress: "ip_address",
        userAgent: "user_agent",
        ...stamps,
      },
    },
    account: {
      fields: {
        accountId: "account_id",
        providerId: "provider_id",
        userId: "user_id",
        accessToken: "access_token",
        refreshToken: "refresh_token",
        idToken: "id_token",
        accessTokenExpiresAt: "access_token_expires_at",
        refreshTokenExpiresAt: "refresh_token_expires_at",
        ...stamps,
      },
    },
    verification: { fields: { expiresAt: "expires_at", ...stamps } },
    advanced: {
      database: { generateId: "uuid" },
      // Addresses of visitors are never stored, only a daily hash used for limits.
      ipAddress: { disableIpTracking: true },
    },
    plugins: [
      magicLink({
        expiresIn: 600,
        storeToken: "hashed",
        // There is one account, and it is made below.
        disableSignUp: true,
        sendMagicLink: async ({ token }) => {
          const url = `${env.APP_URL}/login/open?token=${encodeURIComponent(token)}`;
          await sendToOwner(signInLink(url), `sign-in:${token.slice(0, 16)}`);
        },
      }),
      nextCookies(),
    ],
  });
}

let instance: ReturnType<typeof createAuth> | undefined;
export function getAuth() {
  return (instance ??= createAuth());
}

const isOwner = (email: string) => email.toLowerCase() === getEnv().OWNER_EMAIL.toLowerCase();

/** Sends the link if this is the owner's address. The caller says the same thing either way. */
export async function sendOwnerLink(email: string): Promise<void> {
  if (!isOwner(email)) return;
  // Counted for the right address only, so that strangers can't use it up for the owner.
  if (!(await allowStrictly("owner-link", 10, "1 h"))) return;
  const address = getEnv().OWNER_EMAIL.toLowerCase();
  await getDb()
    .insert(users)
    .values({ name: "Owner", email: address, email_verified: true })
    .onConflictDoNothing();
  await getAuth().api.signInMagicLink({ body: { email: address }, headers: await headers() });
}

/** Uses up the link from the email. False when it is old, used or made up. */
export async function openOwnerLink(token: string): Promise<boolean> {
  try {
    await getAuth().api.magicLinkVerify({ query: { token }, headers: await headers() });
    return true;
  } catch {
    return false;
  }
}

export async function signOutOwner(): Promise<void> {
  try {
    await getAuth().api.signOut({ headers: await headers() });
  } catch {
    // Nobody was signed in.
  }
}

/** Who is here: the owner, a demo visitor with their own copy, or nobody. */
export const getPerson = cache(async (): Promise<Person | null> => {
  const request = await headers();
  const session = await getAuth().api.getSession({ headers: request });
  if (session && isOwner(session.user.email)) return { role: "owner" };
  const visit = await currentVisit();
  return visit && { role: "demo", visitId: visit.id };
});

/** For every page and action of the console. */
export async function requirePerson(): Promise<Person> {
  return (await getPerson()) ?? redirect("/login");
}
