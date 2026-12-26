// Empties the database of the browser tests, so that every run starts from the same place.
import pg from "pg";

const url = new URL(process.env.DATABASE_URL ?? "none:");
if (!url.pathname.endsWith("_e2e"))
  throw new Error("This deletes everything, so it only touches a database whose name ends in _e2e");
const client = new pg.Client({ connectionString: url.href });
await client.connect();
await client.query("drop schema if exists drizzle cascade");
await client.query("drop schema public cascade");
await client.query("create schema public");
await client.end();
