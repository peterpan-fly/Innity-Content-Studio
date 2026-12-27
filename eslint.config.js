import hooks from "eslint-plugin-react-hooks";
import ts from "typescript-eslint";

// Which packages each package may import. Anything else breaks the layering in docs/DECISIONS.md.
const ALLOWED = {
  schemas: [],
  "platform-specs": [],
  db: [],
  jobs: ["db"],
  adapters: ["schemas"],
  prototype: ["schemas", "platform-specs"],
  "studio-ui": ["schemas", "platform-specs", "prototype"],
  crawler: ["schemas"],
  ai: ["schemas", "platform-specs"],
  commerce: ["schemas", "prototype", "crawler"],
  core: ["schemas", "db", "jobs", "adapters", "prototype", "crawler", "ai", "commerce"],
};
const layers = Object.entries(ALLOWED).map(([name, allowed]) => ({
  files: [`packages/${name}/src/**`],
  ignores: ["**/*.test.ts"],
  rules: {
    "no-restricted-imports": ["error", { patterns: [{ group: ["@ics/*", ...[...allowed, name].flatMap((a) => [`!@ics/${a}`])], message: `packages/${name} may not import this package.` }] }],
  },
}));

export default ts.config(
  { ignores: ["**/node_modules", "**/.next", "dist", "**/next-env.d.ts", "test-results", "playwright-report"] },
  ts.configs.recommended,
  { files: ["**/*.tsx"], plugins: { "react-hooks": hooks }, rules: hooks.configs.recommended.rules },
  { rules: { "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }] } },
  ...layers,
);
