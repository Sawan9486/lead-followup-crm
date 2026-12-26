import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { getEnv } from "@/lib/env";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Asked for at run time, because building needs no settings.
  await connection();
  return ["/", "/privacy"].map((path) => ({ url: new URL(path, getEnv().APP_URL).href }));
}
