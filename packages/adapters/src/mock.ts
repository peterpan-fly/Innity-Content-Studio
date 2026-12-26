import { AppError, ChangeOperation, contentHash, type ApplyResult, type ChangeSet, type ImportedNode, type PlatformAdapter } from "@ics/schemas";

export interface MockAccount {
  nodes: ImportedNode[];
  ads: Map<string, { status: "paused"; url: string; fields: Record<string, string | string[]> }>;
}
const NODES: ImportedNode[] = [
  { externalId: "c1", kind: "ad_campaign", name: "Sample campaign", text: "" },
  { externalId: "g1", parentExternalId: "c1", kind: "ad_group", name: "Dry eyes", text: "eye drops for dry eyes" },
  { externalId: "a1", parentExternalId: "g1", kind: "ad", name: "Ad 1", text: "Dry eyes at your desk?", destinationUrl: "https://example.com/" },
  { externalId: "g2", parentExternalId: "c1", kind: "ad_group", name: "Tired eyes", text: "tired eyes computer" },
];

/** A pretend ad platform. It holds everything in memory and never touches the network. */
export function createMockAdapter(account: MockAccount = { nodes: structuredClone(NODES), ads: new Map() }): PlatformAdapter & { account: MockAccount } {
  const seen = new Map<string, { hash: string; result: ApplyResult }>();
  // Unknown operations, such as a bid or budget change, fail here (AD-07).
  const check = (change: ChangeSet) => {
    const parsed = ChangeOperation.array().safeParse(change.operations);
    if (!parsed.success) throw new AppError("forbidden", "This change isn't one the product is allowed to make.", parsed.error.issues);
    return parsed.data;
  };
  const find = (id: string) => {
    const node = account.nodes.find((n) => n.externalId === id);
    if (!node) throw new AppError("not_found", `The platform has no item ${id}.`);
    return node;
  };
  return {
    id: "mock",
    account,
    capabilities: { importAds: true, pushAds: true, publishPost: false, readInsights: true, exportPack: true },
    async importStructure(_conn, cursor) {
      const start = Number(cursor ?? 0);
      const end = start + 2;
      return { nodes: account.nodes.slice(start, end), nextCursor: end < account.nodes.length ? String(end) : undefined };
    },
    validate: (variant, spec) =>
      variant.content.type !== "ad"
        ? []
        : Object.entries(variant.content.fields).flatMap(([field, value]) =>
            [value].flat().flatMap((text) => {
              const rule = spec.fields[field];
              return rule && [...text].length > rule.max ? [{ code: "limit", severity: "block" as const, message: `${rule.label} is over ${rule.max} characters` }] : [];
            }),
          ),
    async dryRun(change) {
      return {
        changes: check(change).map((op) =>
          op.op === "set_destination_url" ? { target: op.adId, field: "destination", before: find(op.adId).destinationUrl ?? null, after: op.url }
            : op.op === "copy_campaign" ? { target: op.newName, field: "campaign", before: null, after: `Copy of ${find(op.sourceCampaignId).name}, paused` }
            : { target: op.adGroupId, field: "ad", before: null, after: "New ad, paused" },
        ),
      };
    },
    async apply(change, key) {
      const operations = check(change);
      const hash = contentHash(operations);
      if (change.approval.contentHash !== hash) throw new AppError("conflict", "The approval was for a different set of changes.");
      const before = seen.get(key);
      if (before) {
        if (before.hash !== hash) throw new AppError("conflict", "This key was already used for something else.");
        return before.result;
      }
      const result: ApplyResult = { created: [], updated: [] };
      const add = (externalId: string) => result.created.push({ externalId, status: "paused" });
      for (const [i, op] of operations.entries()) {
        const id = `${hash.slice(0, 8)}-${i}`;
        if (op.op === "set_destination_url") {
          find(op.adId).destinationUrl = op.url;
          result.updated.push(op.adId);
        } else if (op.op === "copy_campaign") {
          account.nodes.push({ ...find(op.sourceCampaignId), externalId: id, name: op.newName });
          add(id);
        } else {
          find(op.adGroupId);
          account.ads.set(id, { status: "paused", url: op.url, fields: op.fields });
          add(id);
        }
      }
      seen.set(key, { hash, result });
      return result;
    },
    readInsights: async (_conn, range) => account.nodes.filter((n) => n.kind === "ad").map((n) => ({ externalId: n.externalId, date: range.from, impressions: 1000, clicks: 20, conversions: 1 })),
    buildExport: async (variants) => [{ name: "mock.json", mime: "application/json", text: JSON.stringify(variants.map((v) => ({ id: v.id, content: v.content }))) }],
  };
}
