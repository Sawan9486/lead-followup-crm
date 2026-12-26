import { migrate } from "drizzle-orm/node-postgres/migrator";
import { getDb } from "../src/lib/db/index.ts";

const db = getDb();
await migrate(db, { migrationsFolder: "drizzle" });
await db.$client.end();
console.log("The database is up to date.");
