import { pictureResponse } from "../../../../../../server/http.ts";
import { server } from "../../../../../../server/index.ts";

/** A picture on a live page. Drafts and other clients' pictures get the same plain 404 as a wrong address. */
export async function GET(_req: Request, { params }: { params: Promise<{ workspace: string; page: string; picture: string }> }) {
  const { workspace, page, picture } = await params;
  const found = await server().core.publicPicture(workspace, page, picture);
  // Short, so an unpublished page's picture is gone within a minute (REV-05).
  return found ? pictureResponse(found, "public, max-age=60") : new Response("Not found", { status: 404 });
}
