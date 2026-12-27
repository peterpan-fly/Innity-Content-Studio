import type { AccountCommand, Session, WorkspaceAccount, WorkspaceSummary } from "@ics/schemas";
import type { Command, SamplePerson, State } from "@ics/prototype";

export interface WorkspaceData {
  summary: WorkspaceSummary;
  state: State;
  account: WorkspaceAccount;
}
/** What the screens need. The server and the in-browser prototype each provide one. */
export interface StudioApi {
  kind: "server" | "browser";
  session(): Promise<Session>;
  workspace(id: string): Promise<WorkspaceData>;
  command(id: string, cmd: Command): Promise<{ result: unknown }>;
  account(cmd: AccountCommand): Promise<unknown>;
  /** Sample people to look through the product as. Absent in production. */
  people?: SamplePerson[];
  become?(personId: string): Promise<void>;
  signOut?(): Promise<void>;
  reset?(): Promise<void>;
}

export function createServerApi(opts: Pick<StudioApi, "people" | "become" | "signOut"> = {}): StudioApi {
  async function call(path: string, body?: unknown) {
    const res = await fetch(`/v1${path}`, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({ code: "invalid", message: "The server didn't answer properly. Try again." }));
    if (res.status === 401) location.assign("/sign-in");
    if (!res.ok) throw Object.assign(new Error(data.message), { code: data.code });
    return data;
  }
  return {
    kind: "server",
    session: () => call("/session"),
    workspace: (id) => call(`/workspaces/${id}`),
    command: (id, cmd) => call(`/workspaces/${id}/commands`, cmd),
    account: (cmd) => call("/account", cmd),
    ...opts,
  };
}
