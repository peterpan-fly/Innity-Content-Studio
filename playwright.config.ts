import { defineConfig } from "@playwright/test";
import { serverEnv } from "./e2e/env.ts";

// Runs the built studio and the worker against the test database, which is wiped first.
export default defineConfig({
  testDir: "e2e",
  workers: 2,
  timeout: 45_000,
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: serverEnv.BETTER_AUTH_URL, trace: "retain-on-failure", viewport: { width: 1280, height: 860 } },
  webServer: {
    command: "tsx e2e/reset.ts && concurrently -k \"pnpm --filter @ics/studio exec next start -p 3100\" \"pnpm --filter @ics/worker start\"",
    url: `${serverEnv.BETTER_AUTH_URL}/healthz`,
    env: serverEnv,
    timeout: 90_000,
  },
});
