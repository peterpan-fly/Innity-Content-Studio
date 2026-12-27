import { randomUUID } from "node:crypto";
import { AppError, isAppError } from "@ics/schemas";
import { userIdFrom } from "./index.ts";

const STATUS: Record<AppError["code"], number> = { unauthenticated: 401, forbidden: 403, not_found: 404, conflict: 409, invalid: 422, limit: 429 };
const MAX_BODY = 1_000_000;

export function failure(e: unknown): Response {
  const requestId = randomUUID();
  if (isAppError(e)) return Response.json({ code: e.code, message: e.message, details: e.details, requestId }, { status: STATUS[e.code] });
  console.error(JSON.stringify({ requestId, error: e instanceof Error ? (e.stack ?? e.message) : String(e) }));
  return Response.json({ code: "internal", message: "Something went wrong on our side. Try again.", requestId }, { status: 500 });
}

export async function readJson(req: Request): Promise<unknown> {
  // Cookies travel with cross-site requests, so a write has to come from our own pages.
  if (req.headers.get("origin") !== new URL(process.env.BETTER_AUTH_URL!).origin) throw new AppError("forbidden", "This request came from another site.");
  const text = await req.text();
  if (text.length > MAX_BODY) throw new AppError("invalid", "That is too much at once. Send less than 1 MB.");
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError("invalid", "The request isn't valid JSON.");
  }
}

/** Wraps a route that needs a signed-in person. */
export async function signedIn(req: Request, fn: (userId: string) => Promise<unknown>): Promise<Response> {
  try {
    const userId = await userIdFrom(req.headers);
    if (!userId) throw new AppError("unauthenticated", "Sign in to continue.");
    return Response.json(await fn(userId), { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    return failure(e);
  }
}
/** Only types the database allows, and never anything a browser could run. */
export const pictureResponse = ({ mime, bytes }: { mime: string; bytes: Buffer }, cache: string) =>
  new Response(new Uint8Array(bytes), { headers: { "content-type": mime, "cache-control": cache, "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'" } });
/** INV-10: every write carries a key, so a retry never does the work twice. */
export function idempotencyKey(req: Request): string {
  const key = req.headers.get("idempotency-key");
  if (!key) throw new AppError("invalid", "Send an Idempotency-Key header with every change.");
  return key;
}
