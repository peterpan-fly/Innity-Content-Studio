# Runbook

**First admin on a real server.** `ADMIN_EMAIL=… ADMIN_NAME=… ADMIN_PASSWORD=… pnpm admin:create`. This person adds clients under Clients, and each client owner gets an invitation link.

**Settings.** All in `.env.example`. Away from localhost, the app refuses placeholder secrets and ignores `DEMO_MODE`. `pnpm db:seed` refuses to run when `NODE_ENV=production`.

**AI service.** Real clients need one. Set the same values for the web app and the worker, then restart both. The worker prints which service it uses.

| Setting | Amazon Bedrock in Malaysia (chosen) | Claude API directly |
| --- | --- | --- |
| `AI_PROVIDER` | `bedrock` | `anthropic` |
| `AWS_REGION` | `ap-southeast-5` | |
| `AI_MODEL` | `global.anthropic.claude-opus-5-6`, or the exact name shown in the Bedrock console | leave empty for `claude-opus-5-6` |
| Sign-in | An AWS role or keys allowed to call that model | `ANTHROPIC_API_KEY` |

With Bedrock, saved data and logs stay in the Malaysia region and text may be processed briefly in other countries. Claude Opus 5.6 needs 30-day data retention switched on, on either service. Never put keys in the repository.

**Store connections.** Set the same random `CHANNEL_SECRET_KEY`, 32 characters or more, for the web app and the worker. Changing it makes saved store keys unreadable, so clients have to connect again. A client admin connects under Product studio, Sales channels. For Shopify, the app has to belong to the same Shopify organisation as the store and have permission to read and write products. For WooCommerce, the key needs read and write permission.

**Product feeds.** Google and Meta fetch `/feeds/<brand>/<channel>/<token>`. If an address leaks, disconnect the channel and create the feed again: the old address stops working. Then give the platform the new one.

**A website can't be read.** The Brand brain screen says why. The crawler obeys robots.txt, reads at most 50 pages, and refuses private network addresses, unusual ports, very large files and long redirect chains. The worker needs outbound web access.

**Processes.** `apps/studio` serves the web app and `apps/worker` runs jobs. `/healthz` answers when the web app is up. It doesn't check the database.

**Database change.** Edit `packages/db/src/schema.ts`, run `pnpm db:generate`, add the policy for any new table, then `pnpm db:migrate`.

**Generation is stuck.** Check that the worker is running. A job whose worker stopped is picked up again after its lease ends, and fails after its last attempt.

**A client reports a page that must come down.** Unpublish it under Publish, or suspend the workspace under Clients, which hides all of its pages.
