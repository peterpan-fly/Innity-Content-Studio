"use client";
import { useState } from "react";
import { signIn } from "../../sign-in-as.ts";
import { accept, createAccount, type Outcome } from "./actions.ts";

export function InviteForm({ token, email, hasAccount, signedInAs }: { token: string; email: string; hasAccount: boolean; signedInAs: string | null }) {
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<Outcome>, then?: () => Promise<void>) {
    setBusy(true);
    setProblem("");
    try {
      const outcome = await fn();
      if (!outcome.ok) throw new Error(outcome.message);
      await then?.();
      location.assign("/");
    } catch (e) {
      setProblem((e as Error).message);
      setBusy(false);
    }
  }
  const alert = problem && <p role="alert" className="bad-news">{problem}</p>;
  if (signedInAs && signedInAs.toLowerCase() !== email.toLowerCase())
    return <p>You are signed in as {signedInAs}. Sign out first, then open this link again.</p>;
  if (signedInAs) return <>{alert}<button className="btn main" disabled={busy} onClick={() => void run(() => accept(token))}>Accept the invitation</button></>;
  if (hasAccount) return <a className="btn main" href={`/sign-in?invite=${encodeURIComponent(token)}`}>Sign in to accept</a>;
  return (
    <form method="post" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); const password = String(f.get("password")); void run(() => createAccount(token, f.get("name"), password), () => signIn(email, password)); }}>
      <label className="field"><span>Your name</span><input name="name" autoComplete="name" required maxLength={100} /></label>
      <label className="field"><span>Choose a password</span><input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} /><small>At least 12 characters.</small></label>
      {alert}
      <button className="btn main" disabled={busy}>{busy ? "Creating…" : "Create account and join"}</button>
    </form>
  );
}
