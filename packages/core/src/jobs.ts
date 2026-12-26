import { randomUUID } from "node:crypto";
import { schema } from "@ics/db";
import type { Handler } from "@ics/jobs";
import { run } from "@ics/prototype";
import { loadState, lockWorkspace, recordUsage, saveState } from "./state.ts";

export const GENERATE = "generate";

/** Background work. Each step commits on its own, so a restart carries on where it stopped. */
export const jobHandlers: Record<string, Handler> = {
  async [GENERATE](input, { job, step }) {
    const { runId, slug } = input as { runId: string; slug: string };
    for (let i = 0; ; i++) {
      const done = await step(`batch-${i}`, async (tx) => {
        await lockWorkspace(tx, job.workspaceId);
        const before = await loadState(tx, job.workspaceId);
        const { state, effects, result } = run(before, { type: "run.advance", runId }, {
          workspaceId: job.workspaceId, slug, now: new Date(), creditsLeft: 0, suspended: false, needsVerifiedDomain: false,
          newId: (p) => `${p}${randomUUID().replaceAll("-", "").slice(0, 12)}`, actor: { id: null, name: "Content Studio", permissions: ["edit"] },
        });
        await saveState(tx, job.workspaceId, before, state);
        await recordUsage(tx, job.workspaceId, effects.usage);
        for (const a of effects.audit) await tx.insert(schema.auditLog).values({ workspaceId: job.workspaceId, actorLabel: "Content Studio", ...a });
        return (result as { done: boolean }).done;
      });
      if (done) return { runId };
      await new Promise((r) => setTimeout(r, 400));
    }
  },
};
