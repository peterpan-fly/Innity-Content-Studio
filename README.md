# Innity Content Studio

One matched landing page, set of ads and set of social posts for every ad group, account, AI-search prompt or brief angle, on brand and approved by a person.

Every feature in the [PRD](docs/PRD.md) can be clicked through with four demo clients, whose content and results are simulated. For real clients, website reading, AI writing and AI pictures are real, and start by themselves, once an [AI service is set up](docs/RUNBOOK.md). Ad accounts and results are not connected yet. [What is real and what isn't](docs/DECISIONS.md#not-done-yet).

## What is inside

- **Admin dashboard:** Overview, Approvals, Workflow, Operations and Manage. It covers every brand you can open, or one at a time.
- **Landing page studio, Social post studio and Ads studio:** click any text in the preview and type. Each has undo, live character counts and the checks beside it.
- **Product studio:** the product catalogue, with a checked and approved listing for each online store, Malaysian marketplace, Google Merchant Center and Facebook and Instagram shops.
- **Settings:** for Innity's platform admin. The AI service, the picture service, KKLIU rules, marketplace partner accounts and what new clients start with.
- **For each brand:** campaigns, prompts, the brand brain and results.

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

To write for real clients on your own machine, choose a service under Manage, Settings as Daniel Wong, or set `AI_PROVIDER=anthropic` in `.env` and sign in with `ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart`. This sends text to Anthropic directly, so don't use client data.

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
| `packages/ai` | The AI service, versioned prompts, writers and recorded answers for tests |
| `packages/crawler` | Reads public websites safely |
| `packages/commerce` | Connections to clients' own Shopify and WooCommerce stores |
| `packages/prototype` | The content rules and the demo writers, shared by server and browser |
| `packages/studio-ui` | The screens |
| `packages/db` | Tables, row-level security, database roles |
| `packages/jobs` | Durable jobs on Postgres |
| `packages/adapters` | The ad platform interface and a mock platform |
| `packages/platform-specs` | Text and image limits for each platform |
| `packages/schemas` | Shared data contracts and permissions |

More: [decisions](docs/DECISIONS.md), [running it](docs/RUNBOOK.md).
