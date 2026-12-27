# Runbook

**First admin on a real server.** `ADMIN_EMAIL=… ADMIN_NAME=… ADMIN_PASSWORD=… pnpm admin:create`. This person adds clients under Clients, and each client owner gets an invitation link.

**Settings.** All in `.env.example`. Away from localhost, the app refuses placeholder secrets and ignores `DEMO_MODE`. `pnpm db:seed` refuses to run when `NODE_ENV=production`.

**Settings screen.** A platform admin opens Manage, Settings to choose the AI service, set the KKLIU rules, save marketplace partner accounts and set what new clients start with. Changes apply at once, to the web app and the worker, and are listed at the bottom of the screen. Keys are encrypted with `CHANNEL_SECRET_KEY`, so set that first. Never send a key by chat or email, or put one in the repository.

**AI service.** Real clients need one. Choose it on the Settings screen: it is tested before it is saved. "Find models for this key" lists the names a key can use. The product owner's choice for client data is Amazon Bedrock with region `ap-southeast-5` (Malaysia), model `global.anthropic.claude-opus-5-6` or the exact name in the Bedrock console, and a Bedrock API key. Saved data then stays in Malaysia and text may be processed briefly in other countries. Claude Opus 5.6 needs 30-day data retention switched on, on Bedrock and on Anthropic's own service. The places and terms shown for each provider were read on the date in `packages/schemas/src/ai-providers.ts`. Read them again before signing a contract.

**Pictures.** Landing pages, ads and social posts get a picture as soon as their words are written. If the AI service's provider also makes pictures (OpenAI, Google, xAI or OpenRouter) and the key can use a model we know, saving the AI key turns pictures on. Otherwise choose a provider under Picture service on the Settings screen. Claude can't make pictures, so a client written for by Claude needs a second provider here. No picture provider keeps requests in Malaysia: the product's name and description, the brand's colours and the output's words are sent. OpenAI may ask to verify the organisation first. "Test it" makes one paid picture.

**What starts by itself.** The worker looks every 10 seconds for a new client's website to read, and for accepted plans that wait for a key, credits or the website. Credits are the limit on spending: set them for each client under Manage. A workspace admin turns either part off under Workflow rules. Set a spending limit with the provider as well.

A server can also set a service itself, such as Bedrock through an AWS role with no key. It is used only while nothing is saved on the screen. Set the same values for the web app and the worker, then restart both: `AI_PROVIDER` (`bedrock`, `anthropic`, `openai`, `azure`, `gemini`, `mistral`, `xai`, `deepseek`, `qwen`, `openrouter` or `other`), `AI_MODEL`, `AWS_REGION` for Bedrock, `AI_API_KEY`, and `AI_BASE_URL` for `azure`, `qwen` and `other`. For pictures: `IMAGE_PROVIDER` (`openai`, `azure`, `gemini`, `xai`, `openrouter` or `other`), `IMAGE_MODEL`, `IMAGE_API_KEY` and `IMAGE_BASE_URL`.

**Store connections.** Set the same random `CHANNEL_SECRET_KEY`, 32 characters or more, for the web app and the worker. Changing it makes every saved key unreadable: clients have to connect their stores again, and a platform admin has to enter the AI and partner keys again. Until then real clients have no AI. A client admin connects under Product studio, Sales channels. For Shopify, the app has to belong to the same Shopify organisation as the store and have permission to read and write products. For WooCommerce, the key needs read and write permission.

**Product feeds.** Google and Meta fetch `/feeds/<brand>/<channel>/<token>`. If an address leaks, disconnect the channel and create the feed again: the old address stops working. Then give the platform the new one.

**A website can't be read.** The Brand brain screen says why. The crawler obeys robots.txt, reads at most 50 pages, and refuses private network addresses, unusual ports, very large files and long redirect chains. The worker needs outbound web access.

**Processes.** `apps/studio` serves the web app and `apps/worker` runs jobs. `/healthz` answers when the web app is up. It doesn't check the database.

**Database change.** Edit `packages/db/src/schema.ts`, run `pnpm db:generate`, add the policy for any new table, then `pnpm db:migrate`.

**Generation is stuck.** Check that the worker is running. A job whose worker stopped is picked up again after its lease ends, and fails after its last attempt.

**A client reports a page that must come down.** Unpublish it under Publish, or suspend the workspace under Clients, which hides all of its pages.
