import { createHmac, timingSafeEqual } from "node:crypto";

const sign = (secret: string, id: string) => createHmac("sha256", secret).update(`invite:${id}`).digest("base64url");
/** The link is signed, so the database never holds anything that could be used to join. */
export const inviteToken = (secret: string, id: string) => `${id}.${sign(secret, id)}`;
export function readInviteToken(secret: string, token: string): string | null {
  const [id = "", signature = ""] = token.split(".");
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const expected = Buffer.from(sign(secret, id));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given) ? id : null;
}
