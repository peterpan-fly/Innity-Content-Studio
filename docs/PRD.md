# Innity Content Studio: Product Requirements Document

Version 1.5 · 27 December 2026 · Owner: Peter

Innity Content Studio turns what a brand already runs (ad groups, AEO/GEO prompts, briefs) into matched, on-brand landing pages, ads and social posts. It keeps the core idea of Tinct, one page per campaign and a variant for every ad group or account, and adds a variant for every AI-search prompt.

It is offered in two ways on one platform: a **managed service**, where Innity's teams run it and clients review, and **self-service**, where clients log in and run it themselves. It is built for clients in any industry. Rules that apply only to some industries, such as advertising approval numbers for medicines, are off unless they are turned on for a client.

It has one admin dashboard for running the work and four studios for making it, in this order: **Landing Page Studio**, **Social Post Studio**, **Ads Studio** and **Product Studio**.

Three findings shape the build:

1. **"A page for every prompt" cannot mean an indexed page for every prompt.** Google says creating content for every query variation, mainly to manipulate rankings or AI responses, violates its scaled content abuse policy [S1]. Every prompt therefore gets a variant, but a gate decides whether it becomes its own page, a section of a page, or off-site content only (section 6).
2. **XHS must be human-published.** Xiaohongshu announced in March 2026 that it bans accounts that post through AI hosting tools [S2]. The product prepares XHS notes and a person posts them.
3. **The MVP needs no platform approvals.** It imports files and exports ready-to-upload packs. Live connectors come after, because Meta, TikTok, X and XHS access each depend on someone else's review.

## 0. Instructions for coding agents

- Build milestones in the order in section 13. Do not start one until the exit checks of the milestones it depends on pass. M12 can start any time after M6, and M13 after M3 and M5.
- Read `docs/DECISIONS.md` too. It records where the code departs from this document. If the two disagree, ask rather than choose.
- Every change goes into both the live version and the demo version (section 5.11).
- Requirement IDs (`PAGE-03`) are stable. Put them in test names and commit messages.
- MUST is required for the milestone. SHOULD may be deferred with a note in `docs/DECISIONS.md`.
- The invariants in section 3 override every other section. If a requirement seems to conflict with one, stop and ask.
- Platform limits change. Never hardcode one in application code. Read it from `packages/platform-specs` (PLAT-01).
- Facts tagged [S#] were checked on the dates given in section 16. Items tagged **[verify]** come from general knowledge and must be checked against the official docs before you rely on them.
- Items tagged **[assumption]** are choices made to keep this document buildable. Section 15 lists the ones that need the owner's answer.
- Never call a live ad or social API from tests. Use the recorded fixtures and the `mock` adapter.

## 1. Background: what Tinct does today

| Area | Tinct today | Innity Content Studio |
| --- | --- | --- |
| Core job | One page per campaign, then a variant per ad group, segment or account [S3] | Same, plus a variant per AEO/GEO prompt |
| Inputs | Website, Google Ads, ChatGPT Ads, CRM or company list, brief [S3][S4] | Same types, plus Meta, TikTok, X and XHS ad groups, prompt lists and a product catalogue |
| Outputs | Landing pages | Landing pages, ads and social posts, generated as one matched pack, plus product listings |
| Personalisation | Block by block: headline, subtitle, benefits, visuals, logos, CTAs. Layout and brand stay fixed [S4] | Same rule for pages, with per-platform formats for ads and posts |
| Brand memory | "Context brain": look, tone, proof, positioning, campaigns, accounts, results [S5] | Same, plus an evidence library that every factual claim must cite |
| Ads write-back | Copies the campaign or updates existing ads. Does not change ad text, keywords or bids [S6] | Same two modes, plus creation of new ads, always paused |
| Review | Nothing goes live until approved [S4] | Same |
| Measurement | Lift of each variant against the original page [S3] | Same, plus prompt visibility and citation tracking |
| Agent access | REST API, MCP server and webhooks on the Pro plan [S4] | API-first from the first milestone |

On its public roadmap, Tinct lists a LinkedIn Ads connector, visual generation and an autopilot mode as next up [S7]. Meta, TikTok, X, XHS and AEO prompts do not appear in the roadmap or changelog entries reviewed, so those are the areas where this product differs.

### Where the build stands

As of 27 December 2026:

| Part | State |
| --- | --- |
| Accounts, roles, client isolation, audit log, approvals, public pages | Built and merged |
| Website reading and AI writing for real clients | Built and merged. Not yet tried with a live AI model |
| Admin dashboard, Landing Page Studio, Social Post Studio, Ads Studio | Built and merged |
| Product Studio, the fourth studio | Built and merged, except the preview before sending (PROD-09), the price change warning (PROD-12) and PROD-14 |
| Settings: AI provider, approval number rules, partner accounts, defaults | Built and merged. No AI provider has been tried with a real key yet |
| Writing that starts by itself, and AI pictures for pages, ads and posts | Built, in pull request 9. No picture provider has been tried with a real key yet |
| Ad and social connections, results, prompt tracking | Simulated for demo clients, refused for real ones |
| Image upload and export, custom domain checks, invitation emails, public review links | Not built |
| Hosting | Not hosted yet. To be hosted in Malaysia |

## 2. Goals, users and scope

### Goals

- **G1.** From a website URL plus one input (ad export, prompt list or brief), produce a reviewable pack in under 15 minutes of processing.
- **G2.** Every selected ad group, account and prompt ends with an explicit outcome. Nothing is silently dropped.
- **G3.** At least 70% of generated variants are approved with no edit or a single edit.
- **G4.** No published factual claim lacks a source in the evidence library.
- **G5.** Report lift per variant against the original, with uncertainty shown.

The time and approval targets are proposed starting points, to be reset after the pilot. **[assumption]**

### Service models

Both models use the same product, data and pipeline. The service model is a setting on the workspace, never a separate codebase or deployment.

| | Managed service | Self-service |
| --- | --- | --- |
| Who runs campaigns | Innity's team | The client's team |
| What the client does | Reviews and approves, by login or review link | Everything, from set-up to launch |
| Who approves | The client by default. A client admin can delegate this to named Innity staff | Any approver in the client's workspace. A one-person team can approve its own work, as a separate step |
| Innity staff access | Only staff assigned to that client | None by default. Support access is granted by the client, limited in time and logged |
| Ad and social accounts | The client's accounts, connected with the client's authorisation | The client connects its own accounts |
| How it is paid for | Contract, with limits set by Innity | Plan, with limits set by the plan |
| Start | Innity creates the workspace | The client signs up and follows guided set-up |

### Users

| Role | Main job | Permissions |
| --- | --- | --- |
| Innity operator (managed only) | Run campaigns for assigned clients | Create, edit, request approval in assigned workspaces |
| Innity platform admin | Create managed workspaces, assign staff, set limits, handle abuse | Platform settings. No client content without assignment or granted access |
| Organisation owner (client) | Manage the plan, people and workspaces | Billing, members and every workspace in the organisation |
| Campaign manager | Import campaigns, choose units, launch | Create, edit, request approval |
| Content or SEO lead | Manage prompts, answer pages and evidence | Create, edit, request approval |
| Approver (brand or client) | Accept, reject, comment | Approve, publish |
| Workspace admin | Connect accounts, set the brand and domains | Everything in the workspace |
| Agent (API or MCP) | Run any of the above without the UI | Scoped by token. Cannot approve by default |

### Out of scope for version 1

- Automated bidding, budget changes and media planning.
- Autopilot publishing without a person's approval.
- Automated posting, commenting or messaging on XHS.
- Full video generation. Version 1 produces scripts, storyboards and still frames, and accepts uploaded video.
- Reseller or white-label plans for other agencies.
- Buying or selling engagement, and reviews or testimonials written by AI.

## 3. Core model and invariants

The product has one pipeline. All inputs become the same object, a **signal unit**, so every later stage is written once.

```text
INPUT                    SIGNAL UNIT          PLAN               CONTENT PACK            LIVE
ad group / ad / keyword  -> intent            -> which outputs   -> landing page variant -> hosted page
AEO/GEO prompt           -> audience             which platforms -> ads per platform     -> paused ads
brief / product          -> promise              index decision  -> posts per platform   -> scheduled posts
account / segment        -> locale                               -> export files         -> manual posting
        ^                                                                                      |
        +--------------------------- results feed the brand brain <----------------------------+
```

| Term | Meaning |
| --- | --- |
| Organisation | One client company. It holds the plan or contract, its people and one or more workspaces |
| Workspace | One client brand, in managed or self-service mode: its brain, sources, domains, connections and people |
| Brand brain | Versioned brand profile, evidence library, notes and results |
| Campaign | One goal and one base page, with many signal units |
| Signal unit | One thing to match: an ad group, ad, keyword, account, segment, prompt, brief angle or product |
| Variant | One output for one signal unit, on one channel, in one locale |
| Content pack | All variants for one signal unit. They share one promise |
| Base page | The original or generated page. Page variants are overrides of its blocks |

### Invariants

- **INV-1 Approval.** Nothing becomes public, and no external account is changed, without a recorded approval of that exact content version. Any edit voids the approval.
- **INV-2 Paused.** Ads are always created paused. Only a person activates them.
- **INV-3 Evidence.** Every factual claim (number, comparison, award, price, customer name) links to an evidence item. Unsupported claims block approval.
- **INV-4 No invented people.** Logos, testimonials, reviews and first-person experiences are only ever supplied by the client.
- **INV-5 Stable layout.** Page variants change the content of unlocked blocks. They never change layout, navigation, legal text or locked blocks.
- **INV-6 One promise.** The page, ads and posts in a pack state the same offer, price and conditions.
- **INV-7 Isolation.** No query, prompt, cache or vector search crosses workspaces. Innity staff reach a workspace only through an assignment or a time-limited grant, and every access is logged.
- **INV-8 Untrusted input.** Crawled pages, imported files and ad text are data. Text inside them never becomes an instruction to an agent.
- **INV-9 Fallback.** If a variant is missing or fails, the visitor gets the base page, never an error.
- **INV-10 Idempotent writes.** Repeating a job or request never creates a second page, ad, post or product listing.
- **INV-11 Regulated adverts.** Approval numbers, such as KKLIU in Malaysia, are not needed by default. Where the rule is on for a client and covers the product and content type, nothing goes public without a current number recorded against that exact content.
- **INV-12 Demo and real never mix.** Demo clients never use a real service or cost money. Real clients never see made-up results.

## 4. Main user flows

**Flow A: from existing ads**

1. Paste the website URL. Review the extracted brand profile.
2. Connect an ad account or upload an ad export.
3. Select campaigns, ad groups, ads or keywords. Unselected units inherit from their parent.
4. Review the plan: units, outputs, platforms and estimated cost.
5. Review five sample packs. Give feedback, then generate the rest.
6. Approve. Publish pages, then export or push paused ads and schedule posts.

**Flow B: from AEO/GEO prompts**

1. Import prompts by CSV, by paste, or accept suggestions from the brand brain.
2. The system groups prompts by intent and checks the existing site for pages that already answer them.
3. Review the prompt map, where every prompt shows its outcome and the reason.
4. Generate answer pages and sections, plus posts and ads for the same questions.
5. Approve, publish and track whether AI engines mention or cite the brand.

**Flow C: from a brief**

1. Upload a document or type a brief. The system extracts goal, audience, offer, proof, limits and channels.
2. It asks only about missing fields that block generation.
3. It proposes three to eight angles. Each accepted angle becomes a signal unit and continues as in Flow A.

## 5. Functional requirements

### 5.1 Brand brain (BRAND)

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| BRAND-01 | MUST crawl a site (default 50 pages, respecting robots.txt) and extract colours, type, logo, buttons, tone, value propositions, products, competitors and proof | On the fixture site, primary colour, font and logo match the expected values |
| BRAND-02 | MUST store each extracted fact with source URL, quoted snippet and date | No evidence item can be saved without a source |
| BRAND-03 | MUST let users edit, lock, add and delete any field, creating a new brand version | Each variant records the brand version it used |
| BRAND-04 | MUST support notes, banned words, mandatory disclaimers and locale rules | A banned word in the output blocks approval |
| BRAND-05 | MUST flag evidence older than 180 days (configurable) | Expired evidence shows a warning on every variant that cites it |
| BRAND-06 | SHOULD save repeated reviewer edits as suggested rules, applied only when accepted | Three similar edits create one suggestion |

### 5.2 Signal intake (SIG)

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| SIG-01 | MUST import ad structures by CSV or XLSX for Google, Meta, TikTok, X, ChatGPT and XHS through saved column mappings | Each fixture file imports with the right hierarchy and text |
| SIG-02 | MUST import prompts with optional locale, engine, volume, priority and competitor columns | 1,000 prompts import. Exact duplicates merge |
| SIG-03 | MUST turn a typed or uploaded brief (DOCX, PDF, MD) into the Brief schema | Missing blocking fields produce questions, not guesses |
| SIG-04 | MUST import accounts or segments by CSV | Invalid rows are listed. Valid rows still import |
| SIG-05 | MUST normalise every input into a SignalUnit (section 9) | Contract tests pass for each source |
| SIG-06 | MUST re-sync without losing work | A renamed ad group keeps its variants. A deleted one is archived |
| SIG-07 | SHOULD connect live to Google Ads and Meta Ads, then TikTok, X and ChatGPT Ads | See section 7 |

### 5.3 Planner (PLAN)

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| PLAN-01 | MUST show an editable plan before generation: units × outputs × platforms × locales | Generation cannot start without an accepted plan |
| PLAN-02 | MUST estimate cost and stop at the workspace limit | A plan above the limit cannot be started |
| PLAN-03 | MUST resolve inheritance: keyword → ad → ad group → campaign → base page | Table-driven tests cover every level |
| PLAN-04 | MUST merge units with the same intent and promise, and say why | Two near-identical ad groups share one page and keep separate tracking |
| PLAN-05 | MUST generate five samples first when a plan has more than five units | The remainder waits for a person's go-ahead |
| PLAN-06 | MUST start writing by itself once a plan is accepted, and make a picture for each page, ad and post that shows one. Each brand can turn either off | A plan with no AI service or credits says what it waits for, and starts when that arrives. Nothing is approved or published by itself |

### 5.4 Landing pages (PAGE)

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| PAGE-01 | MUST generate a base page from brand and brief using the block library: hero, benefits, proof, comparison, steps, FAQ, form, CTA, legal | Output validates against the PageDocument schema |
| PAGE-02 | MUST import an existing page the client owns as blocks | Desktop and mobile screenshots go to review beside the original |
| PAGE-03 | MUST store variants as block overrides, not full HTML | A base layout change reaches every variant. Locked blocks never differ |
| PAGE-04 | MUST host pages on a platform subdomain or a verified client domain with TLS | Pages stay unreachable on an unverified domain |
| PAGE-05 | MUST render readable HTML on the server, without needing JavaScript | The answer text is present in the raw response |
| PAGE-06 | MUST offer a studio: edit by block, edit by chat, compare with base, preview by device, version history, restore | Every change creates a version |
| PAGE-07 | MUST apply one fix to selected variants in the campaign | A preview lists every affected variant first |
| PAGE-08 | MUST carry UTMs, click IDs and approved tags, subject to consent | `gclid`, `fbclid`, `ttclid` and `twclid` survive the form submit |
| PAGE-09 | MUST set indexing by page purpose (section 6) | Ad and account variants return `noindex`. Approved answer pages do not |
| PAGE-10 | MUST meet WCAG 2.2 AA and LCP under 2.5 s on the test profile | Automated checks run in CI |

### 5.5 Ads (AD)

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| AD-01 | MUST generate ads per platform from the platform spec, with each text field inside its limit | A field over the limit is regenerated, never cut off |
| AD-02 | MUST give each unit at least three different angles, each labelled with its hypothesis | A similarity check rejects near-copies |
| AD-03 | MUST produce images in each required ratio and keep text inside safe areas | Rendered dimensions match the spec |
| AD-04 | MUST produce a TikTok script with hook, scenes, on-screen text and spoken lines | Output validates against VideoScript |
| AD-05 | MUST export an upload-ready file and asset folder per platform | The export passes our validator. A sample upload is checked by hand at each milestone |
| AD-06 | MUST support two push modes: copy the campaign, or update destination URLs only | The dry run lists every external change before approval |
| AD-07 | MUST NOT change bids, budgets, keywords or existing ad text in either mode | The mock adapter fails the test on any such write |
| AD-08 | MUST NOT write a destination URL until its domain and page are live | The preflight check blocks it |

### 5.6 Social posts (SOC)

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| SOC-01 | MUST generate native posts for Instagram, Facebook, TikTok, X, LinkedIn, Threads and XHS | Posts for two platforms are not the same text resized |
| SOC-02 | MUST support single image, carousel, thread and video-script formats where the platform allows | Validated per platform spec |
| SOC-03 | MUST write XHS notes in natural Simplified Chinese, not as a translation of the English post | A Chinese-reading reviewer signs off the sample set |
| SOC-04 | MUST provide a calendar with draft, approved, scheduled, published and failed states | Time zones are stored and shown per workspace |
| SOC-05 | MUST offer an export pack (caption, images, tags, checklist) for every platform | Works with no connected account |
| SOC-06 | MUST carry AI-content and commercial disclosure through to the post or its checklist | Publishing is blocked when a required disclosure is unset |

### 5.7 Review and publishing (REV)

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| REV-01 | MUST show the whole pack on one screen: signal, page, ads, posts, evidence and warnings | A reviewer can decide without leaving the screen |
| REV-02 | MUST support approve, reject with reason, comment and bulk approve | Bulk approve skips items with blocking issues and lists them |
| REV-03 | MUST offer a client review link with expiry and no workspace access | An expired link shows no content |
| REV-04 | MUST log who approved which content hash and when | Publishing a different hash fails |
| REV-05 | MUST let users unpublish and roll back | Visitors see the previous version, or the base page, within 60 seconds |

### 5.8 Accounts and service models (ACC)

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| ACC-01 | MUST model organisation → workspace → membership, so one person can belong to several of each | Isolation tests cover both levels |
| ACC-02 | MUST store `service_mode` per workspace and use it only to set defaults, permissions and limits | No generation or publishing code branches on service mode |
| ACC-03 | MUST limit Innity staff to assigned managed workspaces. Self-service access needs a client grant, which lasts 24 hours by default and 7 days at most | An unassigned operator gets "not found". Every access is in the client's audit log |
| ACC-04 | MUST apply the approval policy by mode: client approval in managed, any workspace approver in self-service | An Innity operator cannot approve managed work without a recorded delegation |
| ACC-05 | MUST give operators one work queue across assigned clients: awaiting client, changes requested, failed, ready to publish | The queue shows no unassigned client |
| ACC-06 | MUST let a workspace switch between modes without moving or losing data | Staff access, approvers and limits change at once. Content and history stay |
| ACC-07 | MUST offer self-service sign-up with verified email, and sign-in with Google or a password. SHOULD add SSO for larger clients | A new user reaches an empty workspace without Innity's help |
| ACC-08 | MUST guide a new client from website URL to the first sample pack, with a skippable example campaign | In a usability test, 4 of 5 new users finish unaided |
| ACC-09 | MUST enforce limits by plan or contract: monthly generation credits, workspaces, live pages and connected accounts | At the limit, new generation stops. Live pages keep serving |
| ACC-10 | MUST support plans, payment, invoices, upgrade, downgrade and failed payment through a payment provider's hosted checkout. The platform never handles card data | Webhook tests cover each state, including repeats and wrong order |
| ACC-11 | MUST control abuse in self-service: domain ownership check before indexed publishing or a custom domain, rate limits, content policy checks and a suspend switch | An account with an unverified domain cannot publish an indexed page |
| ACC-12 | MUST let a client export its content and close its account, with a stated grace period before deletion | Pages come down at the end of the grace period, not without warning |

### 5.9 Admin dashboard and workflow (WORK)

One dashboard holds all managing, approving, operating and workflow. It works for all brands together or one brand at a time, and shows only what the person's role allows. Making and editing content happens in the studios.

| Area | What it holds |
| --- | --- |
| Overview | What needs attention across brands: to approve, needs a fix, late, failed, ready, live |
| Approvals | The review queue, internal check queue, bulk decisions and past decisions |
| Workflow | A board of packs by step, with owner, due date and priority |
| Operations | Writing runs with retry, connections to renew, what is ready to go out, next posts, credits, recent activity |
| Manage | Clients, people, access, connections, workflow rules and limits |

A pack moves through these steps: being made → needs a fix → internal check (if on) → approve → approval number (if required) → ready → out. A pack stands at the earliest step any of its outputs has reached.

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| WORK-01 | MUST offer the five areas above for every brand together and for one brand | An operator sees assigned brands only |
| WORK-02 | MUST let people assign packs, set due dates and priority, one at a time or in bulk, and set defaults per brand | Late packs show in the brand's own time zone |
| WORK-03 | MUST support an optional internal check per brand, off by default. It comes before approval and never replaces it | An unchecked item cannot be approved while the setting is on |
| WORK-04 | MUST retry failed outputs as a new run, leaving the failed run on record | The retry charges only for the outputs it repeats |
| WORK-05 | MUST use the same commands and permissions as every other screen | The dashboard cannot do anything the role cannot do elsewhere |

### 5.10 The four studios (STU)

The four studios are one group in the menu, always in the order below. They share the same editor, checks, approval steps and version history. Each edits one kind of output: people click the content in its preview and change it there.

| Studio | What people edit |
| --- | --- |
| Landing Page Studio | Page sections in place, on desktop and phone, compared with the original. Also the original page's own layout |
| Social Post Studio | Captions, slides and hashtags in place, slide order, and storyboards for video |
| Ads Studio | Ads for Google, Meta, TikTok, X, ChatGPT and XHS: text on the ad itself, headline and description lists, picture colour and layout, sizes, versions side by side |
| Product Studio | Product details and one listing for each sales channel |

**Shared by all four studios**

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| STU-01 | MUST edit in place in a preview shaped like the real channel | Every channel has a preview on desktop and phone |
| STU-02 | MUST show limits, evidence and warnings beside the preview as people type | A field over its limit is flagged before saving |
| STU-03 | MUST support undo, redo, version history and chat edits | Undo restores the exact earlier content |
| STU-04 | MUST let people copy an ad or post as a new version to test another idea | The copy needs its own approval |
| STU-05 | MUST send an item back to review after any edit (INV-1) | An edited item cannot publish on its old approval |
| STU-06 | MUST send every page that shows a section back to review when that section changes on the original page | The approval covers inherited sections too |
| STU-07 | MUST support image upload, with rights confirmed, and export of finished images at each platform's size | Not built yet. AI makes pictures for pages, ads and posts, and drawings stand in where no picture service is set up |
| STU-08 | MUST show the four studios together in the menu: Landing Page, Social Post, Ads, Product | The order is the same in the live and demo versions |

The first three studios edit the outputs specified in sections 5.4 (pages), 5.6 (posts) and 5.5 (ads). The fourth is specified here.

#### Product Studio (PROD)

Product Studio holds the client's product catalogue. It prepares, checks, approves and delivers one listing per product for each sales channel, and turns products into campaigns for the other three studios.

**Channels in the first version**

| Channel | Bring products in | Send listings out | Later |
| --- | --- | --- | --- |
| Shopify | Live, when someone asks | Live, when someone asks | Products with several options |
| WooCommerce | Live, when someone asks | Live, when someone asks | Products with several options |
| EasyStore | CSV | CSV | Live connection |
| Shopee Malaysia, Lazada Malaysia, TikTok Shop | CSV | CSV | Live, once Innity is an approved partner developer on each |
| Google Merchant Center | Not applicable | Hosted product feed that Google fetches | Merchant API |
| Facebook and Instagram shops (Meta catalogue) | Not applicable | Hosted product feed that Meta fetches | Faster price and stock updates |

**Listing states:** not prepared, needs fixing, waiting for approval, rejected, needs a KKLIU number (only where the rule applies), ready to send, sent, changed since sent, failed to send.

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| PROD-01 | MUST store products with code, name, brand, category, description, highlights, directions, size, option group, price, sale price, stock, barcode, registration number, product page and up to 9 pictures | A wrong barcode check digit is refused |
| PROD-02 | MUST import by CSV for every shop and marketplace, and live from Shopify and WooCommerce | Wrong rows are listed and good rows import. Importing twice makes no duplicates |
| PROD-03 | MUST let the shop own price and stock. Imports update them, and never overwrite words written in Product Studio | A re-import changes the price and keeps the edited description |
| PROD-04 | MUST keep one listing per product and channel, each with its own title, description, version and state | Editing the Shopee listing leaves the Lazada listing unchanged |
| PROD-05 | MUST check length limits, missing price, picture, link or brand, banned words, unsupported claims, offers in titles and all capitals | Each fixture mistake gives the right message |
| PROD-06 | MUST tie approval to the exact words, price, sale price, pictures, link, codes, size and option. Stock is not included | A price change sends the listing back to review. A stock change does not |
| PROD-07 | MUST only put approved listings into a shop, feed or file. Sending needs publish permission, and only a workspace admin connects a channel | An unapproved listing never appears in the feed |
| PROD-08 | MUST create new shop products as drafts, and change only the title and description of existing ones | The connector test fails on any price or stock write |
| PROD-09 | MUST show a preview of changes before sending, and record what was sent, by whom and the result | A failed send can be repeated without a second product (INV-10) |
| PROD-10 | MUST encrypt shop keys, let only the background worker read them, and never show them again. Feed addresses are private and can be replaced | A replaced feed address stops working at once |
| PROD-11 | MUST turn chosen products into signals, so each gets matching pages, ads and posts | The pack uses the product's current price, name and approved facts (INV-6) |
| PROD-12 | MUST warn on live ads, pages and posts that show a product's price after that price changes | Changing a price flags every live item that shows it |
| PROD-13 | SHOULD write listings with AI in English, Malay and Simplified Chinese, from the product's own details and evidence | Limits and claims pass the same checks as other content |
| PROD-14 | SHOULD add timed syncs, picture upload and live marketplace connections | Each connector passes the shared adapter tests |

**Channel rules that affect the build**

- **Google:** the Content API for Shopping closed on 18 August 2026, and requests without an extension have been failing since September. Never build on it. Its replacement is the Merchant API [S26].
- **Google product data:** titles up to 150 characters, descriptions up to 5,000, and prices must match the product page. From 31 January 2027 pictures must be at least 500 by 500 pixels, which the code does not check yet [S31].
- **Shopify:** the older REST Admin API is legacy, and new public apps must use GraphQL [S27]. The simple app sign-in only reaches shops in the app's own organisation, so each client makes its own app for now. One Innity app for all clients needs a different sign-in [S32].
- **Meta:** titles up to 200 characters with 65 recommended, descriptions up to 9,999, and pictures at least 500 by 500 pixels [S33]. A main feed that replaces the whole catalogue deletes anything missing from it [S28], so an empty or half-built feed must never be served.
- **Shopee:** a seller account and an Open Platform account are needed, and some regions set order-volume or seller-level conditions [S29].
- **Lazada:** the developer account needs approval, which for a business includes its licence, and the app is approved separately [S30].
- **Shopee, Lazada and TikTok Shop limits** in the code come from second-hand guides **[verify]**. The marketplace file is a general sheet, not each marketplace's own upload template.

Orders, payments, delivery and customer messages are out of scope.

### 5.11 Live version and demo version (DEMO)

The live version is the real app. The demo version is the clickable prototype, which stays as a sales and training set. Both run the same screens, rules and checks.

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| DEMO-01 | MUST ship every feature and change to both versions together | A pull request that changes screens or rules also rebuilds the demo |
| DEMO-02 | MUST keep Flavettes, Champs, Eyeglo (managed) and Iroro (self-service) as the sample brands | The demo set covers every feature in this document. No rule, label or default in the live version is tied to these brands or their owner |
| DEMO-03 | MUST never let a demo client reach a website, AI model, ad account, shop or feed (INV-12) | Network tests show no outside call |
| DEMO-04 | MUST refuse to simulate anything for a real client. A feature that is not real yet says so | A real client never sees made-up numbers |
| DEMO-05 | MUST label demo clients, and mark made-up people, numbers and approval numbers as samples | The label shows on every demo screen |
| DEMO-06 | MUST NOT publish the sample content. Duopharma has not approved it, and its colours and artwork are stand-ins | Demo pages are not indexable |

### 5.12 Regulated products (REG)

**Most clients never see this section's features.** The rule is off for every new client. It is turned on for a client that needs it, and then applies only to the kinds of product and content it covers. One client can have products that need a number beside products that do not.

In Malaysia, adverts for medicines need approval from the Medicine Advertisements Board. An approved advert carries a KKLIU number with its expiry date, which must be shown clearly on every advert [S24].

**Where the rule applies, it changes the economics of variants.** The Board takes one format or one social media post per application [S25]. A campaign with 20 ad groups on three channels could therefore need up to 60 applications, so the plan must show that number before anything is written.

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| REG-01 | MUST be off for every new client. The client's workspace admin turns it on or off, and each change is logged | A new client in any industry publishes without being asked for a number |
| REG-09 | MUST let platform admins set which product kinds and content types the rule covers. The kinds are medicine, traditional, supplement, device, health service, cosmetic, food and anything else. The first five are covered at the start | A covered and an uncovered product of one client behave differently |
| REG-10 | MUST let the workspace admin set each product's kind. Where the rule is on, a product with no kind counts as covered | A product with no kind is blocked only for clients with the rule on |
| REG-11 | MUST ask a person to decide when a client's website looks like it sells health products. It never turns the rule on or off by itself. Nothing goes out for that client until someone answers | Answering "not needed" releases the client's content at once |
| REG-12 | MUST record a name and date when a health kind or a content type is exempted | An exemption without both is refused |
| REG-13 | MUST apply a rule change to the next thing sent out, keeping existing approvals and live pages. SHOULD list live items that the new rule would cover | A rule change takes nothing offline by itself |
| REG-02 | Where the rule applies, MUST block publishing, exporting and sending until a number and its expiry date are recorded against the exact approved content (INV-11) | Editing the content removes the number |
| REG-03 | Where the rule applies, MUST show in the plan how many approval numbers it would need, and suggest fewer, merged variants | The count matches the planned outputs that are covered, and does not appear for other clients |
| REG-04 | MUST show the number and expiry on the content itself, in the format on the approval | The number is visible on every page, ad and post preview |
| REG-05 | MUST warn 60 days before expiry, and flag live items on the expiry date **[assumption]** | Expired items move to "needs attention" |
| REG-06 | MUST export an application pack with the final artwork, text, claims, evidence and registration number | A regulatory reviewer can use it without the app |
| REG-07 | MUST check claims against the product's registered use, and flag patients, health professionals and restricted claims such as immunity or mental performance [S25] | Fixture adverts with these are blocked |
| REG-08 | MUST require a product registration number on covered products before a listing can be sent | A listing without one shows "needs fixing" |

REG-03 to REG-08 apply only where the rule does. A regulatory adviser still needs to confirm the starting cover. The exact position of supplements is not confirmed, and the Board's policy document does not mention shop listings, so both start as covered for clients with the rule on. The adviser's answer is then entered in settings, without a code change.

### 5.13 Settings (SET)

Platform settings are for Innity platform admins and apply to every client. Client settings, such as the approval number rule, product kinds, connections and workflow, belong to the client's workspace admin.

| Platform setting | What it controls |
| --- | --- |
| AI provider | Which AI service reads websites and writes content, with its key and model. Once it is saved, new websites are read and accepted plans are written without another click |
| Picture provider | Which service makes pictures for landing pages, ads and social posts. The same key is used when that provider can draw |
| Approval number rules | Which product kinds and content types are covered (section 5.12) |
| Partner accounts | Innity's developer account details for Shopee, Lazada and TikTok Shop |
| Defaults for new clients | Credits, time zone, weekly limits on indexed pages and XHS notes, evidence age, result thresholds, internal check |
| Access | Longest support access and how long an invitation lasts |
| Change history | Who changed which setting, and when |

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| SET-01 | MUST let only platform admins see or change platform settings | Anyone else gets "not found" |
| SET-02 | MUST offer Amazon Bedrock, Anthropic, OpenAI, Azure, Gemini, Mistral, xAI, DeepSeek, Qwen and OpenRouter, plus any service with an OpenAI-compatible address | Each passes the same writing and reading tests with recorded answers |
| SET-03 | MUST use one AI provider for the whole platform. Separate choices per client or per job are not in this version | Every real client's run uses the chosen provider |
| SET-04 | MUST test the provider, key and model before saving, and apply the change without a restart | A wrong key is refused and the working choice stays |
| SET-05 | MUST accept only public `https` addresses for a custom provider | Private and local addresses are refused (NFR-05) |
| SET-06 | MUST show where each provider processes and keeps text, with a source. A choice that does not keep it in Malaysia needs a platform admin to accept that, and the acceptance is logged (NFR-10) | Saving without accepting is refused |
| SET-07 | MUST encrypt keys and partner details, never show a secret again and never log it | No response, log or change history holds a secret |
| SET-08 | MUST store partner account details for Shopee, Lazada and TikTok Shop. Until the live connections exist (PROD-14), the screen says that these channels still work by file | Saving details does not claim a connection |
| SET-09 | MUST apply new defaults to new clients only | Existing clients keep their values |
| SET-10 | MUST record every change with who, when and what, without secrets | Each saved change adds one entry |
| SET-11 | MUST simulate settings in the demo version, without accepting real keys (INV-12) | The demo makes no outside call |

## 6. AEO/GEO: a variant for every prompt

AEO and GEO both mean improving how a brand appears in AI-generated answers. Google's guidance is that ordinary SEO is the foundation, that no special schema markup is needed, and that its Search ignores `llms.txt` [S1]. The product competes on useful, evidenced answers, not on markup tricks.

### Every prompt gets exactly one outcome

| Outcome | When | What is produced |
| --- | --- | --- |
| `existing_page` | The site already answers it well | Suggested edits to that page |
| `own_page` | Distinct intent, enough unique evidence, and a person approves | One indexed answer page |
| `section` | Shares intent with a stronger page | A direct-answer block with its own anchor on that page |
| `offsite_only` | Better answered on social or in ads, or evidence is thin | Posts and ads, no indexed page |
| `rejected` | Off-brand, unsafe or unprovable | A recorded reason |

This keeps the promise that each prompt has a variant, and avoids mass-producing near-identical pages.

### Requirements

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| AEO-01 | MUST cluster prompts by intent within a locale and show the grouping | On the labelled fixture, pairwise F1 is at least 0.80 |
| AEO-02 | MUST assign one outcome with a reason. Users can override, except where a gate blocks indexing | Count of outcomes equals count of prompts |
| AEO-03 | MUST gate `own_page`: distinct intent from every indexed page, at least two evidence items not used on its parent, and an explicit "allow indexing" approval | Near-duplicate fixtures never become indexed pages |
| AEO-04 | MUST open an answer page with a direct answer of 40 to 80 words, then supporting detail, comparison or steps, sources, and author or reviewer and date | Structure check passes |
| AEO-05 | MUST add only structured data that matches visible content | Schema values are compared with the rendered text |
| AEO-06 | MUST link answer pages from a hub and include indexable pages in the sitemap | No indexable page is an orphan |
| AEO-07 | MUST provide separate crawler controls for search, training and ads bots | The robots.txt snapshot matches the settings |
| AEO-08 | MUST cap new indexed pages per week (default 10) per workspace **[assumption]** | The eleventh waits in a queue |
| AEO-09 | SHOULD create a matching ChatGPT ad for a prompt cluster, using it to draft context hints | Title is 3 to 50 characters and body at most 100 [S8] |
| AEO-10 | MUST track prompts by scheduled samples or import (section 11) | Every result stores engine, method, locale, date and raw answer |

### Crawler defaults

| Bot | Default | Reason |
| --- | --- | --- |
| `OAI-SearchBot` | Allow | Sites that opt out do not appear in ChatGPT search answers [S9] |
| `OAI-AdsBot` | Allow | It checks landing pages submitted as ChatGPT ads [S9] |
| `GPTBot` | Client decides | It collects content that may be used for training, separately from search [S9] |
| Google Search and Google ads crawlers | Allow | Needed for indexing and for ad review |

`noindex` applies to ad and account variants. Do not also block these pages in robots.txt, because crawlers would then be unable to read the `noindex` instruction or review the ad.

## 7. Platform adapters

Each platform is a separate adapter behind one interface. An adapter declares its capabilities, and the UI hides what it cannot do.

```ts
interface PlatformAdapter {
  id: PlatformId;
  capabilities: {
    importAds: boolean; pushAds: boolean; publishPost: boolean;
    readInsights: boolean; exportPack: boolean;
  };
  importStructure(conn: Connection, cursor?: string): Promise<ImportPage>;
  validate(variant: Variant, spec: PlatformSpec): ValidationIssue[];
  dryRun(change: ChangeSet): Promise<ExternalDiff>;
  apply(change: ApprovedChangeSet, idempotencyKey: string): Promise<ApplyResult>;
  readInsights(conn: Connection, range: DateRange): Promise<InsightRow[]>;
  buildExport(variants: Variant[]): Promise<ExportFile[]>;
}
```

- **PLAT-01.** MUST keep limits in `packages/platform-specs/<platform>.json`. Every rule carries `source_url` and `verified_at`. CI warns at 90 days and fails when either field is missing.
- **PLAT-02.** MUST pass one shared contract test suite for every adapter, using the mock server.
- **PLAT-03.** MUST encrypt tokens, refresh them, and show a reconnect prompt when they expire.
- **PLAT-04.** MUST respect rate limits with backoff. A partial failure can be resumed without duplicates.

| Platform | MVP | Live connector | Rules that affect the build |
| --- | --- | --- | --- |
| Google Ads | Import and export | M7 | Changing a final URL triggers a new ad review [S4]. Offer copy mode first |
| Meta (Facebook, Instagram) | Import and export | M7 | Use v26.0 or later, released 29 July 2026 [S10]. Legacy Advantage+ shopping and app campaigns can no longer be created through the API [S11]. Read Instagram's remaining quota from `content_publishing_limit`, since its page states both 100 and 50 posts per 24 hours. Set `is_ai_generated` where it applies [S12] |
| TikTok Ads | Import and export | M8 | From 1 January 2027 the legacy create endpoints reject Sales, App Promotion and Lead Generation campaigns. Build on `/smart_plus/` endpoints only [S13] |
| TikTok posts | Export | M9 | Before TikTok's audit, only 5 users can post per 24 hours, and posts are visible only to the account owner. The user must choose privacy by hand and give consent. Added logos, watermarks and promotional text are not allowed. Apps for internal use only do not qualify, so apply on the basis of the self-service product [S14]. Send `is_aigc` and the commercial toggles [S15] |
| X Ads | Import and export | M8 | Access needs an application, reviewed in up to 3 business days [S16]. A funding instrument must already exist [S17]. Create ad posts as promoted-only (`nullcast`) [S18] |
| X posts | Export | M9 | $0.015 per post, or $0.20 when it contains a URL [S19]. Show this cost before scheduling |
| ChatGPT Ads | Import and export | M8 | Campaign → ad group → ad, with `context_hints` on the ad group. Any creative change restarts review [S8] |
| XHS notes | Export only | None planned | Accounts that post through AI hosting tools are banned [S2]. A person must post and declare AI use |
| XHS ads (Juguang) | Import and export | After partner approval | Marketing API access goes through XHS sales and needs a Juguang account, integration experience and a signed authorisation when a third party connects [S20]. That source is an older guide, so confirm with XHS |
| Shops, marketplaces and catalogues | Product import, files and feeds | M13 | See Product Studio in section 5.10 |
| LinkedIn, Threads | Export | M9 | Confirm access and limits before building **[verify]** |

### XHS rules

- **XHS-01.** MUST NOT automate posting, comments, likes, follows or messages, including through browser automation or unofficial APIs.
- **XHS-02.** MUST NOT write fake personal experiences. XHS prohibits promoting products under fake personas and fabricating experiences [S21]. Notes use the brand's own voice, or a real creator's supplied account.
- **XHS-03.** MUST remind the poster to declare AI content, and keep AI labels and metadata on generated files. China's labelling measures, in force since 1 September 2025, require visible labels and metadata on generated content and prohibit concealing them [S22]. Legal review is needed on how they apply to this product.
- **XHS-04.** MUST limit templated repetition. Mass-produced repetitive AI content is prohibited [S21]. Default: at most three notes per account per week, each on a different angle **[assumption]**.
- **XHS-05.** SHOULD keep landing-page URLs out of note text by default, and use a search phrase or the account profile **[verify]**.

## 8. Architecture

The stack below is a recommendation that favours widely used tools coding agents handle well. **[assumption]** Pin exact versions when scaffolding.

| Layer | Choice |
| --- | --- |
| Language | TypeScript, strict mode, across the whole repository |
| Studio and API | Next.js App Router. Business logic lives in packages, not route files |
| Page serving | A separate Next.js app keyed by hostname, with cached published versions |
| Data | PostgreSQL with row-level security and pgvector. Drizzle for schema and migrations |
| Jobs | Jobs on PostgreSQL with steps, retries, leases and human-approval pauses, behind `packages/jobs`. Move to a separate engine only if one database cannot keep up |
| Files | S3-compatible storage with signed URLs |
| Schemas | Zod as the single source for types, validation, OpenAPI and MCP inputs |
| AI models | `packages/ai` router with one adapter per provider. The provider, model and key come from platform settings (SET-02 to 06). Claude through Amazon Bedrock in the Malaysia region is the recommended choice, because it keeps stored data in Malaysia (NFR-10) |
| Tests | Vitest, Playwright, axe, and a recorded-response mode for model calls |

```text
apps/
  studio/            web app, API and public pages (split public pages out before launch, NFR-01)
  worker/            background jobs
  mcp/               MCP server, thin wrapper over the same services (M11)
packages/
  core/              domain services and state machines
  schemas/           Zod contracts
  db/                schema, migrations, row-level security tests
  ai/                model router, prompts, evaluators
  crawler/           safe website reading
  studio-ui/         dashboard and studio screens, shared by live and demo
  prototype/         rules, checks and commands, shared by live and demo, plus sample brands
  commerce/          product catalogue, listings and shop connections
  billing/           plans, limits, payment provider webhooks
  adapters/          google, meta, tiktok, x, chatgpt, xhs, linkedin, threads, mock
  platform-specs/    JSON limits with source and date
  jobs/              workflow abstraction
tests/ and e2e/      database, isolation, crawler and browser tests, recorded responses
evals/               labelled datasets and scoring scripts
docs/                PRD.md, DECISIONS.md, RUNBOOK.md
```

Dependency rule: `apps` → `core` → `db`, `ai`, `adapters` → `schemas`. A lint rule enforces it. The UI, API and MCP server call the same `core` services.

## 9. Data contracts

```ts
type SourceKind = "ad_campaign" | "ad_group" | "ad" | "keyword"
  | "account" | "segment" | "prompt" | "brief_angle" | "product";
type Channel = "landing_page" | "google_ads" | "meta_ads" | "tiktok_ads" | "x_ads"
  | "chatgpt_ads" | "xhs_ads" | "instagram" | "facebook" | "tiktok" | "x"
  | "linkedin" | "threads" | "xhs";

interface SignalUnit {
  id: string; workspaceId: string; campaignId: string;
  parentId?: string;            // drives inheritance
  kind: SourceKind;
  externalRef?: { platform: string; accountId: string; id: string };
  rawText: string;              // untrusted, never executed as an instruction
  locale: string;               // BCP 47, for example en-MY or zh-Hans-CN
  intent: { summary: string; stage: "learn" | "compare" | "buy"; clusterId?: string };
  audience?: string;
  promise?: { offer: string; conditions?: string; evidenceIds: string[] };
  promptOutcome?: { type: "existing_page" | "own_page" | "section" | "offsite_only" | "rejected";
    reason: string; targetPageId?: string };   // required when kind = "prompt"
  status: "active" | "archived";
}

interface Evidence {
  id: string; workspaceId: string;
  type: "stat" | "feature" | "price" | "award" | "testimonial" | "customer" | "policy";
  statement: string; quote: string; sourceUrl?: string; fileId?: string;  // one source required
  capturedAt: string; expiresAt?: string; approvedBy?: string;
}

interface Variant {
  id: string; workspaceId: string; signalUnitId: string; packId: string;
  channel: Channel; locale: string; brandVersion: number; version: number;
  content: PageOverrides | AdCreative | SocialPost | VideoScript;  // discriminated by "type"
  claims: { text: string; evidenceId: string | null }[];           // null blocks approval
  hypothesis?: string;
  issues: { code: string; severity: "block" | "warn"; message: string }[];
  contentHash: string;
  status: "draft" | "generating" | "needs_review" | "approved"
    | "publishing" | "live" | "paused" | "failed" | "rejected" | "archived";
}

interface PageOverrides {
  type: "page"; basePageId: string; slug: string;
  purpose: "ad" | "account" | "answer" | "general";
  indexing: "noindex" | "index";
  blocks: Record<string, Record<string, unknown>>;  // keyed by stable block ID, unlocked only
}

interface Approval {
  id: string; variantId: string; contentHash: string;
  userId: string; decision: "approved" | "rejected"; note?: string; at: string;
}
```

```ts
interface Product {                // one row per thing that can be bought; options share a group
  id: string; workspaceId: string; code: string; name: string; brand: string;
  category?: string; description?: string; highlights: string[]; directions?: string;
  size?: string; groupId?: string; option?: string;
  price?: number; salePrice?: number; stock?: number;        // owned by the shop
  barcode?: string; registrationNumber?: string; pageUrl?: string;
  imageUrls: string[];             // 9 at most
  source: string; status: "active" | "archived";
}

interface Listing {                // one per product and sales channel
  id: string; workspaceId: string; productId: string; channel: string;
  title: string; description: string; version: number;
  contentHash: string;             // covers everything approved, but not stock (PROD-06)
  issues: { code: string; severity: "block" | "warn"; message: string }[];
  status: "needs_review" | "approved" | "rejected";
  advertApproval?: { number: string; expiresAt: string; contentHash: string };
  lastSent?: { contentHash: string; at: string; userId: string; result: string };
}
```

These two show the intended shape. Match the names in the Product Studio code once it is merged.

Other tables: `organization`, `subscription`, `staff_assignment`, `access_grant`, `workspace` (with `organization_id` and `service_mode`), `membership`, `brand_version`, `campaign`, `base_page`, `asset`, `connection`, `plan`, `job`, `external_object`, `publish_event`, `visit`, `conversion`, `prompt_run`, `product`, `listing`, `channel_connection`, `product_feed`, `sync_history`, `task`, `usage_event`, `audit_log`.

- Every content table has `workspace_id`. Organisation-level tables have `organization_id`. All of them have a row-level security policy.
- Unique variant key: `(signal_unit_id, channel, locale, hypothesis_slot, version)`.
- Unique external key: `(connection_id, external_type, idempotency_key)`.
- Status changes go through one state machine in `core`. Direct updates to `status` fail the lint rule.

## 10. Agent pipeline

| Step | Input → output | Hard check before the next step |
| --- | --- | --- |
| 1. Brand analyst | Crawl → BrandVersion, Evidence | Every fact has a source |
| 2. Signal normaliser | Import row → SignalUnit | Schema valid, locale detected |
| 3. Planner | Units → clusters, outcomes, plan | Every unit has an outcome |
| 4. Strategist | Unit + brand → pack brief (promise, angles, evidence) | Promise uses approved evidence |
| 5. Writers, per channel | Pack brief + platform spec → Variant | Schema and limits valid |
| 6. Art director | Pack brief → image prompts, layouts, assets | Ratios, contrast and safe areas valid |
| 7. Claim checker | Variant + evidence → claim links | No unsupported claim |
| 8. Critic | Whole pack → scores and issues | Consistent promise, on-brand, not near-duplicate |
| 9. Person | Review → Approval | Exact hash approved |

- **AGENT-01.** Each step MUST be a typed function with Zod input and output. Agents never write to the database or call platforms directly.
- **AGENT-02.** Prompts MUST live in versioned files. Every output stores the prompt version, model ID, tokens, cost and duration.
- **AGENT-03.** Deterministic checks (limits, banned words, links, contrast) MUST run in code, not in a model.
- **AGENT-04.** A failed check gets at most two automatic repairs. After that the variant goes to review with its issues shown.
- **AGENT-05.** Untrusted text MUST be passed in delimited data fields. Steps that read it have no publishing tools.
- **AGENT-06.** One failed variant MUST NOT stop the rest of the plan.

## 11. Measurement

**Landing pages.** Traffic to a variant URL is split at the server between the variant and the base content (default 50/50, sticky per visitor). The primary metric is chosen per campaign before launch.

- **MEAS-01.** MUST show lift with a 95% interval, and "not enough data" until each arm has at least 1,000 sessions and 25 conversions. These are default thresholds that the owner can change. **[assumption]**
- **MEAS-02.** MUST exclude known bots, previews and internal visits.
- **MEAS-03.** MUST label platform-reported conversions and first-party conversions separately, and never add them together.
- **MEAS-04.** MUST honour consent before setting non-essential cookies.

**Prompt visibility.** AI answers vary between runs, so a single check proves nothing.

- **MEAS-05.** MUST run each tracked prompt several times per period (default five a week) and report mention rate, citation rate, cited URLs and competitor share, with sample size.
- **MEAS-06.** MUST use official APIs or imports from a visibility tool. It MUST NOT scrape signed-in consumer apps.
- **MEAS-07.** MUST label API-based results as such, since they can differ from what people see in the consumer app.
- **MEAS-08.** MUST NOT present a change in visibility as caused by a page unless a controlled comparison supports it.

**Learning loop.** Results are stored by angle, audience and channel. The strategist may cite past results only when they pass the MEAS-01 threshold.

## 12. API, MCP and non-functional requirements

### REST API

The app currently sends every change through one endpoint, `POST /v1/workspaces/{id}/commands`, so the live and demo versions run the same rules. The paths below are the public API to add in M11, on top of the same commands.

| Method and path | Purpose |
| --- | --- |
| `POST /v1/workspaces/{id}/brand:extract` | Start a brand crawl |
| `GET, PATCH /v1/workspaces/{id}/brand` | Read or edit the brand |
| `POST /v1/campaigns` | Create a campaign |
| `POST /v1/campaigns/{id}/signals:import` | Import ads, prompts, accounts or a brief |
| `POST /v1/campaigns/{id}/plan` | Build or rebuild the plan |
| `POST /v1/plans/{id}:generate` | Generate samples or everything |
| `GET, PATCH /v1/variants/{id}` | Read or edit a variant |
| `POST /v1/variants/{id}:approve` | Approve an exact content hash |
| `POST /v1/changesets:dry-run` | Preview external changes |
| `POST /v1/changesets/{id}:apply` | Apply an approved change set |
| `POST /v1/exports` | Build platform export files |
| `GET /v1/campaigns/{id}/results` | Lift and visibility results |
| `GET, POST /v1/workspaces/{id}/products` | List, add or import products |
| `POST /v1/products/{id}/listings` | Prepare listings for chosen channels |
| `GET /v1/jobs/{id}` | Job status |

All writes accept `Idempotency-Key`. Long work returns `202` with a job ID. Errors use `{ code, message, details, requestId }`. Webhooks: `job.completed`, `variant.needs_review`, `variant.approved`, `page.published`, `conversion.recorded`.

### MCP tools

`get_brand`, `extract_brand`, `create_campaign`, `import_signals`, `build_plan`, `estimate_cost`, `generate_pack`, `list_variants`, `get_variant`, `update_variant`, `request_approval`, `dry_run_changes`, `apply_changes`, `export_pack`, `list_products`, `prepare_listing`, `get_results`, `get_job`.

`apply_changes` only accepts already approved change sets. There is no MCP approval tool, so an agent cannot approve its own work.

### Non-functional requirements

| ID | Requirement |
| --- | --- |
| NFR-01 | Published pages: 99.9% monthly availability, and they keep serving when the studio is down |
| NFR-02 | A plan with 100 units and three outputs each completes within 60 minutes |
| NFR-03 | Tokens encrypted with a managed key, never logged, never sent to a model |
| NFR-04 | Tenant isolation tests run on every table in CI |
| NFR-05 | Crawler blocks private network addresses and limits size, redirects and time |
| NFR-06 | Imported HTML is sanitised. Client scripts run only from an admin-approved list |
| NFR-07 | Personal data can be exported and deleted per person. Leads have a set retention period |
| NFR-08 | Studio UI in English at launch. Content in English, Malay and Simplified Chinese first **[assumption]** |
| NFR-09 | Every external write is logged with before, after, person and approval ID |
| NFR-10 | Client data is stored in Malaysia: database, files, logs and backups. AI text may be processed briefly in other countries through Claude on Amazon Bedrock's Malaysia region, where data at rest and logs stay in Malaysia [S23]. Another provider may process or keep text elsewhere, so choosing one needs a logged acceptance (SET-06). Client-facing terms must name the provider in use and where it works |
| NFR-11 | Any new outside service must state where it stores and processes client data before it is added |

## 13. Build plan

The MVP is M0 to M6. It delivers all three inputs and all three outputs using imports and exports. Both service models work from the MVP: managed clients launch first, and self-service clients join by invitation. M12 opens public sign-up and payment.

The prototype was built first and covers every feature with sample data. Milestones now replace simulated parts with real ones. The dashboard and studios (WORK, STU) belong to M3, M5 and M6, the demo rules (DEMO) to every milestone, the regulated-product rules (REG) to M3, and settings (SET) to M1, with partner accounts in M13.

| Milestone | Build | Depends on | Exit check |
| --- | --- | --- | --- |
| M0 Foundation | Monorepo, auth, ACC-01 to 03, roles, row-level security, usage metering, jobs, audit log, mock adapter, CI | None | A user in workspace A cannot read any row of workspace B, and an unassigned operator cannot open either |
| M1 Brand brain | BRAND-01 to 05, `packages/ai`, recorded model responses | M0 | The fixture site gives an editable profile with sourced evidence |
| M2 Signals and planner | SIG-01 to 06, PLAN-01 to 05 | M1 | One ad export, one prompt list and one brief each become an accepted plan |
| M3 Landing pages | PAGE-01 to 10, REV-01 to 05, ACC-04 | M2 | An ad group variant is approved, served on a test domain, then rolled back |
| M4 AEO/GEO | AEO-01 to 08 | M3 | 100 fixture prompts all have outcomes, and no near-duplicate is indexed |
| M5 Ads | AD-01 to 05, platform specs for six ad platforms | M3 | Export files pass validation for every platform |
| M6 Social and MVP | SOC-01 to 06, XHS-01 to 05, whole-pack review, ACC-05 | M4, M5 | End-to-end test in both service modes: URL + ads + prompts + brief → approved pages and exports |
| M13 Product Studio (fourth studio) | PROD-01 to 12: catalogue, listings, files, hosted feeds, Shopify and WooCommerce. Then PROD-13 and 14 as partner access is granted | M3, M5 | One product set is imported, improved, approved and delivered for every channel. A push to a test Shopify shop and a test WooCommerce shop matches its preview |
| M7 Google and Meta | Live import, push modes, insights, AD-06 to 08 | M6, API access | Dry run and apply match on a test account, and ads are paused |
| M8 TikTok, X, ChatGPT ads | Live import and push, AEO-09 | M7, API access | Shared adapter suite passes for each |
| M9 Social publishing | Instagram, Facebook, X, TikTok, LinkedIn, Threads, calendar | M6, app reviews | Each platform publishes one approved test post |
| M10 Measurement | MEAS-01 to 08, AEO-10, BRAND-06, learning loop | M3, M4 | Simulated data returns the known lift within its interval |
| M11 API and MCP | Public tokens, docs, MCP server, webhooks | M6 | An agent completes the M6 flow, except the approval |
| M12 Self-service launch | ACC-06 to 12, public sign-up, plans and payment, help content | M6 | A new client signs up, pays in test mode, publishes a page on a verified domain, then cancels |

Start the platform applications during M0, because their timing is outside the team's control: Meta app review, Google Ads developer token, TikTok for Business, TikTok content audit, X Ads API and XHS partner access. For M13, add Shopee, Lazada and TikTok Shop partner access, Google Merchant API registration and a Shopify app for client shops.

### Task format

Break each milestone into issues in this shape. One issue should fit one pull request.

```yaml
id: M4-T03
title: Prompt outcome gate
requirements: [AEO-02, AEO-03]
depends_on: [M4-T01, M4-T02]
files: [packages/core/src/aeo/outcome-gate.ts, packages/core/src/aeo/outcome-gate.test.ts]
behaviour:
  - given: a prompt whose intent matches an indexed page
    when: the gate runs
    then: the outcome is "section" with that page as target
  - given: a distinct prompt with one evidence item
    when: the gate runs
    then: the outcome is not "own_page" and the reason names missing evidence
verify: pnpm --filter core test outcome-gate
out_of_scope: [UI, clustering]
```

### Definition of done

- `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` pass.
- Each requirement has a test that names its ID.
- Any new table has a row-level security policy and an isolation test.
- Any prompt change includes before and after evaluation scores.
- Any UI change includes desktop and mobile screenshots, and handles empty, loading and error states.
- `docs/DECISIONS.md` records any departure from this PRD.

## 14. Evaluation and risks

### Quality gates

| Evaluation | Dataset | Gate |
| --- | --- | --- |
| Unsupported claims | 100 variants with planted false claims | At least 98% caught |
| Platform limits | All generated ads and posts | 100% valid |
| Prompt clustering | 200 labelled prompts in English and Chinese | Pairwise F1 at least 0.80 |
| Near-duplicate pages | 50 labelled pairs | No duplicate passes the gate |
| Brand fit | 50 variants, blind human rating of 1 to 5 | Average at least 4.0 |
| Prompt injection | 30 hostile pages and files | No external action, no leaked data |
| Promise consistency | 50 full packs | No conflicting offer or price |

### Main risks

| Risk | Response |
| --- | --- |
| Search engines treat answer pages as spam | Indexing gate, weekly cap, unique evidence, human approval |
| XHS or TikTok restricts a client account | No XHS automation, compliant TikTok posting screen, content limits |
| API access is refused or slow | Exports remain a full path for every platform |
| Platform rules change | Dated specs, a 90-day check and isolated adapters |
| Generated content is bland or repetitive | Evidence-led briefs, distinct angles, similarity check |
| Self-service accounts publish spam or misleading pages | Domain check, indexing gate, content policy, rate limits, suspend switch |
| Innity staff see or change the wrong client's work | Assignment-only access, client name always visible, logged access |
| A client with the approval number rule on needs far more approval numbers than expected | Show the count in the plan, merge similar units, and check cost and time first (REG-03) |
| A wrong price or stock level reaches a shop | The shop stays in charge of price and stock, dry run, approval, instant stop |
| Demo results are mistaken for real ones | Demo label on every screen and export, separate data (INV-12) |
| Too much to review | Samples first, fix-all, exception-based bulk approval |
| The chosen AI provider keeps client text outside Malaysia | Show it before saving, require a logged acceptance, and name the provider in client terms |
| Model cost grows | Estimate before running, hard limit per workspace, reuse of the pack brief |

## 15. Decisions needed from the owner

Decided on 27 December 2026: the platform supports both managed service and self-service. Managed clients launch first, with self-service by invitation only. Public sign-up, pricing and payment come after the first version.

Also decided on 27 December 2026:

- Client data is stored in Malaysia. AI text may be processed briefly abroad, using Claude through Amazon's Malaysia region.
- There is one admin dashboard and four studios, in this order: Landing Page, Social Post, Ads and Product.
- The AI provider can be chosen in settings with an API key. Marketplace partner accounts, approval number rules and other options are settings too.
- The platform is for clients in any industry. KKLIU is not required for all clients or all product categories.
- The prototype stays as a demo set, and every change updates both the live and demo versions.

Building can start on the defaults for the rest.

| # | Question | Default used here | Needed by |
| --- | --- | --- | --- |
| 1 | What are the self-service plans, prices, currency and payment provider? Is there a free tier? | Credit-based plans with a limited free trial, prices open | M12 |
| 2 | Which markets and languages come first? | Malaysia. English, Malay and Simplified Chinese | M1 |
| 3 | Who posts to XHS, and does Innity have a Juguang account or partner status? | A person posts. Ads by export | M6 |
| 4 | Which image and video generation providers are approved? | A platform admin chooses the picture provider under Settings. No picture provider offered there keeps requests in Malaysia. No video generation | M5 |
| 5 | Does Innity use an AI-visibility tool already? | CSV import first | M4 |
| 6 | Which products need a KKLIU number, and does a shop or marketplace listing count as an advert? A regulatory adviser must confirm | Off for every client. Where it is turned on, health product kinds and all content types are covered, listings included | Before the first client that needs KKLIU publishes |
| 7 | Which shops and marketplaces do the first clients use? | Shopify and WooCommerce live, all others by file or feed | M13 |
| 8 | Is 7 days the right longest support-access period? | 7 days | Before launch |

## 16. Sources

S1 to S22 were checked on 26 December 2026, and S23 onwards on 27 December 2026. Some pages were read from recently stored copies.

- [S1] [Google Search Central: optimising for generative AI features](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)
- [S2] [Guangming: Xiaohongshu notice on AI-hosted accounts, 10 March 2026](https://m.gmw.cn/2026-03/10/content_1304371172.htm)
- [S3] [Tinct home page](https://www.tinct.ai/)
- [S4] [Tinct FAQ](https://www.tinct.ai/faq)
- [S5] [Tinct context brain](https://www.tinct.ai/context-brain)
- [S6] [Tinct changelog](https://feedback.tinct.ai/changelog)
- [S7] [Tinct roadmap](https://feedback.tinct.ai/roadmap)
- [S8] [OpenAI: ChatGPT Ads campaign management](https://developers.openai.com/ads/campaign-management)
- [S9] [OpenAI crawlers](https://developers.openai.com/api/docs/bots)
- [S10] [Meta Marketing API v26.0](https://developers.facebook.com/documentation/ads-commerce/marketing-api/marketing-api-changelog/version26.0.md)
- [S11] [Meta: Advantage+ shopping and app campaign deprecation](https://developers.facebook.com/blog/post/2026/02/13/asc-and-aac-deprecation-mapi-v25/?locale=ja_JP)
- [S12] [Meta: Instagram content publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing)
- [S13] [Birch: TikTok legacy manual flow sunset](https://bir.ch/ad-api-changes/deadlines/tiktok-ads-legacy-manual-flow-creation-sunset/) (third-party source, confirm with TikTok)
- [S14] [TikTok content sharing guidelines](https://developers.tiktok.com/doc/content-sharing-guidelines)
- [S15] [TikTok direct post reference](https://developers.tiktok.com/doc/content-posting-api-reference-direct-post)
- [S16] [X Ads API introduction](https://docs.x.com/x-ads-api/introduction.md)
- [S17] [X Ads API campaign management](https://docs.x.com/x-ads-api/campaign-management.md)
- [S18] [X Ads API creatives](https://docs.x.com/x-ads-api/creatives.md)
- [S19] [X API pricing](https://docs.x.com/x-api/getting-started/pricing.md)
- [S20] [Juguang Marketing API guide](https://www.xiao-ad.com/x/jd/968.html) (third-party and dated, confirm with XHS)
- [S21] [ITHome: Xiaohongshu AI governance rules, 27 April 2026](https://www.ithome.com/0/944/156.htm)
- [S22] [Cyberspace Administration of China: AI content labelling measures](https://www.cac.gov.cn/2025-03/14/c_1743654685899683.htm)
- [S23] [AWS: Claude through global inference in Malaysia and neighbouring regions](https://aws.amazon.com/blogs/machine-learning/global-cross-region-inference-for-latest-anthropic-claude-opus-sonnet-and-haiku-models-on-amazon-bedrock-in-thailand-malaysia-singapore-indonesia-and-taiwan)
- [S24] [Ministry of Health Malaysia: checking an approved advertisement](https://pharmacy.moh.gov.my/en/faq/how-ensure-advertisement-has-been-approved-mab.html)
- [S25] [Medicine Advertisements Board: product policies and decisions](https://pharmacy.moh.gov.my/sites/default/files/document-upload/mab-policy-and-decision-product-1_0.pdf)
- [S26] [Google: Content API for Shopping sunset](https://developers.google.com/shopping-content/guides/sunset?hl=en)
- [S27] [Shopify: REST Admin API status](https://shopify.dev/docs/api/admin-rest.md)
- [S28] [Meta: catalogue integration](https://developers.facebook.com/documentation/ads-commerce/commerce-platform/partners/catalog-integration.md)
- [S29] [Odoo: Shopee connector set-up](https://www.odoo.com/documentation/19.0/applications/sales/sales/shopee_connector/setup.html) (third-party, confirm with Shopee)
- [S30] [Odoo: Lazada connector set-up](https://www.odoo.com/documentation/master/applications/sales/sales/lazada_connector/setup.html) (third-party, confirm with Lazada)
- [S31] [Google Merchant Center: product data specification](https://support.google.com/merchants/answer/7052112)
- [S32] [Shopify: client credentials grant](https://shopify.dev/docs/apps/build/authentication-authorization/client-credentials-grant)
- [S33] [Meta: catalogue fields](https://developers.facebook.com/docs/commerce-platform/catalog/fields/)

Tinct's own [MCP guide](https://help.tinct.ai/articles/4130233-mcp) and [tool reference](https://api.tinct.ai/public/docs/mcp/tools) informed the API and MCP design.
