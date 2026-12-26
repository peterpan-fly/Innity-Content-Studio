import { PEOPLE } from "@ics/prototype";
import { demoMode } from "../../server/index.ts";
import { SignIn } from "./form.tsx";

export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const { invite } = await searchParams;
  return <SignIn invite={invite} people={demoMode() ? PEOPLE : []} />;
}
