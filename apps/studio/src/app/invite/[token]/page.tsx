import { headers } from "next/headers";
import { ROLE_LABEL, type EffectiveRole } from "@ics/schemas";
import { server } from "../../../server/index.ts";
import { InviteForm } from "./form.tsx";

export const metadata = { title: "Your invitation", referrer: "no-referrer" as const };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await server().core.invitation(token);
  if (!invite)
    return <main className="door"><h1>This invitation can't be used</h1><p>It has expired, was withdrawn, or was already accepted. Ask the person who sent it for a new one.</p></main>;
  const session = await server().auth.api.getSession({ headers: await headers() });
  const signedInAs = session?.user.email ?? null;
  return (
    <main className="door">
      <h1>Join {invite.workspace}</h1>
      <p>{invite.email} is invited as {ROLE_LABEL[invite.role as EffectiveRole].toLowerCase()}.</p>
      <InviteForm token={token} email={invite.email} hasAccount={invite.hasAccount} signedInAs={signedInAs} />
    </main>
  );
}
