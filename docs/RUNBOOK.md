# Runbook

**First admin on a real server.** `ADMIN_EMAIL=… ADMIN_NAME=… ADMIN_PASSWORD=… pnpm admin:create`. This person adds clients under Clients, and each client owner gets an invitation link.

**Settings.** All in `.env.example`. Away from localhost, the app refuses placeholder secrets and ignores `DEMO_MODE`. `pnpm db:seed` refuses to run when `NODE_ENV=production`.

**Processes.** `apps/studio` serves the web app and `apps/worker` runs jobs. `/healthz` answers when the web app is up. It doesn't check the database.

**Database change.** Edit `packages/db/src/schema.ts`, run `pnpm db:generate`, add the policy for any new table, then `pnpm db:migrate`.

**Generation is stuck.** Check that the worker is running. A job whose worker stopped is picked up again after its lease ends, and fails after its last attempt.

**A client reports a page that must come down.** Unpublish it under Publish, or suspend the workspace under Clients, which hides all of its pages.
