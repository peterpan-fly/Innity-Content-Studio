import type { AccountCommand, Session, SettingsCommand, SettingsView, WorkspaceAccount, WorkspaceSummary } from "@ics/schemas";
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
  /** Where a made picture is read from. The browser draws its own. */
  pictureUrl?(workspaceId: string, id: string): string;
  /** Connects or disconnects a real client's store. Absent in the browser, which never takes keys. */
  store?(id: string, body: Record<string, unknown>): Promise<unknown>;
  account(cmd: AccountCommand): Promise<unknown>;
  /** Innity's own settings, for platform admins. Keys go in and never come back. */
  settings(): Promise<SettingsView>;
  changeSettings(cmd: SettingsCommand): Promise<unknown>;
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
    pictureUrl: (id, picture) => `/v1/workspaces/${id}/pictures/${encodeURIComponent(picture)}`,
    store: (id, body) => call(`/workspaces/${id}/stores`, body),
    account: (cmd) => call("/account", cmd),
    settings: () => call("/settings"),
    changeSettings: (cmd) => call("/settings", cmd),
    ...opts,
  };
}
