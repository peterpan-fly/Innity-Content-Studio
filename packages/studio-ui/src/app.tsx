import { useState } from "react";
import { ROLE_LABEL } from "@ics/schemas";
import { isBlocked } from "@ics/prototype";
import type { StudioApi } from "./api.ts";
import { Account, Connections, People } from "./screens/admin.tsx";
import { Brand } from "./screens/brand.tsx";
import { CampaignScreen, Campaigns } from "./screens/campaigns.tsx";
import { Clients, Home, Overview } from "./screens/home.tsx";
import { Prompts } from "./screens/prompts.tsx";
import { Calendar, Publish } from "./screens/publish.tsx";
import { Results } from "./screens/results.tsx";
import { BasePage, Pack, Review, Shared } from "./screens/review.tsx";
import { StudioProvider, go, href, useStudio } from "./store.tsx";
import { Button, Dialog, Empty } from "./ui.tsx";

const NAV = [["overview", "Overview"], ["brand", "Brand brain"], ["page", "Original page"], ["campaigns", "Campaigns"], ["prompts", "Prompts"], ["review", "Review"], ["publish", "Publish"], ["calendar", "Calendar"], ["results", "Results"], ["connections", "Connections"], ["people", "People"], ["account", "Plan and service"]] as const;

export function App({ api, version = 0 }: { api: StudioApi; version?: number }) {
  return <StudioProvider api={api} version={version}><Shell /></StudioProvider>;
}
function Shell() {
  const { api, route, session, data, missing, can } = useStudio();
  const [menu, setMenu] = useState(false);
  const [who, setWho] = useState(false);
  const theme = data?.state.brand.brand?.theme;
  const open = session.workspaces.filter((w) => w.access);
  const waiting = data ? new Set(Object.values(data.state.variant).filter((v) => v.status === "needs_review").map((v) => v.packId)).size : 0;
  const fix = data ? Object.values(data.state.variant).filter((v) => v.status === "needs_review" && isBlocked(v)).length : 0;
  const access = data?.summary.access;
  return (
    <div className="app" style={theme ? { ["--side" as string]: theme.deep, ["--brand" as string]: theme.main, ["--brand-accent" as string]: theme.accent } : undefined}>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
      <aside className={menu ? "side open" : "side"}>
        <div className="top"><a className="logo" href="#home">Innity <b>Content Studio</b></a><button className="burger" aria-expanded={menu} onClick={() => setMenu(!menu)}>Menu</button></div>
        <nav aria-label="Main" onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setMenu(false); }}>
          <a href="#home" aria-current={route.screen === "home" && !route.ws ? "page" : undefined}>All brands</a>
          {session.me.platformRole === "platform_admin" && <a href="#clients" aria-current={route.screen === "clients" ? "page" : undefined}>Clients</a>}
          {open.length > 0 && <label className="switch"><span>Brand</span><select id="brand-switch" value={route.ws ?? ""} onChange={(e) => { setMenu(false); go(e.target.value ? href(e.target.value, NAV.some(([k]) => k === route.screen) ? route.screen : "overview") : "#home"); }}><option value="">Choose a brand</option>{open.map((w) => <option key={w.id} value={w.slug}>{w.name}</option>)}</select></label>}
          {data && NAV.filter(([k]) => k !== "account" || can("admin")).map(([k, n]) => <a key={k} href={href(data.summary.slug, k)} aria-current={route.screen === k || (k === "review" && ["pack", "shared"].includes(route.screen)) ? "page" : undefined}>{n}{k === "review" && waiting > 0 && <i className={fix ? "bad" : ""}>{waiting}</i>}</a>)}
        </nav>
        <button className="me" onClick={() => setWho(true)}><b>{session.me.name}</b><span>{access ? ROLE_LABEL[access.role] : session.me.platformRole ? ROLE_LABEL[session.me.platformRole] : "Client"}</span></button>
      </aside>
      <main id="main" tabIndex={-1}>
        {data && <div className="where"><b>{data.summary.name}</b><span>{data.summary.organisation}</span><span>{data.summary.serviceMode === "managed" ? "Managed by Innity" : "Self-service"}</span>{data.summary.suspended && <span className="stop">Suspended</span>}{access?.via === "grant" && <span className="stop">Support access, logged</span>}</div>}
        {route.ws ? data ? <Screen key={`${route.ws}${route.screen}${route.id}`} /> : missing ? <Empty title="That brand wasn't found"><p>It may not exist, or you may not have access. Either way it looks the same from here.</p><a className="btn main" href="#home">See your brands</a></Empty> : <p role="status">Loading…</p> : route.screen === "clients" ? <Clients /> : <Home />}
        {api.people && data?.summary.writing !== "real" && data?.summary.writing !== "off" && <footer>Sample data for demonstration. People, results and approval numbers are made up. Product facts come from public pages, and pictures and colours stand in for the real brand assets.</footer>}
      </main>
      {who && <Who onClose={() => setWho(false)} />}
    </div>
  );
}
function Screen() {
  const { route: { screen, id } } = useStudio();
  switch (screen) {
    case "overview": return <Overview />;
    case "brand": return <Brand />;
    case "page": return <BasePage />;
    case "campaigns": return id ? <CampaignScreen id={id} /> : <Campaigns />;
    case "prompts": return <Prompts />;
    case "review": return <Review filter={id} />;
    case "shared": return <Shared id={id ?? ""} />;
    case "pack": return <Pack unitId={id ?? ""} />;
    case "publish": return <Publish />;
    case "calendar": return <Calendar />;
    case "results": return <Results />;
    case "connections": return <Connections />;
    case "people": return <People />;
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
