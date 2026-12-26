import type { PlatformRole, WorkspaceRole } from "@ics/schemas";
import { BRANDS } from "./brands.ts";

export const ORGANISATION = { id: "0f1a0000-0000-4000-8000-000000000000", name: "Duopharma Consumer Healthcare" };

export interface SamplePerson {
  id: string;
  name: string;
  email: string;
  job: string;
  what: string;
  platformRole?: PlatformRole;
  owner?: boolean;
  member?: Record<string, WorkspaceRole>;
  assigned?: string[];
}
const id = (n: number) => `0f1a00a${n}-0000-4000-8000-00000000000${n}`;

/** Made-up people, one for each way into the product. */
export const PEOPLE: SamplePerson[] = [
  { id: id(1), name: "Farah Idris", email: "farah@client.example", job: "Client: organisation owner", what: "Sees all four brands and can do everything.", owner: true },
  { id: id(2), name: "Aina Rahman", email: "aina@innity.example", job: "Innity: operator", what: "Runs the three managed brands. Can't approve, and can't see Iroro.", platformRole: "operator", assigned: ["flavettes", "champs", "eyeglo"] },
  { id: id(3), name: "Tan Mei Ling", email: "meiling@client.example", job: "Client: approver", what: "Reviews and approves the managed brands.", member: { flavettes: "approver", champs: "approver", eyeglo: "approver" } },
  { id: id(4), name: "Kumar Raj", email: "kumar@client.example", job: "Client: runs Iroro alone", what: "Self-service. Makes, approves and publishes for one brand.", member: { iroro: "workspace_admin" } },
  { id: id(5), name: "Daniel Wong", email: "daniel@innity.example", job: "Innity: platform admin", what: "Creates clients and assigns staff. Sees no client content.", platformRole: "platform_admin" },
  { id: id(6), name: "Jason Lee", email: "jason@innity.example", job: "Innity: unassigned operator", what: "Has no clients, so every brand is hidden.", platformRole: "operator" },
];
export const workspaceIdOf = (slug: string) => BRANDS.find((b) => b.slug === slug)!.id;
