# Sample data

These clients are the demo set. Their websites are never read and no AI model writes for them, on the server or in the single-file prototype. A client added under Clients on the server is a real one.

The four sample clients are Flavettes, Champs and Eyeglo (managed) and Iroro (self-service), under Duopharma Consumer Healthcare.

**From public pages:** product names, ingredients, amounts and directions. Each fact in `packages/prototype/src/seed/brands.ts` has its source URL. Some quotes are shortened, so check the source before using one.

**Made up:** all people, campaigns, ad groups, due dates, who each pack is assigned to, the failed writing run in Flavettes, prompt volumes, visit and conversion numbers, AI answers and approval numbers (`KKLIU 0000/2026`).

**Made up in Product Studio:** prices, stock, product codes, registration numbers (`MAL0000…`), shop addresses and everything shown as sent. The demo shops, marketplaces and feeds are simulated.

**Rules:** Flavettes, Champs and Eyeglo have the KKLIU rule on because they are health brands. Iroro has it off, as every new client does. The Settings screen works in the single-file prototype, except that it never takes a key or calls a service.

**Stand-ins:** colours, fonts and illustrations. They are not the brands' own assets.

Some outputs break a rule on purpose, such as "No. 1" or "50,000 customers" without evidence, to show how the checks stop them.

Nothing here has been approved by Duopharma. Don't publish it.

## Sample people

| Person | Shows |
| --- | --- |
| Farah Idris | Client owner with all four brands |
| Aina Rahman | Innity operator assigned to the three managed brands. Can't approve |
| Tan Mei Ling | Client approver |
| Kumar Raj | Runs Iroro alone |
| Daniel Wong | Innity platform admin. Manages clients, sees no content |
| Jason Lee | Innity operator with no clients |
