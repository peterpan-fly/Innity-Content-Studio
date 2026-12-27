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
  CHANNEL_SECRET_KEY: "only-for-the-browser-tests-5678901234",
  // Real clients read the made-up site in fixtures/site and get recorded AI answers.
  AI_PROVIDER: "recorded",
  IMAGE_PROVIDER: "recorded",
  CRAWL_TEST_HOST: "127.0.0.1:4310",
};
