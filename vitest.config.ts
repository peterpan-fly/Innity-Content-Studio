import { defineConfig } from "vitest/config";
export default defineConfig({
  test: { include: ["packages/**/*.test.ts", "tests/**/*.test.ts"], globalSetup: ["./tests/database.ts"], fileParallelism: false, testTimeout: 20_000 },
});
