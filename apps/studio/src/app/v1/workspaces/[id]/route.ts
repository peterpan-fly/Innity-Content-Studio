import { signedIn } from "../../../../server/http.ts";
import { server } from "../../../../server/index.ts";

export const GET = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  signedIn(req, async (userId) => server().core.workspace(userId, (await params).id));
