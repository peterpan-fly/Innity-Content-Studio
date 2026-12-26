import { signedIn } from "../../../server/http.ts";
import { server } from "../../../server/index.ts";

export const GET = (req: Request) => signedIn(req, (userId) => server().core.session(userId));
