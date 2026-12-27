# Decisions

Where the code departs from the PRD, or picks between options it leaves open.

| Decision | Why | Revisit |
| --- | --- | --- |
| Content sits in one `workspace_record` table (workspace, kind, id, JSON) | The prototype covers every feature before the detailed tables are settled. Row-level security covers it like any other table. | Replace with real tables milestone by milestone, M1 to M10 |
| One `POST /v1/workspaces/{id}/commands` endpoint instead of the REST paths in the PRD | The browser prototype and the server run exactly the same rules | Before the public API and MCP server |
| Background jobs run on Postgres, not a separate workflow engine | One service fewer to run. It has steps, retries, leases and waiting for a person | If runs grow past what one database handles |
| Three database roles (`ics_app`, `ics_auth`, `ics_worker`), none of which owns the tables | A bug in the app can't skip row-level security. The app refuses to start as the owner | |
| "Workspace opened" is logged once per person every 10 minutes | Staff visits stay readable in the audit log | |
| Support access lasts 7 days at most | The PRD asks for a time limit without giving one | Confirm with the product owner |
| Moving a client to self-service removes staff assignments | Staff access must end at once | |
| An advertising approval number (KKLIU) belongs to one content hash. The rule is off for every new client. A workspace admin turns it on and sets each product's kind, and Settings says which kinds and which content need a number | The product owner said on 27 December 2026 that most clients and product categories don't need it. A product with no kind counts as needing one, and leaving out a health kind takes a named person and a date | When a regulatory adviser confirms the kinds |
| Accounts come only from an invitation or `pnpm admin:create` | Self-service is by invitation in the first version | M12 |
| Email and password only | Google sign-in and SSO need credentials that don't exist yet | |
| Four sample brands are demo clients (`workspace.demo`). Every other client is real | A demo must never cost money or touch a real website, and a real client must never see made-up results | |
| Real writers follow the same path as the demo writers: same plan, checks, review and approval | One set of rules to trust. `packages/core/src/live.ts` holds what differs | |
| A platform admin chooses one AI service for the whole platform on the Settings screen, from ten named providers or any address that follows OpenAI's chat format. None is chosen by default, and the server's `AI_PROVIDER` is used only while nothing is saved | The product owner asked on 27 December 2026 for any provider with an API key. The choice decides where client text goes, so each one shows that with its source, and one that keeps text outside Malaysia has to be accepted | If different jobs or clients need different services |
| Claude goes through Anthropic's own SDKs. OpenAI, Azure and xAI use the Responses format with storage off, and the rest use Chat Completions | Each is the format its provider recommends or the only one it shares with others. A check before saving finds out whether the service can hold an answer to a schema, or needs the shape described in words | |
| The AI key is sealed in `platform_setting`. The app can't select it, but can get the sealed text from one function | Edits by chat run in the web app for people who aren't platform admins. A saved key is only sent to the address it was saved for. If it can't be read, AI stops instead of falling back to another provider | A managed key service when hosting is chosen |
| Settings that every brand follows arrive with each brand's state as `policy` and are never saved with it | The same rules run on the server and in the browser demo, and one change reaches every brand at once | |
| A fact is kept only if its quotation is on the page word for word, and copy is dropped if it makes a claim no fact supports | A model wrote the profile, so code has to check it (BRAND-02, INV-3) | |
| When a website looks like it sells health products, a workspace admin is asked whether KKLIU numbers are needed. Nothing goes out for that client until somebody answers, and an answer is never asked for again | Turning the rule on by itself was wrong for most clients, and saying nothing could let a health advert out | |
| One brief per signal, then one writer call per channel. No separate critic model | The code checks catch what can be measured, and a person reviews the rest | M3, with real examples to judge |
| A chat edit for a real client costs 1 credit. Reading a website costs 4 | Real calls cost money. Placeholder prices | When pricing is set |
| The crawler reads HTML and doesn't run scripts | Safer and simpler. Sites that are empty without scripts get a clear message | If clients' sites need it |
| One admin dashboard for approvals, workflow, operations and management, and one studio for each kind of output | The product owner asked for this layout on 27 December 2026. The dashboard reads the same commands and permissions as every other screen, so it can't show or do more than the person's role allows | |
| The internal check is a setting for each brand, off by default | Some teams want an Innity colleague to look before the client does. It never replaces approval | |
| A page's content hash covers the sections it takes from the original page | Visitors see those words too, so changing the original sends every page that shows them back to review | |
| Trying failed outputs again starts a new run | The first run stays as a record of what went wrong | |
| `all`, `home` and `clients` can't be brand addresses | The studio uses them for its own screens | |
| Product Studio is the fourth studio, and products, listings, feeds and syncs are records like any other | The product owner asked for four studios on 27 December 2026. The browser demo and the server run the same rules | Real tables, with the rest |
| Google Merchant Center and Meta read a product feed at a private web address | Google closed its Content API for Shopping in August 2026. The new Merchant API needs developer registration, and a feed needs no keys | When products need to change within minutes |
| Shopify and WooCommerce connect with the client's own keys. Shopee, Lazada, TikTok Shop and EasyStore work by file for real clients | The marketplaces need Innity to be an approved partner first, and EasyStore's product format isn't checked yet | When an approval arrives |
| A store owns its prices and stock. Sending changes only the title and description, and a new product is a draft | A wrong price in a live shop costs money at once | |
| A listing's content hash covers price, pictures and codes as well as words, but not stock | A shopper sees them all. Stock moves all day | |
| A feed keeps a product's last approved entry while it is being edited, and an empty feed answers 404 | Platforms delete whatever a feed leaves out | |
| Store keys are encrypted with `CHANNEL_SECRET_KEY` in `store_key`. The app can't read them back, only the worker can | A bug in the web app can't leak them | A managed key service when hosting is chosen |
| TypeScript 6 | `typescript-eslint` doesn't support 7 yet | |

## Not done yet

- Ad and social connections, AI answer sampling, visitor measurement, custom domains and payment. These are simulated for demo clients. For real clients, connecting, pushing and sampling are refused. Verifying a domain is still a stand-in for everyone.
- Product Studio hasn't been tried against a real Shopify or WooCommerce store, or loaded into Merchant Center or Commerce Manager. The tests use a stand-in store.
- No AI provider has been tried with a real key yet. The tests use stand-in services that speak each format.
- Partner accounts for Shopee, Lazada and TikTok Shop can be saved, but nothing uses them yet. The connections still have to be built and tried with a real account.
- Products with several options in Shopify or WooCommerce: Shopify's options are read in, WooCommerce's aren't, and neither is sent.
- Shopee, Lazada and TikTok Shop limits come from second-hand guides, and their files are general sheets, not each marketplace's own template.
- Product Studio doesn't yet preview changes before sending (PROD-09), warn when a new price makes live content wrong (PROD-12), check picture sizes, sync on a timer, upload pictures, or write listings with AI. First drafts are put together from the product's own details.
- Writing quality with a real model hasn't been measured. The tests use recorded answers.
- Pictures in ads and posts are drawn from the brand colours and a stand-in illustration. There is no image upload or image export yet, and the picture sizes are only previews.
- The client review link opens as a preview for signed-in people. It has no public address yet.
- Invitation emails aren't sent. An admin copies the link.
- Platform limits other than ChatGPT Ads haven't been checked against each platform's current documentation (`verified_at` is empty). Check them in M5.
- The buttons on public pages don't lead anywhere yet.
- Client data is to be stored in Malaysia. Nothing is hosted yet.
