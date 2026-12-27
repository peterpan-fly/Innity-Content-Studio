import { readJson, signedIn } from "../../../../../server/http.ts";
import { server } from "../../../../../server/index.ts";

/** Takes store keys, or removes them. Nothing here is logged or kept for a repeat. */
export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  signedIn(req, async (userId) => {
    const { id } = await params;
    const body = (await readJson(req)) as { disconnect?: unknown } | null;
    return body?.disconnect ? server().core.disconnectStore(userId, id, body.disconnect) : server().core.connectStore(userId, id, body);
  });
