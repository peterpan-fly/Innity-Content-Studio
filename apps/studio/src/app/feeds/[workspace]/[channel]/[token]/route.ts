import { server } from "../../../../../server/index.ts";

/** The product feed that Google or Meta reads. The address is the key, so a wrong one gets a plain 404. */
export async function GET(_req: Request, { params }: { params: Promise<{ workspace: string; channel: string; token: string }> }) {
  const { workspace, channel, token } = await params;
  const text = await server().core.publicFeed(workspace, channel, token);
  if (text === null) return new Response("Not found", { status: 404 });
  return new Response(text, { headers: { "content-type": channel === "google_merchant" ? "application/xml; charset=utf-8" : "text/csv; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", "x-content-type-options": "nosniff" } });
}
