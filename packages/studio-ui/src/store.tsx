/* eslint-disable react-hooks/refs -- `latest` is only read inside refresh(), never while rendering. */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AccountCommand, Permission, Session } from "@ics/schemas";
import { drawingNow, readingNow, syncingNow, workflowOf, type Command } from "@ics/prototype";
import type { StudioApi, WorkspaceData } from "./api.ts";

export interface Route { ws: string | null; screen: string; id?: string }
/** Addresses look like #flavettes-campaigns-cfa: plain words, so a link always survives. */
export function readRoute(hash: string): Route {
  const [a = "", b, id] = decodeURIComponent(hash.replace(/^#/, "")).split("-");
  if (!a || a === "home") return { ws: null, screen: "overview" };
  if (a === "clients") return { ws: null, screen: "manage" };
  // "all" stands for every brand the person can open.
  if (a === "all") return { ws: null, screen: b ?? "overview", id };
  return { ws: a, screen: b ?? "overview", id };
}
export const href = (ws: string | null, screen = "overview", id?: string) => (!ws && screen === "overview" ? "#home" : `#${[ws ?? "all", screen, id].filter(Boolean).join("-")}`);
export function go(to: string) { location.hash = to; }

interface Store {
  api: StudioApi;
  session: Session;
  route: Route;
  /** The open brand. Null while looking at every brand. */
  data: WorkspaceData | null;
  /** What the dashboard works on: the open brand, or every brand the person can open. Null while loading. */
  boards: WorkspaceData[] | null;
  missing: boolean;
  /** Runs a content command, refreshes the screen and shows any problem. Resolves to undefined on failure. */
  send<T = unknown>(cmd: Command, done?: string): Promise<T | undefined>;
  sendTo<T = unknown>(workspaceId: string, cmd: Command, done?: string): Promise<T | undefined>;
  account<T = unknown>(cmd: AccountCommand, done?: string): Promise<T | undefined>;
  can(p: Permission): boolean;
  refresh(): Promise<void>;
  say(text: string, bad?: boolean): void;
}
const Ctx = createContext<Store | null>(null);
export function useStudio() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStudio needs a provider");
  return s;
}
/** For screens inside a workspace, where the data is always loaded. */
export function useWorkspace() {
  const s = useStudio();
  const id = s.data!.summary.id;
  const { pictureUrl } = s.api;
  return { ...s, pictureUrl: pictureUrl && ((picture: string) => pictureUrl(id, picture)), data: s.data!, state: s.data!.state, ws: s.data!.summary, brand: s.data!.state.brand.brand!, link: (screen?: string, id?: string) => href(s.data!.summary.slug, screen, id) };
}

/** Shows one brand's content inside a screen that covers several, with that brand's own permissions. */
export function WorkspaceScope({ data, children }: { data: WorkspaceData; children: ReactNode }) {
  const s = useStudio();
  const value: Store = { ...s, data, send: (cmd, done) => s.sendTo(data.summary.id, cmd, done), can: (p) => data.summary.access?.permissions.includes(p) ?? false };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function StudioProvider({ api, version, children }: { api: StudioApi; version: number; children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loaded, setLoaded] = useState<{ scope: string | null; list: WorkspaceData[] } | null>(null);
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState("");
  const [route, setRoute] = useState<Route>(() => readRoute(typeof location === "undefined" ? "" : location.hash));
  const [toast, setToast] = useState<{ text: string; bad: boolean; n: number } | null>(null);
  const latest = useRef(0);
  const say = useCallback((text: string, bad = false) => setToast({ text, bad, n: Date.now() }), []);

  useEffect(() => {
    const on = () => { setRoute(readRoute(location.hash)); scrollTo(0, 0); };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.bad ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const refresh = useCallback(async () => {
    const turn = ++latest.current;
    try {
      const s = await api.session();
      const open = s.workspaces.filter((x) => x.access && (!route.ws || x.slug === route.ws));
      const list = await Promise.all(open.map((w) => api.workspace(w.id)));
      if (turn !== latest.current) return; // A newer refresh has started.
      setSession(s);
      setLoaded({ scope: route.ws, list });
      setMissing(Boolean(route.ws && !open.length));
      setFailed("");
    } catch (e) {
      if (turn === latest.current) setFailed((e as Error).message);
    }
  }, [api, route.ws]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads from the server; state changes after the answer
  useEffect(() => { void refresh(); }, [refresh, version]);

  // The server does generation in the background, so keep looking while a run is going.
  const running = loaded?.list.some((d) => Object.values(d.state.run).some((r) => r.status === "running") || Boolean(readingNow(d.state, new Date()) || syncingNow(d.state, null, new Date())) || drawingNow(d.state, new Date())) ?? false;
  // Some work starts by itself: a new client's website, and a plan that waits for a key. Look now and then until it does.
  const expected = loaded?.list.some((d) => workflowOf(d.state).auto !== false
    && (Object.values(d.state.campaign).some((c) => c.plan.waiting) || (d.summary.writing !== "demo" && !d.state.brand.brand?.crawledAt && !Object.keys(d.state.crawl).length))) ?? false;
  useEffect(() => {
    if (!(running || expected) || api.kind !== "server") return;
    const t = setInterval(() => void refresh(), running ? 900 : 5000);
    return () => clearInterval(t);
  }, [running, expected, api, refresh]);

  const store = useMemo<Store | null>(() => {
    if (!session) return null;
    const attempt = async <T,>(work: () => Promise<T>, done?: string) => {
      try {
        const r = await work();
        await refresh();
        if (done) say(done);
        return r;
      } catch (e) {
        say((e as Error).message, true);
        await refresh();
        return undefined;
      }
    };
    const boards = loaded?.scope === route.ws ? loaded.list : null;
    const data = route.ws ? (boards?.[0] ?? null) : null;
    const sendTo = async <T,>(id: string, cmd: Command, done?: string) => (await attempt(() => api.command(id, cmd), done))?.result as T | undefined;
    return {
      api, session, route, data, boards, missing, refresh, say, sendTo,
      send: <T,>(cmd: Command, done?: string) => sendTo<T>(data!.summary.id, cmd, done),
      account: <T,>(cmd: AccountCommand, done?: string) => attempt(() => api.account(cmd) as Promise<T>, done),
      can: (p) => data?.summary.access?.permissions.includes(p) ?? false,
    };
  }, [api, session, route, loaded, missing, refresh, say]);

  if (!store) return <div className="splash" role="status">{failed || "Opening Content Studio…"}{failed && <button className="btn" onClick={() => void refresh()}>Try again</button>}</div>;
  return (
    <Ctx.Provider value={store}>
      {children}
      <div className="toasts" role="status" aria-live="polite">{toast && <div key={toast.n} className={toast.bad ? "toast bad" : "toast"}>{toast.text}<button onClick={() => setToast(null)} aria-label="Close message">×</button></div>}</div>
    </Ctx.Provider>
  );
}
