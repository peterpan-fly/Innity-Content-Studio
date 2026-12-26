import { idempotencyKey, readJson, signedIn } from "../../../server/http.ts";
import { server } from "../../../server/index.ts";

export const POST = (req: Request) => signedIn(req, async (userId) => server().core.account(userId, await readJson(req), idempotencyKey(req)));
