import { hashPassword } from "better-auth/crypto";
import { createOwnerDb, schema as s } from "@ics/db";
import { BRANDS, KINDS, ORGANISATION, PEOPLE, seedWorkspace, workspaceIdOf } from "@ics/prototype";

export const SAMPLE_PASSWORD = "sample-password-2027";

/** Fills an empty database with the sample client. Does nothing when it is already there. */
export async function seedDatabase(ownerUrl: string, now = new Date()) {
  const db = createOwnerDb(ownerUrl);
  try {
    return await db.transaction(async (tx) => {
      const made = await tx.insert(s.organization).values(ORGANISATION).onConflictDoNothing().returning();
      if (!made.length) return false;
      const password = await hashPassword(SAMPLE_PASSWORD);
      for (const p of PEOPLE) {
        await tx.insert(s.user).values({ id: p.id, name: p.name, email: p.email, emailVerified: true });
        await tx.insert(s.account).values({ userId: p.id, accountId: p.id, providerId: "credential", password });
        if (p.platformRole) await tx.insert(s.platformStaff).values({ userId: p.id, role: p.platformRole });
        if (p.owner) await tx.insert(s.organizationOwner).values({ organizationId: ORGANISATION.id, userId: p.id });
      }
      for (const [i, b] of BRANDS.entries()) {
        const managed = b.mode === "managed";
        await tx.insert(s.workspace).values({ id: b.id, organizationId: ORGANISATION.id, slug: b.slug, name: b.name, website: b.website, serviceMode: b.mode, demo: true, plan: managed ? "contract" : "growth", monthlyCredits: managed ? 2000 : 600, createdAt: new Date(now.getTime() - (30 - i) * 86_400_000) });
        for (const p of PEOPLE) {
          const role = p.member?.[b.slug];
          if (role) await tx.insert(s.workspaceMembership).values({ workspaceId: b.id, userId: p.id, role });
          if (p.assigned?.includes(b.slug)) await tx.insert(s.staffAssignment).values({ workspaceId: b.id, userId: p.id });
        }
        const approver = managed ? PEOPLE[2]! : PEOPLE[3]!;
        const maker = managed ? PEOPLE[1]! : PEOPLE[3]!;
        const state = seedWorkspace(b, now, { approver, maker: maker.name });
        const rows = KINDS.flatMap((kind) => Object.entries(state[kind]).map(([id, data]) => ({ workspaceId: b.id, kind, id, data })));
        for (let n = 0; n < rows.length; n += 200) await tx.insert(s.workspaceRecord).values(rows.slice(n, n + 200));
        const made = Object.values(state.variant);
        await tx.insert(s.usageEvent).values([
          { workspaceId: b.id, kind: "page", quantity: made.filter((v) => v.channel === "landing_page").length, credits: 45, idempotencyKey: "sample-page" },
          { workspaceId: b.id, kind: "ad", quantity: made.filter((v) => v.channel.endsWith("_ads")).length, credits: 96, idempotencyKey: "sample-ad" },
          { workspaceId: b.id, kind: "post", quantity: made.filter((v) => v.content.type === "post").length, credits: 38, idempotencyKey: "sample-post" },
        ]);
        await tx.insert(s.auditLog).values(
          Object.values(state.approval).map((a) => ({ workspaceId: b.id, actorUserId: a.userId, actorLabel: a.userName, action: "variant.approved", detail: `${a.variantId}, ${a.contentHash.slice(0, 10)}`, createdAt: new Date(a.at) })),
        );
      }
      return true;
    });
  } finally {
    await db.close();
  }
}
export { workspaceIdOf };
