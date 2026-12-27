import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

// The whole repository shares one .env file. Real environment variables win over it.
const env = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(env)) process.loadEnvFile(env);

export default {
  transpilePackages: ["@ics/core", "@ics/commerce", "@ics/db", "@ics/jobs", "@ics/adapters", "@ics/ai", "@ics/crawler", "@ics/platform-specs", "@ics/prototype", "@ics/schemas", "@ics/studio-ui"],
  serverExternalPackages: ["pg"],
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
      ],
    },
  ],
} satisfies NextConfig;
