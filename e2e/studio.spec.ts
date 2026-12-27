import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { workspaceIdOf } from "@ics/prototype";
import { startFixtureSite } from "../tests/fixture-site.ts";

async function signInAs(page: Page, name: string) {
  await page.goto("/sign-in");
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: "Admin dashboard" })).toBeVisible();
}
const send = (page: Page, workspace: string, cmd: object, headers: Record<string, string> = {}) =>
  page.request.post(`/v1/workspaces/${workspaceIdOf(workspace)}/commands`, { data: cmd, headers: { origin: "http://localhost:3100", "idempotency-key": crypto.randomUUID(), ...headers } });

test("nobody reaches anything before signing in", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/sign-in/);
  expect((await page.request.get("/v1/session")).status()).toBe(401);
  expect((await page.request.get(`/v1/workspaces/${workspaceIdOf("champs")}`)).status()).toBe(401);
});

test("M0 exit: a client sees only their own brand", async ({ page }) => {
  await signInAs(page, "Kumar Raj");
  const brands = page.locator("#brand-switch");
  await expect(brands.getByRole("option")).toHaveText(["All brands", "Iroro"]);
  await page.goto("/#flavettes-overview");
  await expect(page.getByRole("heading", { name: "That brand wasn't found" })).toBeVisible();
  const hidden = await page.request.get(`/v1/workspaces/${workspaceIdOf("flavettes")}`);
  const absent = await page.request.get("/v1/workspaces/0f1a0000-0000-4000-8000-0000000000ff");
  expect([hidden.status(), absent.status()]).toEqual([404, 404]);
  expect((await hidden.json()).message).toBe((await absent.json()).message);
  expect((await send(page, "flavettes", { type: "unit.archive", unitId: "x" })).status()).toBe(404);
});

test("M0 exit: an operator can't open a client they aren't assigned to", async ({ page }) => {
  await signInAs(page, "Jason Lee");
  for (const slug of ["flavettes", "champs", "eyeglo", "iroro"]) expect((await page.request.get(`/v1/workspaces/${workspaceIdOf(slug)}`)).status()).toBe(404);
});

test("a write from another site is refused", async ({ page }) => {
  await signInAs(page, "Kumar Raj");
  const res = await send(page, "iroro", { type: "unit.archive", unitId: "x" }, { origin: "https://elsewhere.example" });
  expect(res.status()).toBe(403);
});

test("signals become a plan, the worker makes the content, and an edited page goes live", async ({ page, browser }) => {
  await signInAs(page, "Kumar Raj");
  await page.goto("/#iroro-campaigns");
  await page.getByRole("button", { name: "New campaign" }).click();
  await page.getByLabel("Name").fill("Merdeka hair care");
  await page.getByLabel("Goal").fill("First purchase");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("heading", { name: "Merdeka hair care" })).toBeVisible();
  await page.getByRole("button", { name: "Add signals" }).first().click();
  await page.getByLabel("Or paste it here").fill("Campaign,Ad group,Headline\nMerdeka,Weekend hikers,Fresh after the trail");
  await page.getByRole("button", { name: "Add these" }).click();
  await page.getByRole("button", { name: "See the signals" }).click();
  await page.getByRole("button", { name: "Build the plan" }).click();
  // Nobody presses Generate: an accepted plan starts by itself, and its pictures follow.
  await page.getByRole("button", { name: "Accept and start" }).click();
  await expect(page.getByText("Everything in this plan has been made.")).toBeVisible({ timeout: 25_000 });
  const added = async () => { const { state } = await (await page.request.get(`/v1/workspaces/${workspaceIdOf("iroro")}`)).json(); return Object.values(state.picture as Record<string, { status: string }>).filter((p) => p.status === "done").length; };
  await expect.poll(added, { timeout: 25_000 }).toBeGreaterThan(0);
  await expect(page.getByText(/^Making \d+ picture/)).toHaveCount(0);

  await page.getByRole("link", { name: /outputs$/ }).first().click();
  const headline = page.getByLabel("Headline").first();
  await headline.fill("Fresh hair after every trail");
  await headline.blur();
  await expect(page.getByText("Saved. This version needs approval.")).toBeVisible();
  await page.getByRole("button", { name: "Approve this version" }).click();
  await page.getByRole("button", { name: "Publish the page" }).click();
  await expect(page.getByText("The page is live.")).toBeVisible();

  // A visitor with no account and no JavaScript reads the whole page.
  const visitor = await browser.newContext({ javaScriptEnabled: false });
  const visit = await visitor.newPage();
  await visit.goto("/p/iroro/weekend-hikers");
  await expect(visit.getByRole("heading", { level: 1 })).toHaveText("Fresh hair after every trail");
  await expect(visit.locator(".lp-hero .photo")).toBeVisible();
  await expect(visit.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  expect((await visit.goto("/p/iroro/not-a-page"))?.status()).toBe(404);
  await visitor.close();
});

test("each studio edits in place, saves, and sends the output back to review", async ({ page }) => {
  await signInAs(page, "Kumar Raj");
  const state = async () => (await (await page.request.get(`/v1/workspaces/${workspaceIdOf("iroro")}`)).json()).state as { variant: Record<string, { id: string; channel: string; status: string; version: number; content: Record<string, unknown> }> };
  const pick = async (channel: string) => Object.values((await state()).variant).find((v) => v.channel === channel && v.status !== "archived")!;
  const edits = [["ads", "meta_ads", "Headline"], ["posts", "instagram", "Caption"], ["pages", "landing_page", "Headline, "]] as const;
  for (const [studio, channel, label] of edits) {
    const before = await pick(channel);
    await page.goto(`/#iroro-${studio}-${before.id}`);
    const text = page.locator("main").getByRole("textbox", { name: new RegExp(`^${label}`) }).and(page.locator("[contenteditable]")).first();
    await text.click();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("Fresh hair every day");
    await page.locator("main h1").first().click();
    await expect(page.getByText("Saved. This version needs approval.")).toBeVisible();
    // The message can be left over from the studio before, so wait for the saved version itself.
    await expect.poll(async () => (await state()).variant[before.id]!.version, studio).toBe(before.version + 1);
    const after = (await state()).variant[before.id]!;
    expect(after.status, studio).toBe("needs_review");
    expect(JSON.stringify(after.content)).toContain("Fresh hair every day");
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.getByRole("button", { name: "Redo", exact: true })).toBeEnabled();
    expect((await state()).variant[before.id]!.content, studio).toEqual(before.content);
  }
});

test("the client approves and Innity's operator can't", async ({ page }) => {
  await signInAs(page, "Aina Rahman");
  await page.goto("/#champs-review");
  await expect(page.getByRole("button", { name: "Fix many at once" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Choose packs to approve/ })).toHaveCount(0);
  const state = (await (await page.request.get(`/v1/workspaces/${workspaceIdOf("champs")}`)).json()).state as { variant: Record<string, { id: string; status: string; contentHash: string }> };
  const waiting = Object.values(state.variant).find((v) => v.status === "needs_review")!;
  expect((await send(page, "champs", { type: "variant.approve", items: [{ variantId: waiting.id, contentHash: waiting.contentHash }] })).status()).toBe(403);
});

test("an invited person makes an account and joins one brand", async ({ page, browser }) => {
  await signInAs(page, "Kumar Raj");
  await page.goto("/#iroro-people");
  await page.getByRole("button", { name: "Invite someone" }).click();
  await page.getByLabel("Email").fill("new.person@client.example");
  await page.getByRole("button", { name: "Create the invitation" }).click();
  await expect(page.getByText(/new.person@client.example is invited/)).toBeVisible();
  const { account } = await (await page.request.get(`/v1/workspaces/${workspaceIdOf("iroro")}`)).json();
  const link = account.invitations.find((i: { email: string }) => i.email === "new.person@client.example").link as string;

  const context = await browser.newContext();
  const guest = await context.newPage();
  await guest.goto(link);
  await guest.getByLabel("Your name").fill("New Person");
  await guest.getByLabel("Choose a password").fill("a-long-enough-password");
  await guest.getByRole("button", { name: "Create account and join" }).click();
  await expect(guest.getByRole("button", { name: /^New Person/ })).toBeVisible();
  await expect(guest.locator("#brand-switch").getByRole("option")).toHaveText(["All brands", "Iroro"]);
  await guest.goto(link);
  await expect(guest.getByRole("heading", { name: "This invitation can't be used" })).toBeVisible();
  await context.close();
});

const SCREENS = ["home", "all-approvals", "all-decisions", "all-workflow", "all-operations", "all-manage", "all-ads", "all-posts", "all-pages", "all-products", "flavettes-products", "eyeglo-channels", "flavettes-approvals-fix", "champs-workflow", "flavettes-operations", "champs-rules", "eyeglo-ads", "eyeglo-posts", "eyeglo-pages", "eyeglo-pages-original", "flavettes-overview", "champs-brand", "eyeglo-page", "champs-campaigns-cca", "eyeglo-prompts", "champs-review", "flavettes-pack-ufa4", "iroro-publish", "eyeglo-calendar", "champs-results", "flavettes-connections", "champs-people", "iroro-account"];
for (const [label, width] of [["desktop", 1280], ["phone", 390]] as const)
  test(`every screen is accessible and fits on a ${label}`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width, height: 844 });
    await signInAs2(page);
    for (const screen of SCREENS) {
      await page.goto(`/#${screen}`);
      await expect(page.locator("main h1").first(), screen).toBeVisible();
      await expect(page.getByText("Loading…"), screen).toHaveCount(0);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${screen} scrolls sideways`).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      expect.soft(violations.map((v) => `${v.id}: ${v.nodes[0]?.target} (${v.nodes.length}) ${v.nodes[0]?.failureSummary?.slice(0, 200)}`), screen).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
/** On a phone the signed-in name sits inside the closed menu. */
async function signInAs2(page: Page) {
  await page.goto("/sign-in");
  await page.getByRole("button", { name: /^Farah Idris/ }).click();
  await expect(page.getByRole("heading", { name: /waiting for review/ })).toBeVisible();
}

test("BRAND-01: a real client's website, content and pictures are made without a click, and a real client is never simulated", async ({ page }) => {
  const site = await startFixtureSite(4310);
  try {
    await signInAs(page, "Daniel Wong");
    const account = (data: object) => page.request.post("/v1/account", { data, headers: { origin: "http://localhost:3100", "idempotency-key": crypto.randomUUID() } });
    const { workspaceId } = await (await account({ type: "client.create", organisation: "Kopi Lintang Sdn Bhd", brand: "Kopi Lintang", website: site.url, serviceMode: "managed", ownerEmail: "owner@kopi.example" })).json();
    const { staff } = await (await page.request.get("/v1/session")).json();
    await account({ type: "staff.assign", workspaceId, userId: staff.find((p: { name: string }) => p.name.startsWith("Aina")).id });
    await signInAs(page, "Aina");
    await page.goto("/#kopilintang-brand");
    await expect(page.getByText("kept 4 facts with a source")).toBeVisible({ timeout: 25_000 });
    await expect(page.getByLabel("Tagline")).toHaveValue("Slow coffee for quick mornings");
    await expect(page.getByText("We buy from 14 farms in Sabah and Johor.")).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    if (process.env.SHOTS) {
      await page.screenshot({ path: `${process.env.SHOTS}/brand.png`, fullPage: true });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: `${process.env.SHOTS}/brand-phone.png`, fullPage: true });
    }
    // The same client, with a plan accepted through the API as a person would on the screen.
    const cmd = async (data: object) => (await (await page.request.post(`/v1/workspaces/${workspaceId}/commands`, { data, headers: { origin: "http://localhost:3100", "idempotency-key": crypto.randomUUID() } })).json()).result;
    const { campaignId } = await cmd({ type: "campaign.create", name: "Office coffee", goal: "First orders", input: "Ad export", offer: "Order your first box" });
    await cmd({ type: "signals.import", campaignId, source: "ads", platform: "meta", text: "Ad group,Headline\nDrip coffee at work,A better cup" });
    await cmd({ type: "plan.build", campaignId, channels: ["landing_page", "meta_ads", "instagram"] });
    await cmd({ type: "plan.accept", campaignId });
    const state = async () => (await (await page.request.get(`/v1/workspaces/${workspaceId}`)).json()).state as { picture: Record<string, { id: string; status: string; variantId: string }>; variant: Record<string, { id: string; channel: string; status: string }> };
    await expect.poll(async () => Object.values((await state()).picture).filter((p) => p.status === "done").length, { timeout: 25_000 }).toBe(5);
    const s = await state();
    expect(Object.values(s.variant).every((v) => v.status === "needs_review")).toBe(true);
    const ofPage = Object.values(s.picture).find((p) => s.variant[p.variantId]!.channel === "landing_page")!;
    const address = `/v1/workspaces/${workspaceId}/pictures/${ofPage.id}`;
    const picture = await page.request.get(address);
    expect([picture.status(), picture.headers()["content-type"]]).toEqual([200, "image/png"]);
    // A draft's picture isn't public, and to another client it doesn't exist.
    expect((await page.request.get(`/p/kopilintang/drip-coffee-at-work/pictures/${ofPage.id}`)).status()).toBe(404);
    for (const [studio, channel] of [["pages", "landing_page"], ["ads", "meta_ads"], ["posts", "instagram"]] as const) {
      await page.goto(`/#kopilintang-${studio}-${Object.values(s.variant).find((v) => v.channel === channel)!.id}`);
      await page.reload(); // The campaign was made outside this page.
      await expect(page.locator("main .photo").first()).toHaveJSProperty("naturalWidth", 8);
      await expect(page.getByRole("button", { name: "Make another picture" })).toBeVisible();
      expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => [v.id, v.nodes[0]!.html])).toEqual([]);
    }
    await signInAs(page, "Kumar Raj");
    expect((await page.request.get(address)).status()).toBe(404);
  } finally {
    await site.close();
  }
});

test("Product Studio: import, prepare, approve and publish a feed that only its address opens", async ({ page, browser }) => {
  await signInAs(page, "Kumar Raj");
  await page.goto("/#iroro-products");
  await expect(page.getByRole("heading", { name: "Product studio" })).toBeVisible();
  await page.getByRole("button", { name: "Import products" }).click();
  await page.getByLabel("Or paste the rows").fill("SKU,Name,Description,Price,Stock,Link,Image\nE2E-1,Travel hair kit,A small kit for a weekend bag with two bottles inside.,19.90,5,https://shop.example/kit,https://shop.example/kit.jpg");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByText("1 added, 0 updated.")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByLabel("Choose Travel hair kit").check();
  await page.getByRole("button", { name: "Prepare listings" }).click();
  await page.getByLabel("Shopify").uncheck();
  await page.getByLabel("TikTok Shop").uncheck();
  await page.getByRole("button", { name: "Prepare 1 listing" }).click();
  await page.getByRole("link", { name: "Travel hair kit" }).click();
  await page.getByRole("button", { name: "Facebook and Instagram shops" }).click();
  await page.getByRole("button", { name: "Approve this version" }).click();
  await expect(page.locator(".listing").getByText("Ready to send")).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.map((v) => [v.id, v.nodes[0]!.html])).toEqual([]);

  await page.goto("/#iroro-channels");
  const row = page.locator(".shops > li").filter({ hasText: "Facebook and Instagram shops" });
  await row.getByRole("button", { name: "Update the feed" }).click();
  await expect(page.getByText("The feed is up to date.")).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.map((v) => [v.id, v.nodes[0]!.html])).toEqual([]);
  await row.getByRole("button", { name: "Feed address" }).click();
  const address = await row.locator("code").innerText();
  const visitor = await (await browser.newContext()).newPage();
  const feed = await visitor.request.get(address);
  expect(feed.headers()["content-type"]).toContain("text/csv");
  expect(await feed.text()).toContain("E2E-1");
  expect((await visitor.request.get(address.slice(0, -1) + "0x")).status()).toBe(404);
});

test("Settings: a platform admin sets the AI service, KKLIU rules and partner accounts, and nobody else can", async ({ page, browser }) => {
  const clean = async () => expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => [v.id, v.nodes[0]!.html])).toEqual([]);
  const other = await (await browser.newContext()).newPage();
  await signInAs(other, "Farah Idris");
  expect((await other.request.get("/v1/settings")).status()).toBe(404);
  await other.goto("/#all-settings");
  await expect(other.getByText("This page is for platform admins")).toBeVisible();

  await signInAs(page, "Daniel Wong");
  await page.goto("/#all-manage");
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await expect(page.getByText("Not confirmed by an adviser yet")).toBeVisible();
  await clean();
  if (process.env.SHOTS) {
    await page.screenshot({ path: `${process.env.SHOTS}/settings.png`, fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.screenshot({ path: `${process.env.SHOTS}/settings-phone.png`, fullPage: true });
    await page.setViewportSize({ width: 1280, height: 860 });
  }

  await page.getByRole("button", { name: "Choose a service" }).click();
  await expect(page.getByText("Kept in Malaysia")).toBeVisible();
  await page.getByLabel("Provider").selectOption("other");
  await expect(page.getByText("Kept outside Malaysia", { exact: true })).toBeVisible();
  await clean();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/settings-ai.png` });
  await page.getByLabel("Address").fill("https://169.254.169.254/v1");
  await page.getByLabel("API key").fill("sk-browser-test-0001");
  await page.getByLabel("Model").fill("kopi-large");
  await page.getByLabel("Innity accepts").check();
  await page.getByRole("button", { name: "Test and save" }).click();
  await expect(page.getByText("isn't a public website address")).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Choose a picture service" }).click();
  // Claude writes but doesn't draw, so it isn't offered here.
  await expect(page.getByLabel("Provider").getByRole("option", { name: /Claude/ })).toHaveCount(0);
  await expect(page.getByLabel("Model")).toHaveValue("gpt-image-2.6-flare");
  await clean();
  await page.getByRole("button", { name: "Close", exact: true }).click();

  await page.getByRole("button", { name: "Add TikTok Shop" }).click();
  await page.getByLabel("App key").fill("abc123");
  await page.getByLabel("Service ID").fill("7712");
  await page.getByLabel("App secret").fill("partner-secret-0001-WXYZ");
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Ends in WXYZ")).toBeVisible();
  expect(await (await page.request.get("/v1/settings")).text()).not.toContain("partner-secret");
  await page.getByRole("button", { name: "Remove TikTok Shop" }).click();
  await expect(page.getByText("TikTok Shop partner account removed")).toBeVisible();
});
