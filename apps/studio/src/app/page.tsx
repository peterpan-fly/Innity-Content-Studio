import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { PEOPLE } from "@ics/prototype";
import { demoMode, userIdFrom } from "../server/index.ts";
import { Studio } from "./studio.tsx";

export default async function Page() {
  if (!(await userIdFrom(await headers()))) redirect("/sign-in");
  return <Studio people={demoMode() ? PEOPLE : undefined} />;
}
