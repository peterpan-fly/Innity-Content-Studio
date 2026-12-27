import { useState } from "react";
import type { WorkspaceSummary } from "@ics/schemas";
import { useStudio } from "../store.tsx";
import { Button, Dialog, Empty, Head, Input, Part, Select, Table, Tag } from "../ui.tsx";

export function Clients() {
  const { session, account } = useStudio();
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState<WorkspaceSummary | null>(null);
  if (session.me.platformRole !== "platform_admin") return <Empty title="This page is for platform admins" />;
  const current = edit && session.workspaces.find((w) => w.id === edit.id);
  return (
    <>
      <Head title="Clients" sub="Create clients, assign Innity staff and set limits. You can't see client content from here."><Button kind="main" onClick={() => setAdding(true)}>Add a client</Button></Head>
      <Part title="All brands">
        <Table head={["Brand", "Organisation", "Service", "Innity team", "Credits a month", ""]} rows={session.workspaces.map((w) => ({ key: w.id, cells: [<span key="b"><b>{w.name}</b> {w.writing === "demo" && <Tag>Demo</Tag>}</span>, w.organisation, <>{w.serviceMode === "managed" ? "Managed" : "Self-service"} {w.suspended && <Tag tone="bad">Suspended</Tag>}</>, session.assignments.filter((a) => a.workspaceId === w.id).map((a) => a.name).join(", ") || (w.serviceMode === "managed" ? "Nobody yet" : "By client grant only"), w.monthlyCredits.toLocaleString(), <Button key="e" onClick={() => setEdit(w)}>Manage</Button>] }))} />
      </Part>
      {adding && <Dialog title="Add a client" onClose={() => setAdding(false)}>
        <form onSubmit={async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; const ok = await account({ type: "client.create", organisation: f.organisation!, brand: f.brand!, website: f.website!, serviceMode: f.mode as "managed", ownerEmail: f.email! }, `${f.brand} is ready. The owner's invitation is pending.`); if (ok) setAdding(false); }}>
          <Input label="Organisation" name="organisation" required />
          <Input label="Brand" name="brand" required />
          <Input label="Website" name="website" type="url" placeholder="https://" required />
          <Select label="Service" name="mode"><option value="managed">Managed: Innity's team runs it</option><option value="self_service">Self-service: the client runs it</option></Select>
          <Input label="Owner's email" name="email" type="email" required hint="They get an invitation to join as organisation owner." />
          <Button kind="main" type="submit">Create the client</Button>
        </form>
      </Dialog>}
      {current && <Dialog title={current.name} onClose={() => setEdit(null)}>
        <h3>Innity team</h3>
        {current.serviceMode === "managed" ? session.staff.filter((p) => p.platformRole === "operator").map((p) => {
          const on = session.assignments.some((a) => a.workspaceId === current.id && a.id === p.id);
          return <label className="check" key={p.id}><input type="checkbox" checked={on} onChange={() => void account({ type: on ? "staff.unassign" : "staff.assign", workspaceId: current.id, userId: p.id }, on ? `${p.name} can no longer open ${current.name}.` : `${p.name} can now open ${current.name}.`)} /><span>{p.name}</span></label>;
        }) : <p>This client runs itself. It can grant Innity support access for a limited time from its own People page.</p>}
        <form onSubmit={(e) => { e.preventDefault(); void account({ type: "limits.set", workspaceId: current.id, monthlyCredits: Number(new FormData(e.currentTarget).get("credits")) }, "Limit saved."); }}>
          <Input label="Credits a month" name="credits" type="number" min={0} defaultValue={current.monthlyCredits} />
          <Button type="submit">Save the limit</Button>
        </form>
        <h3>Abuse control</h3>
        <p>Suspending stops new work. Live pages keep serving.</p>
        <Button kind="danger" onClick={() => void account({ type: "workspace.suspend", workspaceId: current.id, suspended: !current.suspended })}>{current.suspended ? "Lift the suspension" : "Suspend this client"}</Button>
      </Dialog>}
    </>
  );
}
