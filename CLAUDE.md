# Working in this repository

- Read `docs/PRD.md` for what to build and `docs/DECISIONS.md` for where this code departs from it.
- Commands: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm e2e`. Setup is in `README.md`.
- Every table with client data has `workspace_id` and a row-level security policy. Add a case to `tests/isolation.test.ts` with each new table.
- Go through `packages/core` for server work. Never query the database from `apps/studio`.
- "No access" and "doesn't exist" must look the same: a 404 with the same message.
- Demo clients (`workspace.demo`) never reach the web or a model. Real clients never get made-up content or results.
- Never hold a database transaction open during a crawl or a model call. Use `keepAlive` in jobs.
- Changing a prompt in `packages/ai/src/prompts` means raising its version.
- Approval belongs to one content hash. Any edit sends the output back to review. Agents never approve.
- Use `isAppError(e)`, not `instanceof AppError`. Next.js bundles the class more than once.
- `packages/prototype` runs in the browser too, so it can't import Node modules.
- Product facts in `seed/brands.ts` need a source URL. Never invent testimonials, awards or numbers.
- Interface text is plain English in full sentences.
