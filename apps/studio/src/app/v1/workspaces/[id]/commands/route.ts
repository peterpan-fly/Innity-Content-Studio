import { idempotencyKey, readJson, signedIn } from "../../../../../server/http.ts";
import { server } from "../../../../../server/index.ts";

export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  signedIn(req, async (userId) => server().core.command(userId, (await params).id, await readJson(req), idempotencyKey(req)));
