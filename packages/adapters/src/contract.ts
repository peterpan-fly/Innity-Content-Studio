import { contentHash, type ApprovedChangeSet, type ChangeOperation, type Connection, type PlatformAdapter } from "@ics/schemas";
import { describe, expect, test } from "vitest";

const conn: Connection = { id: "conn", workspaceId: "ws", platform: "mock", accountId: "acct" };
export const approved = (operations: ChangeOperation[]): ApprovedChangeSet => ({ id: "cs", connection: conn, operations, approval: { id: "a", userId: "u", contentHash: contentHash(operations) } });

/** PLAT-02: every adapter passes this suite. Real adapters run it against recorded responses. */
export function adapterContract(name: string, make: () => PlatformAdapter, sample: { adId: string; adGroupId: string; campaignId: string }) {
  describe(`PLAT-02 ${name}`, () => {
    const create: ChangeOperation = { op: "create_ad", adGroupId: sample.adGroupId, fields: { headline: "Hello" }, url: "https://example.com/page" };
    const move: ChangeOperation = { op: "set_destination_url", adId: sample.adId, url: "https://example.com/page" };
    test("imports every page, with parents before children", async () => {
      const a = make();
      const seen = new Set<string>();
      let cursor: string | undefined;
      do {
        const p = await a.importStructure(conn, cursor);
        for (const n of p.nodes) {
          if (n.parentExternalId) expect(seen).toContain(n.parentExternalId);
          seen.add(n.externalId);
        }
        cursor = p.nextCursor;
      } while (cursor);
      expect(seen.size).toBeGreaterThan(0);
    });
    test("a dry run lists each change and makes none", async () => {
      const a = make();
      const set = approved([move, create]);
      const first = await a.dryRun(set);
      expect(first.changes).toHaveLength(2);
      expect(await a.dryRun(set)).toEqual(first);
    });
    test("INV-2 new ads are paused", async () => {
      const r = await make().apply(approved([create, { op: "copy_campaign", sourceCampaignId: sample.campaignId, newName: "Copy" }]), "k");
      expect(r.created.map((c) => c.status)).toEqual(["paused", "paused"]);
    });
    test("INV-10 the same key applies once", async () => {
      const a = make();
      expect(await a.apply(approved([create]), "k")).toEqual(await a.apply(approved([create]), "k"));
    });
    test("INV-1 refuses changes that differ from the approved ones", async () => {
      await expect(make().apply({ ...approved([create]), operations: [move] }, "k")).rejects.toThrow();
    });
    test("AD-07 refuses to touch bids, budgets, keywords or existing text", async () => {
      for (const op of ["set_bid", "set_budget", "set_keywords", "set_ad_text"]) await expect(make().apply(approved([{ op, adId: sample.adId, value: 1 } as never]), "k")).rejects.toThrow();
      await expect(make().apply(approved([{ ...move, bid: 2 } as never]), "k")).rejects.toThrow();
    });
  });
}
