import { server } from "../../../../../server/index.ts";

/** The product feed that Google or Meta reads. The address is the key, so a wrong one gets a plain 404. */
export async function GET(_req: Request, { params }: { params: Promise<{ workspace: string; channel: string; token: string }> }) {
  const { workspace, channel, token } = await params;
  const feed = await server().core.publicFeed(workspace, channel, token);
  if (!feed) return new Response("Not found", { status: 404 });
  return new Response(feed.text, { headers: { "content-type": feed.mime, "cache-control": "no-store", "x-robots-tag": "noindex", "x-content-type-options": "nosniff" } });
}
