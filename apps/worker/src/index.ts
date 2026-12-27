import { aiStatus, createModel } from "@ics/ai";
import { createJobHandlers } from "@ics/core";
import { createWorkerDb, requireEnv } from "@ics/db";
import { createWorker } from "@ics/jobs";

const db = createWorkerDb(requireEnv("WORKER_DATABASE_URL"));
const ai = aiStatus(process.env);
const worker = createWorker(db, createJobHandlers({
  model: ai.ready ? createModel(ai.config) : null,
  storeSecret: process.env.CHANNEL_SECRET_KEY || null,
  // Only the browser tests set this, to read a website on their own machine.
  crawl: { allowPrivate: process.env.CRAWL_TEST_HOST ? [process.env.CRAWL_TEST_HOST] : [] },
}));
let running = true;
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => (running = false));

console.log(ai.ready ? `Worker ready. AI, unless Settings has another: ${ai.config.provider}, ${ai.config.model}.` : `Worker ready. AI comes from the Settings screen. ${ai.reason}`);
while (running) {
  const worked = await worker.runOnce().catch((e: Error) => {
    console.error("worker:", e.message);
    return false;
  });
  if (!worked) await new Promise((r) => setTimeout(r, 500));
}
await db.close();
