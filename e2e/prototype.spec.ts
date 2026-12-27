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
