import { hashPassword } from "better-auth/crypto";
import { createOwnerDb, requireEnv, schema as s } from "@ics/db";

// The first person has nobody to invite them, so this runs once from a terminal.
// ADMIN_EMAIL=you@example.com ADMIN_NAME="Your name" ADMIN_PASSWORD=... pnpm admin:create
const [email, name, password] = ["ADMIN_EMAIL", "ADMIN_NAME", "ADMIN_PASSWORD"].map(requireEnv) as [string, string, string];
if (password.length < 12) throw new Error("Use a password of at least 12 characters.");
const db = createOwnerDb(requireEnv("MIGRATE_DATABASE_URL"));
await db.transaction(async (tx) => {
  const [u] = await tx.insert(s.user).values({ email: email.toLowerCase(), name, emailVerified: true }).returning();
  await tx.insert(s.account).values({ userId: u!.id, accountId: u!.id, providerId: "credential", password: await hashPassword(password) });
  await tx.insert(s.platformStaff).values({ userId: u!.id, role: "platform_admin" });
});
await db.close();
console.log(`${email} is now a platform admin.`);
