"use client";
import { useState } from "react";
import type { SamplePerson } from "@ics/prototype";
import { SAMPLE_PASSWORD, signIn } from "../sign-in-as.ts";

export function SignIn({ people, invite }: { people: SamplePerson[]; invite?: string }) {
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  async function enter(email: string, password: string) {
    setBusy(true);
    setProblem("");
    try {
      await signIn(email, password);
      location.assign(invite ? `/invite/${encodeURIComponent(invite)}` : "/");
    } catch (e) {
      setProblem((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <main className="door">
      <h1>Sign in to Content Studio</h1>
      <form method="post" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void enter(String(f.get("email")), String(f.get("password"))); }}>
        <label className="field"><span>Email</span><input name="email" type="email" autoComplete="username" required /></label>
        <label className="field"><span>Password</span><input name="password" type="password" autoComplete="current-password" required /></label>
        {problem && <p role="alert" className="bad-news">{problem}</p>}
        <button className="btn main" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
      {people.length > 0 && (
        <section aria-labelledby="sample">
          <h2 id="sample">Or look around as a sample person</h2>
          <div className="people">{people.map((p) => <button key={p.id} disabled={busy} onClick={() => void enter(p.email, SAMPLE_PASSWORD)}><b>{p.name}</b><span>{p.job}</span><small>{p.what}</small></button>)}</div>
        </section>
      )}
    </main>
  );
}
