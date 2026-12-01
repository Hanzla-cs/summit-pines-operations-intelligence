import { expect, test } from "@playwright/test";

test("illustrative staffing and costs are labeled and independent of the active dataset", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/#staffing");
  await expect(page.getByRole("note").filter({ hasText: "Illustrative planning example" })).toContainText("fictional inputs");
  const coverage = page.getByRole("table", { name: "Illustrative staffing coverage" });
  await expect(coverage.getByRole("row", { name: "Standard coverage 30 0 30" })).toBeVisible();
  await expect(coverage.getByRole("row", { name: "Coverage with flex 30 6 36" })).toBeVisible();
  await page.getByRole("navigation").getByRole("link", { name: "Scenarios & Costs" }).click();
  const costs = page.getByRole("table", { name: "Illustrative labor costs" });
  await expect(costs).toContainText("$810");
  await expect(costs).toContainText("$1,014");

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("navigation").getByRole("link", { name: "Options & Impact" }).click();
  await expect(page.getByRole("heading", { name: "Impact of flex coverage" })).toBeVisible();
});
