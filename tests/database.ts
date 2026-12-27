import { createOwnerDb } from "@ics/db";
import { migrateDatabase } from "@ics/db/migrate";
import { seedDatabase } from "../scripts/seed-data.ts";

const base = process.env.TEST_DATABASE_HOST ?? "localhost:5432/ics_test";
export const urls = {
  owner: `postgres://ics_owner:ics_owner@${base}`,
  app: `postgres://ics_app:ics_app@${base}`,
  auth: `postgres://ics_auth:ics_auth@${base}`,
  worker: `postgres://ics_worker:ics_worker@${base}`,
};
/** A clean database with the sample client, once per test run. */
export async function setup() {
  if (!new URL(urls.owner).pathname.includes("test")) throw new Error("Refusing to reset a database without “test” in its name.");
  const db = createOwnerDb(urls.owner);
  await db.pool.query("drop schema if exists app cascade; drop schema if exists drizzle cascade; drop schema public cascade; create schema public;");
  await db.close();
  await migrateDatabase(urls.owner, [urls.app, urls.auth, urls.worker]);
  await seedDatabase(urls.owner);
}
