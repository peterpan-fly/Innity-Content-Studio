import { useState } from "react";
import { ROLE_LABEL } from "@ics/schemas";
import { stepOf } from "@ics/prototype";
import type { StudioApi } from "./api.ts";
import { Account, Connections, People } from "./screens/admin.tsx";
import { Brand } from "./screens/brand.tsx";
import { CampaignScreen, Campaigns } from "./screens/campaigns.tsx";
import { Approvals, Decisions, Manage, Operations, Overview, Rules, Workflow } from "./screens/dashboard.tsx";
import { ListingQueue, ProductStudio, SalesChannels, listingsToApprove } from "./screens/products.tsx";
import { Prompts } from "./screens/prompts.tsx";
import { Calendar, Publish } from "./screens/publish.tsx";
import { Results } from "./screens/results.tsx";
import { Pack, Review, Shared } from "./screens/review.tsx";
import { Settings } from "./screens/settings.tsx";
import { StudioScreen } from "./screens/studios.tsx";
import { StudioProvider, go, href, useStudio } from "./store.tsx";
import { Button, Dialog, Empty } from "./ui.tsx";

const DASHBOARD = [["overview", "Overview"], ["approvals", "Approvals"], ["workflow", "Workflow"], ["operations", "Operations"], ["manage", "Manage"]] as const;
const STUDIOS = [["pages", "Landing page studio"], ["posts", "Social post studio"], ["ads", "Ads studio"], ["products", "Product studio"]] as const;
const BRAND = [["campaigns", "Campaigns"], ["prompts", "Prompts"], ["brand", "Brand brain"], ["results", "Results"]] as const;
/** The screens inside each part of the dashboard. The ones marked true also work across every brand. */
const TABS: Record<string, [screen: string, name: string, everyBrand: boolean][]> = {
  approvals: [["approvals", "Queue", true], ["review", "By pack", false], ["decisions", "Decisions", true]],
  operations: [["operations", "Status", true], ["publish", "Publish and export", false], ["calendar", "Calendar", false]],
  products: [["products", "Products", true], ["channels", "Sales channels", false]],
  manage: [["manage", "Clients", true], ["settings", "Settings", true], ["people", "People", false], ["connections", "Connections", false], ["rules", "Workflow rules", false], ["account", "Plan and service", false]],
};
const PARENT: Record<string, string> = { ...Object.fromEntries(Object.entries(TABS).flatMap(([k, tabs]) => tabs.map(([s]) => [s, k]))), pack: "approvals", shared: "approvals", page: "pages" };
const EVERY_BRAND = new Set<string>([...[...DASHBOARD, ...STUDIOS].map(([k]) => k), "decisions", "settings"]);

export function App({ api, version = 0 }: { api: StudioApi; version?: number }) {
  return <StudioProvider api={api} version={version}><Shell /></StudioProvider>;
}
function Shell() {
  const { api, route, session, data, boards, missing, can } = useStudio();
  const [menu, setMenu] = useState(false);
  const [who, setWho] = useState(false);
  const theme = data?.state.brand.brand?.theme;
  const open = session.workspaces.filter((w) => w.access);
  const waiting = boards?.reduce((n, d) => n + Object.values(d.state.variant).filter((v) => ["approve", "check"].includes(stepOf(d.state, v) ?? "")).length + listingsToApprove(d.state).length, 0) ?? 0;
  const section = PARENT[route.screen] ?? route.screen;
  const tabs = (TABS[section] ?? []).filter(([k, , every]) => (k === "settings" ? !route.ws && session.me.platformRole === "platform_admin" : route.ws ? k !== "manage" && (k !== "account" || can("admin")) : every));
  const links = (items: readonly (readonly [string, string])[]) => items.map(([k, n]) => <a key={k} href={href(route.ws, k === "manage" && route.ws ? "people" : k)} aria-current={section === k ? "page" : undefined}>{n}{k === "approvals" && waiting > 0 && <i>{waiting}</i>}</a>);
  const access = data?.summary.access;
  return (
    <div className="app" style={theme ? { ["--side" as string]: theme.deep, ["--brand" as string]: theme.main, ["--brand-accent" as string]: theme.accent } : undefined}>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
      <aside className={menu ? "side open" : "side"}>
        <div className="top"><a className="logo" href="#home">Innity <b>Content Studio</b></a><button className="burger" aria-expanded={menu} onClick={() => setMenu(!menu)}>Menu</button></div>
        <nav aria-label="Main" onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setMenu(false); }}>
          {open.length > 0 && <label className="switch"><span>Brand</span><select id="brand-switch" value={route.ws ?? ""} onChange={(e) => { setMenu(false); const to = e.target.value; go(to ? href(to, section === "manage" ? "people" : route.id || route.screen === "page" ? section : route.screen) : href(null, EVERY_BRAND.has(route.screen) ? route.screen : EVERY_BRAND.has(section) ? section : "overview")); }}><option value="">All brands</option>{open.map((w) => <option key={w.id} value={w.slug}>{w.name}</option>)}</select></label>}
          <h2>Admin dashboard</h2>{links(DASHBOARD)}
          {open.length > 0 && <><h2>Studios</h2>{links(STUDIOS)}</>}
          {data && <><h2>{data.summary.name}</h2>{links(BRAND)}</>}
        </nav>
        <button className="me" onClick={() => setWho(true)}><b>{session.me.name}</b><span>{access ? ROLE_LABEL[access.role] : session.me.platformRole ? ROLE_LABEL[session.me.platformRole] : "Client"}</span></button>
      </aside>
      <main id="main" tabIndex={-1}>
        {data && <div className="where"><b>{data.summary.name}</b><span>{data.summary.organisation}</span><span>{data.summary.serviceMode === "managed" ? "Managed by Innity" : "Self-service"}</span>{data.summary.suspended && <span className="stop">Suspended</span>}{access?.via === "grant" && <span className="stop">Support access, logged</span>}</div>}
        {tabs.length > 1 && <nav className="subnav" aria-label={[...DASHBOARD, ...STUDIOS].find(([k]) => k === section)?.[1]}>{tabs.map(([k, n]) => <a key={k} href={href(route.ws, k)} aria-current={route.screen === k ? "page" : undefined}>{n}</a>)}</nav>}
        {route.ws && missing ? <Empty title="That brand wasn't found"><p>It may not exist, or you may not have access. Either way it looks the same from here.</p><a className="btn main" href="#home">See your brands</a></Empty> : boards ? <Screen key={`${route.ws}${route.screen}${route.id}`} /> : <p role="status">Loading…</p>}
        {api.people && (boards ?? []).some((d) => d.summary.writing === "demo") && <footer>Sample data for demonstration. People, results, prices, stock, product codes, and approval and registration numbers are made up. Product facts come from public pages, and pictures and colours stand in for the real brand assets.</footer>}
      </main>
      {who && <Who onClose={() => setWho(false)} />}
    </div>
  );
}
function Screen() {
  const { data, route: { ws, screen, id } } = useStudio();
  switch (screen) {
    case "overview": return <Overview />;
    case "approvals": return <><Approvals start={id} /><ListingQueue /></>;
    case "decisions": return <Decisions />;
    case "workflow": return <Workflow />;
    case "operations": return <Operations />;
    case "manage": return ws ? <People /> : <Manage />;
    case "settings": return <Settings />;
    case "products": return <ProductStudio id={id} />;
    case "ads": case "posts": case "pages": return <StudioScreen studio={screen} id={id} />;
  }
  // Everything below belongs to one brand.
  if (!data) return <Empty title="Choose a brand first"><p>This screen shows one brand at a time.</p></Empty>;
  switch (screen) {
    case "brand": return <Brand />;
    case "page": return <StudioScreen studio="pages" id="original" />;
    case "campaigns": return id ? <CampaignScreen id={id} /> : <Campaigns />;
    case "prompts": return <Prompts />;
    case "review": return <Review filter={id} />;
    case "shared": return <Shared id={id ?? ""} />;
    case "pack": return <Pack unitId={id ?? ""} />;
    case "publish": return <Publish />;
    case "channels": return <SalesChannels />;
    case "calendar": return <Calendar />;
    case "results": return <Results />;
    case "connections": return <Connections />;
    case "people": return <People />;
    case "rules": return <Rules />;
    case "account": return <Account />;
    default: return <Empty title="There is no such page" />;
  }
}
function Who({ onClose }: { onClose: () => void }) {
  const { api, session, refresh, say } = useStudio();
  const [reset, setReset] = useState(false);
  return (
    <Dialog title={api.people ? "Look through someone else's eyes" : session.me.name} onClose={onClose}>
      {api.people && <><p>Each person sees a different product. These people are made up.</p><div className="people">{api.people.map((p) => <button key={p.id} aria-pressed={p.id === session.me.id} onClick={async () => { await api.become!(p.id); go("#home"); await refresh(); onClose(); say(`You are now ${p.name}.`); }}><b>{p.name}</b><span>{p.job}</span><small>{p.what}</small></button>)}</div></>}
      <div className="actions">{api.signOut && <Button onClick={() => void api.signOut!()}>Sign out</Button>}{api.reset && (reset ? <Button kind="danger" onClick={async () => { await api.reset!(); go("#home"); await refresh(); onClose(); say("The sample is back to how it started."); }}>Yes, undo all my changes</Button> : <Button kind="quiet" onClick={() => setReset(true)}>Start the sample again</Button>)}</div>
    </Dialog>
  );
}
