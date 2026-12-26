import { createHmac, timingSafeEqual } from "node:crypto";
import { getEnv } from "../env.ts";

/** Nobody fills in the form faster than this. */
export const FASTEST_MS = 3000;
const OLDEST_MS = 24 * 3_600_000;

const sign = (time: string) =>
  createHmac("sha256", getEnv().FORM_SIGNING_SECRET).update(time).digest("base64url");

/** When the form was shown, signed so that it can't be made up. */
export function stampForm(now = Date.now()): string {
  return `${now}.${sign(String(now))}`;
}

export function readStamp(stamp: string, now = Date.now()): "ok" | "too_fast" | "invalid" {
  const [time = "", signature = ""] = stamp.split(".");
  const wanted = Buffer.from(sign(time));
  const sent = Buffer.from(signature);
  if (wanted.length !== sent.length || !timingSafeEqual(wanted, sent)) return "invalid";
  const age = now - Number(time);
  if (age < FASTEST_MS) return "too_fast";
  return age > OLDEST_MS ? "invalid" : "ok";
}
