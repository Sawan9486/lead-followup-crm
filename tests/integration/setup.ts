import { sql } from "drizzle-orm";
import { beforeEach } from "vitest";
import { getDb } from "@/lib/db";
import { TEST_ENV } from "./database";
import { withFakeServices } from "./services";

Object.assign(process.env, TEST_ENV);

beforeEach(async () => {
  await getDb().execute(sql`truncate visits, leads, audit_log, users, verifications cascade`);
});

// In every file, so that no test can reach a real service, whatever it forgot to replace.
withFakeServices();
