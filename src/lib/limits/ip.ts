import { createHmac } from "node:crypto";
import { getEnv } from "../env.ts";

/** Addresses are kept only as a salted hash that changes every day. */
export function hashIp(ip: string, salt: string, now = new Date()): string {
  return createHmac("sha256", salt)
    .update(`${now.toISOString().slice(0, 10)} ${ip}`)
    .digest("hex")
    .slice(0, 32);
}

/** Who is asking, for counting only. The host sets this header itself in production. */
export function visitorKey(headers: Headers): string {
  const ip = headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  return hashIp(ip, getEnv().IP_HASH_SALT);
}
