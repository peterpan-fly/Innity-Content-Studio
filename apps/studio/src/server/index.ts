import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { aiStatus, createImageModel, createModel, imageStatus } from "@ics/ai";
import { createCore } from "@ics/core";
import { createAppDb, createAuthDb, requireEnv, schema } from "@ics/db";

function secret(name: string) {
  const value = requireEnv(name);
  if (!isLocal() && (value.length < 32 || value.startsWith("replace-me"))) throw new Error(`${name} needs a real random value.`);
  return value;
}
const isLocal = () => ["localhost", "127.0.0.1"].includes(new URL(requireEnv("BETTER_AUTH_URL")).hostname);

/** One-click sign-in as the sample people. The address check means a copied .env can't open a real server. */
export const demoMode = () => process.env.DEMO_MODE === "1" && isLocal();

function createAuth() {
  return betterAuth({
    baseURL: requireEnv("BETTER_AUTH_URL"),
    secret: secret("BETTER_AUTH_SECRET"),
    database: drizzleAdapter(createAuthDb(requireEnv("AUTH_DATABASE_URL")), { provider: "pg", schema }),
    // Accounts are only made from an invitation or by `pnpm admin:create`.
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12 },
    rateLimit: { enabled: true, storage: "database", window: 60, max: 100, customRules: { "/sign-in/email": { window: 60, max: demoMode() ? 100 : 10 } } },
    advanced: { database: { generateId: "uuid" } },
  });
}
const createServer = () => {
  const ai = aiStatus(process.env);
  const pictures = imageStatus(process.env);
  return {
    auth: createAuth(),
    core: createCore({ db: createAppDb(requireEnv("DATABASE_URL")), inviteSecret: secret("INVITE_SECRET"), baseUrl: requireEnv("BETTER_AUTH_URL"), model: ai.ready ? createModel(ai.config) : null, serverAi: ai.ready ? { provider: ai.config.provider, model: ai.config.model } : null, images: pictures.ready ? createImageModel(pictures.config) : null, serverImages: pictures.ready ? { provider: pictures.config.provider, model: pictures.config.model } : null, storeSecret: process.env.CHANNEL_SECRET_KEY ? secret("CHANNEL_SECRET_KEY") : null, allowPrivate: process.env.CRAWL_TEST_HOST ? [process.env.CRAWL_TEST_HOST] : [] }),
  };
};

// Made on first use, so `next build` needs no database, and kept across reloads in development.
const shared = globalThis as { icsServer?: ReturnType<typeof createServer> };
export const server = () => (shared.icsServer ??= createServer());

export async function userIdFrom(headers: Headers): Promise<string | null> {
  return (await server().auth.api.getSession({ headers }))?.user.id ?? null;
}
