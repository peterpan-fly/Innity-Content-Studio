# Innity Content Studio

One matched landing page, set of ads and set of social posts for every ad group, account, AI-search prompt or brief angle, on brand and approved by a person.

This is a working prototype. Every feature in the [PRD](docs/PRD.md) can be clicked through on a real database with sample clients. Writing, crawling, ad accounts and results are simulated. [What is real and what isn't](docs/SAMPLE-DATA.md).

## Run it

You need Node 22.12 or later, pnpm 10 and Postgres 16.

```sh
pnpm install
cp .env.example .env
PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres scripts/create-local-db.sh
pnpm run setup      # tables, roles and sample data
pnpm dev            # studio on http://localhost:3000, plus the worker
```

Choose a sample person on the sign-in page. Each one shows a different kind of access.

`pnpm prototype:build` writes the same studio to `dist/prototype.html`, a single file that needs no server and keeps changes in the browser.

## Check it

```sh
scripts/create-local-db.sh ics_test   # once, with the same PG settings as above
pnpm lint && pnpm typecheck && pnpm test
pnpm build && pnpm prototype:build && pnpm e2e
```

The tests wipe `ics_test` each time. They refuse a database without "test" in its name.

## Where things are

| Folder | What it holds |
| --- | --- |
| `apps/studio` | Next.js app: sign-in, the `/v1` API, public pages at `/p/<brand>/<page>` |
| `apps/worker` | Runs background jobs |
| `packages/core` | Every server operation, with access checks |
| `packages/prototype` | The content rules and simulated writers, shared by server and browser |
| `packages/studio-ui` | The screens |
| `packages/db` | Tables, row-level security, database roles |
| `packages/jobs` | Durable jobs on Postgres |
| `packages/adapters` | The ad platform interface and a mock platform |
| `packages/platform-specs` | Text and image limits for each platform |
| `packages/schemas` | Shared data contracts and permissions |

More: [decisions](docs/DECISIONS.md), [running it](docs/RUNBOOK.md).
