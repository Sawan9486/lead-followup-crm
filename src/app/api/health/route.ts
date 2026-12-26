import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";

/** Is the app up, and does the database answer? Nothing else is told. */
export async function GET(): Promise<Response> {
  let ok = false;
  try {
    await getDb().execute(sql`select 1`);
    ok = true;
  } catch {
    console.error("the database doesn't answer");
  }
  return Response.json(
    { ok },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
