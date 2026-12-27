import { urls } from "../tests/database.ts";

export const serverEnv = {
  MIGRATE_DATABASE_URL: urls.owner,
  DATABASE_URL: urls.app,
  AUTH_DATABASE_URL: urls.auth,
  WORKER_DATABASE_URL: urls.worker,
  BETTER_AUTH_URL: "http://localhost:3100",
  BETTER_AUTH_SECRET: "only-for-the-browser-tests-0123456789",
  INVITE_SECRET: "only-for-the-browser-tests-9876543210",
  DEMO_MODE: "1",
};
