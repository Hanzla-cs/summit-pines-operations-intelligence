import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { syntheticDemoFile, SYNTHETIC_DEMO_NAME } from "../../src/lib/synthetic-demo";

for (const device of ["desktop", "mobile"] as const) {
  const mobile = device === "mobile";
  test.describe(device, () => {
    test.use({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
      isMobile: mobile,
      hasTouch: mobile,
    });

    test("downloads the fictional CSV before and after loading data and reimports the downloaded file", async ({ page }, testInfo) => {
      test.setTimeout(60000);
      expect((await page.goto("/"))?.status()).toBe(200);
      const link = page.getByRole("link", { name: "Download Sample Dataset", exact: true });
      await expect(link).toBeVisible();
      await expect(page.getByText("Don't have a dataset? Load the interactive demo or download our free synthetic dataset to test the CSV import functionality.", { exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath("sample-download.png"), fullPage: true, animations: "disabled" });

      const firstDownload = page.waitForEvent("download");
      await link.click();
      const sample = await firstDownload;
      expect(sample.suggestedFilename()).toBe(SYNTHETIC_DEMO_NAME);
      const downloadedPath = testInfo.outputPath(SYNTHETIC_DEMO_NAME);
      await sample.saveAs(downloadedPath);
      const bytes = await readFile(downloadedPath);
      expect(bytes.equals(Buffer.from(await syntheticDemoFile().arrayBuffer()))).toBe(true);

      await page.getByRole("button", { name: "Load Synthetic Demo", exact: true }).click();
      await expect(page.getByText("Synthetic demo loaded — fictional data", { exact: true })).toBeVisible();
      await expect(link).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath("sample-loaded.png"), animations: "disabled" });
      const activeDownload = page.waitForEvent("download");
      await link.click();
      const activeSample = await activeDownload;
      expect(activeSample.suggestedFilename()).toBe(SYNTHETIC_DEMO_NAME);
      expect((await readFile(await activeSample.path())).equals(bytes)).toBe(true);

      await page.getByRole("button", { name: "Change Dataset / Import New File" }).click();
      await expect(link).toBeVisible();
      await page.getByLabel("Call center dataset file").setInputFiles(downloadedPath);
      await page.getByRole("button", { name: "Validate & Run Analysis" }).click();
      await expect(page.getByText("Imported dataset validated", { exact: true })).toBeVisible();
      const metrics = page.locator(".approved-kpis");
      for (const value of ["36,540", "4,415", "12.08%"]) await expect(metrics).toContainText(value);
      await page.getByText("Dataset validation and analytical coverage", { exact: true }).click();
      await expect(page.getByText(/36,540 accepted source records · 2,208 observed date-hours/)).toBeVisible();
      const report = page.getByRole("region", { name: "Import validation summary" });
      await expect(report.getByText("Duplicates detected", { exact: true }).locator("..").locator("dd")).toHaveText("0");
      await expect(report.getByText("Rejected records", { exact: true }).locator("..").locator("dd")).toHaveText("0");

      const menu = page.getByRole("button", { name: "Open navigation" });
      if (await menu.isVisible()) await menu.click();
      await page.getByRole("navigation").getByRole("link", { name: "Demand Analysis", exact: true }).click();
      for (const [month, calls] of [["2024-10", "9,039"], ["2024-11", "11,958"], ["2024-12", "15,543"]]) {
        await page.getByRole("combobox", { name: "Month", exact: true }).selectOption(month);
        await expect(page.locator(".metric").first().locator("strong")).toHaveText(calls);
      }
    });
  });
}
