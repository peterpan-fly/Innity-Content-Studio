import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const keyFrom = (secret: string) => createHash("sha256").update(`store-keys:${secret}`).digest();
/** Encrypts keys for one brand and channel. `where` is checked on opening, so a row moved to another brand is useless. */
export function seal(secret: string, where: string, data: unknown): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keyFrom(secret), iv).setAAD(Buffer.from(where));
  const body = Buffer.concat([c.update(JSON.stringify(data), "utf8"), c.final()]);
  return `v1.${Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url")}`;
}
export function unseal(secret: string, where: string, sealed: string): unknown {
  const raw = Buffer.from(sealed.replace(/^v1\./, ""), "base64url");
  const d = createDecipheriv("aes-256-gcm", keyFrom(secret), raw.subarray(0, 12)).setAAD(Buffer.from(where));
  d.setAuthTag(raw.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8"));
}
export const sealedFor = (workspaceId: string, channel: string) => `${workspaceId}:${channel}`;
