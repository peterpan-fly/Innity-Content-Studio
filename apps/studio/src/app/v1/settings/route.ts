import { readJson, signedIn } from "../../../server/http.ts";
import { server } from "../../../server/index.ts";

export const GET = (req: Request) => signedIn(req, (userId) => server().core.settings(userId));
/** May carry a key, so nothing here is logged or kept for a repeat. */
export const POST = (req: Request) => signedIn(req, async (userId) => server().core.changeSettings(userId, await readJson(req)));
