import { jobHandlers } from "@ics/core";
import { createWorkerDb, requireEnv } from "@ics/db";
import { createWorker } from "@ics/jobs";

const db = createWorkerDb(requireEnv("WORKER_DATABASE_URL"));
const worker = createWorker(db, jobHandlers);
let running = true;
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => (running = false));

console.log("Worker ready.");
while (running) {
  const worked = await worker.runOnce().catch((e: Error) => {
    console.error("worker:", e.message);
    return false;
  });
  if (!worked) await new Promise((r) => setTimeout(r, 500));
}
await db.close();
