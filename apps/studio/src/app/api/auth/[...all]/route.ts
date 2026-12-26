import { server } from "../../../../server/index.ts";

const handle = (req: Request) => server().auth.handler(req);
export { handle as GET, handle as POST };
