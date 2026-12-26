import { NextResponse, type NextRequest } from "next/server";
import { contentPolicy } from "./lib/csp";

/** Every page gets a content policy with a fresh mark for its scripts. */
export function proxy(request: NextRequest) {
  const policy = contentPolicy(btoa(crypto.randomUUID()), process.env.NODE_ENV === "development");
  const headers = new Headers(request.headers);
  // Next.js reads the mark from here and puts it on its own scripts.
  headers.set("content-security-policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  matcher: ["/((?!api/|_next/|kitchen|icon|apple-icon|opengraph-image|robots.txt|sitemap.xml).*)"],
};
