import { readJson, signedIn } from "../../../../../server/http.ts";
import { server } from "../../../../../server/index.ts";

// These take or remove store keys, so nothing here is logged or saved for a repeat.
export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  signedIn(req, async (userId) => server().core.connectStore(userId, (await params).id, await readJson(req)));
export const DELETE = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  signedIn(req, async (userId) => server().core.disconnectStore(userId, (await params).id, new URL(req.url).searchParams.get("channel")));
