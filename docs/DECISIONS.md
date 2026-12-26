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
| An advertising approval number (KKLIU) belongs to one content hash, and publishing health products needs one | Malaysia's Medicine Advertisements Board approves each advert. Changing the text needs a new approval | Confirm the exact rule for each product with a regulatory adviser |
| Accounts come only from an invitation or `pnpm admin:create` | Self-service is by invitation in the first version | M12 |
| Email and password only | Google sign-in and SSO need credentials that don't exist yet | |
| TypeScript 6 | `typescript-eslint` doesn't support 7 yet | |

## Not done yet

- Real model writers, website reading, ad and social connections, AI answer sampling, visitor measurement, custom domains and payment. All are simulated.
- The client review link opens as a preview for signed-in people. It has no public address yet.
- Invitation emails aren't sent. An admin copies the link.
- Platform limits other than ChatGPT Ads haven't been checked against each platform's current documentation (`verified_at` is empty). Check them in M5.
- The buttons on public pages don't lead anywhere yet.
- Where client data is stored is undecided. It has to be settled before hosting.
