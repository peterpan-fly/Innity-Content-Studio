import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const FILE = new URL("../dist/prototype.html", import.meta.url).href;

// The single-file prototype needs no server. Build it first with `pnpm prototype:build`.
test("the clickable prototype keeps changes, switches person and starts again", async ({ page }) => {
  expect(fileURLToPath(FILE)).toContain("prototype.html");
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const screen of ["all-approvals", "all-workflow", "all-operations", "all-manage", "all-ads", "all-posts", "all-pages", "all-products", "champs-channels"]) {
    await page.goto(`${FILE}#${screen}`);
    await expect(page.locator("main h1").first(), screen).toBeVisible();
  }
  await page.goto(`${FILE}#champs-people`);
  await page.getByRole("button", { name: "Allow to approve" }).click();
  await page.reload();
  await expect(page.getByText("Yes, delegated")).toBeVisible();

  // Settings work here too, but the demo never takes a key.
  await page.getByRole("button", { name: /^Farah Idris/ }).click();
  await page.getByRole("button", { name: /^Daniel Wong/ }).click();
  await page.goto(`${FILE}#all-settings`);
  await page.getByRole("button", { name: "Choose a service" }).click();
  await page.getByLabel("Provider").selectOption("openai");
  await expect(page.locator("input[type=password]")).toHaveCount(0);
  await page.getByLabel("Innity accepts").check();
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("accepting that text is kept outside Malaysia")).toBeVisible();
  // One key is enough when its provider also makes pictures.
  await expect(page.getByText("Turned on by itself, because the AI service's key can make pictures too.")).toBeVisible();

  await page.getByRole("button", { name: /^Daniel Wong/ }).click();
  await page.getByRole("button", { name: /^Farah Idris/ }).click();
  // An accepted plan is written and gets its pictures without another click.
  await page.goto(`${FILE}#iroro-campaigns`);
  await page.getByRole("button", { name: "New campaign" }).click();
  await page.getByLabel("Name").fill("By itself");
  await page.getByLabel("Goal").fill("First purchase");
  await page.getByRole("button", { name: "Create" }).click();
  await page.getByRole("button", { name: "Add signals" }).first().click();
  await page.getByLabel("Or paste it here").fill("Ad group,Headline\nWeekend hikers,Fresh after the trail");
  await page.getByRole("button", { name: "Add these" }).click();
  await page.getByRole("button", { name: "See the signals" }).click();
  await page.getByRole("button", { name: "Build the plan" }).click();
  await page.getByRole("button", { name: "Accept and start" }).click();
  await expect(page.getByText("Everything in this plan has been made.")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: /outputs$/ }).first().click();
  await expect(page.locator(".photo").first()).toBeVisible({ timeout: 10_000 });

  await page.getByRole("button", { name: /^Farah Idris/ }).click();
  await page.getByRole("button", { name: /^Jason Lee/ }).click();
  await expect(page.getByText("You are now Jason Lee.")).toBeVisible();
  await page.goto(`${FILE}#champs-people`);
  await expect(page.getByRole("heading", { name: "That brand wasn't found" })).toBeVisible();

  await page.getByRole("button", { name: /^Jason Lee/ }).click();
  await page.getByRole("button", { name: "Start the sample again" }).click();
  await page.getByRole("button", { name: "Yes, undo all my changes" }).click();
  await expect(page.getByText("The sample is back to how it started.")).toBeVisible();
  expect(errors).toEqual([]);
});
