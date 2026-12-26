import { drizzle } from "drizzle-orm/node-postgres";
import { getEnv } from "../env.ts";
import * as schema from "./schema.ts";

function connect() {
  return drizzle({ connection: { connectionString: getEnv().DATABASE_URL, max: 5 }, schema });
}

export type Database = ReturnType<typeof connect>;
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

// Kept on globalThis so a code reload in development doesn't open a new pool each time.
const store = globalThis as typeof globalThis & { leadsDb?: Database };

/** Connects on first use, so a build needs no database. */
export function getDb(): Database {
  return (store.leadsDb ??= connect());
}
