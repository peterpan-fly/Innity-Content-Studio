import { requireEnv } from "../env.ts";
import { migrateDatabase } from "../migrate.ts";

await migrateDatabase(
  requireEnv("MIGRATE_DATABASE_URL"),
  ["DATABASE_URL", "AUTH_DATABASE_URL", "WORKER_DATABASE_URL"].map(requireEnv),
);
console.log("Database is up to date.");
