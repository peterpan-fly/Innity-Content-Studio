import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createOwnerDb } from "./client.ts";

const ROLES = ["ics_app", "ics_auth", "ics_worker"];

/** Applies migrations, then gives each service role the password from its own connection URL. */
export async function migrateDatabase(ownerUrl: string, serviceUrls: string[]) {
  const db = createOwnerDb(ownerUrl);
  try {
    await migrate(db, { migrationsFolder: fileURLToPath(new URL("../migrations", import.meta.url)) });
    for (const raw of serviceUrls) {
      const url = new URL(raw);
      const role = decodeURIComponent(url.username);
      if (!ROLES.includes(role)) throw new Error(`Unknown service role ${role}`);
      const { rows } = await db.pool.query("select format('alter role %I password %L', $1::text, $2::text) as q", [
        role,
        decodeURIComponent(url.password),
      ]);
      await db.pool.query(rows[0].q);
    }
  } finally {
    await db.close();
  }
}
