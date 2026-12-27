import { AppError } from "@ics/schemas";
import { failure, pictureResponse } from "../../../../../../server/http.ts";
import { server, userIdFrom } from "../../../../../../server/index.ts";

export async function GET(req: Request, { params }: { params: Promise<{ id: string; picture: string }> }) {
  try {
    const userId = await userIdFrom(req.headers);
    if (!userId) throw new AppError("unauthenticated", "Sign in to continue.");
    const { id, picture } = await params;
    // A picture never changes, but the person's access can, so only their own browser keeps it.
    return pictureResponse(await server().core.picture(userId, id, picture), "private, max-age=3600");
  } catch (e) {
    return failure(e);
  }
}
