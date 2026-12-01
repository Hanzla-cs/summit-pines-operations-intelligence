import { expect, test, type Page } from "@playwright/test";
import { syntheticDemoFile } from "../../src/lib/synthetic-demo";

const count = (value: number, digits = 0) => value.toLocaleString("en-US", {
  minimumFractionDigits: digits, maximumFractionDigits: digits,
});
const demoButton = (page: Page) => page.getByRole("button", { name: "Load Synthetic Demo", exact: true });
const total = (page: Page) => page.locator(".metric").first().locator("strong");
const clear = (page: Page) => page.getByRole("button", { name: "Clear dataset", exact: true });

async function loadDemo(page: Page) {
  await demoButton(page).click();
  await expect(page.getByText("Synthetic demo loaded — fictional data", { exact: true })).toBeVisible();
  await expect(total(page)).toHaveText("36,540");
}

async function navigate(page: Page, name: string) {
  const menu = page.getByRole("button", { name: "Open navigation" });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("navigation").getByRole("link", { name, exact: true }).click();
}

async function rawRows() {
  return (await syntheticDemoFile().text()).trimEnd().split("\n").slice(1).map(line => {
    const [, date, rawHour, outcome, wait, , , dayType] = line.split(",");
    const hour = Number(rawHour);
    const shift = hour >= 8 && hour < 16 ? "Day" : hour >= 16 ? "Evening" : "Midnight";
    const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
    return { date, hour, abandoned: outcome === "Yes", wait: Number(wait), dayType, shift, weekday };
  });
}

test("desktop demo reconciles all 80 filter combinations and 13,440 heatmap cells", async ({ page }, testInfo) => {
  test.setTimeout(180000);
  const rows = await rawRows();
  const errors: string[] = [], unexpectedRequests: string[] = [];
  const base = new URL(testInfo.project.use.baseURL!).origin;
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.origin !== base || url.pathname.startsWith("/api/") || request.method() !== "GET") {
      unexpectedRequests.push(`${request.method()} ${url.origin}${url.pathname}`);
    }
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await loadDemo(page);
  await expect(page.locator(".approved-kpis")).toContainText("4,415");
  await expect(page.locator(".approved-kpis")).toContainText("12.08%");
  await expect(page.locator(".approved-charts .recharts-surface")).toHaveCount(3);
  await expect(page.locator(".period-caption").first()).toContainText("2024-10-01 – 2024-12-31");
  await page.screenshot({
    path: testInfo.outputPath("synthetic-overview-desktop.png"), animations: "disabled", fullPage: true,
  });
  await navigate(page, "Demand Analysis");
  await expect(page.getByRole("heading", { name: "Historical call reasons", exact: true })).toBeVisible();
  await expect(page.getByRole("table", { name: "Historical call reason counts" })).toContainText("Order Status");

  const monthSelect = page.getByRole("combobox", { name: "Month", exact: true });
  const daySelect = page.getByRole("combobox", { name: "Day type", exact: true });
  const shiftSelect = page.getByRole("combobox", { name: "Shift", exact: true });
  const heatmap = page.locator(".weekday-grid button");
  for (const month of ["", "2024-10", "2024-11", "2024-12"]) {
    await monthSelect.selectOption(month);
    for (const dayType of ["", "Weekday", "Weekend", "Peak", "Holiday"]) {
      await daySelect.selectOption(dayType);
      for (const shift of ["", "Day", "Evening", "Midnight"]) {
        await shiftSelect.selectOption(shift);
        const selected = rows.filter(row =>
          (!month || row.date.startsWith(month)) && (!dayType || row.dayType === dayType) && (!shift || row.shift === shift));
        const abandoned = selected.filter(row => row.abandoned).length;
        const scope = [month, dayType, shift].filter(Boolean).join(" · ") || "All months · all day types · all shifts";
        const summary = `${scope}: ${count(selected.length)} calls received and ${count(abandoned)} abandoned`;
        await page.waitForFunction(text =>
          document.querySelector('[data-testid="demand-insight"]')?.textContent?.includes(text), summary);
        await expect(page.locator(".demand-insight-rate strong"))
          .toHaveText(selected.length ? `${count(100 * abandoned / selected.length, 2)}%` : "—");
        const expected = Array.from({ length: 168 }, () => ({ calls: 0, dates: new Set<string>() }));
        for (const row of selected) {
          const cell = expected[row.weekday * 24 + row.hour];
          cell.calls++;
          cell.dates.add(row.date);
        }
        const actual = await heatmap.evaluateAll(buttons => buttons.map(button => {
          const { calls, observations, mean, state, firstDate, lastDate } = (button as HTMLElement).dataset;
          return [Number(calls), Number(observations), mean === "" ? null : Number(mean), state, firstDate, lastDate];
        }));
        expect(actual, scope).toEqual(expected.map(({ calls, dates }, index) => {
          const hour = index % 24;
          const validHour = !shift || (shift === "Day" ? hour >= 8 && hour < 16 : shift === "Evening" ? hour >= 16 : hour < 8);
          const ordered = [...dates].sort();
          const state = dates.size ? "observed" : validHour ? "no-observations" : "outside-selected-shift";
          return [calls, dates.size, dates.size ? calls / dates.size : null, state, ordered[0] ?? "", ordered.at(-1) ?? ""];
        }));
      }
    }
  }
  await page.getByRole("button", { name: "Reset filters" }).click();
  await navigate(page, "Service Performance");
  const answeredRows = rows.filter(row => !row.abandoned);
  const abandonedRows = rows.filter(row => row.abandoned);
  for (const [index, group] of [[2, answeredRows], [3, abandonedRows]] as const) {
    const mean = group.reduce((sum, row) => sum + row.wait, 0) / group.length;
    const metric = page.locator(".metric").nth(index);
    await expect(metric.locator("strong")).toHaveText(`${count(mean, 1)} s`);
    await expect(metric).toContainText(`n = ${count(group.length)} measured calls`);
  }
  await clear(page).click();
  await expect(demoButton(page)).toBeVisible();
  await expect(page.locator(".metric")).toHaveCount(0);
  expect(errors).toEqual([]);
  expect(unexpectedRequests).toEqual([]);
});

test("mobile demo can be replaced by a local XLSX file and reloaded", async ({ page }, testInfo) => {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ["Call_ID", "Date", "Hour", "Abandoned", "Wait_Time_Sec"],
    ["x", "2024-10-01", 8, "No", 5],
    ["y", "2024-10-01", 8, "Yes", 40],
  ]), "Calls");
  await page.setViewportSize({ width: 390, height: 844 });
  const errors: string[] = [], dataRequests: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/")) dataRequests.push(request.url());
  });
  await page.goto("/");
  await loadDemo(page);
  await page.screenshot({
    path: testInfo.outputPath("synthetic-overview-mobile.png"), animations: "disabled", fullPage: true,
  });
  await navigate(page, "Demand Analysis");
  await page.getByRole("combobox", { name: "Month", exact: true }).selectOption("2024-11");
  await expect(total(page)).toHaveText("11,958");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Change Dataset / Import New File" }).click();
  await page.getByLabel("Call center dataset file").setInputFiles({
    name: "FICTIONAL-REPLACEMENT.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from(XLSX.write(book, { type: "buffer", bookType: "xlsx" })),
  });
  await page.getByRole("button", { name: "Validate & Run Analysis" }).click();
  await expect(total(page)).toHaveText("2");
  await expect(page.locator(".approved-kpis")).toContainText("50.00%");
  await expect(page.getByText("Synthetic demo loaded — fictional data")).toHaveCount(0);
  await page.getByRole("button", { name: "Change Dataset / Import New File" }).click();
  await loadDemo(page);
  await navigate(page, "Demand Analysis");
  await expect(page.getByRole("combobox", { name: "Month", exact: true })).toHaveValue("");
  await expect(total(page)).toHaveText("36,540");
  await clear(page).click();
  await expect(demoButton(page)).toBeVisible();
  await loadDemo(page);
  await page.reload();
  await expect(demoButton(page)).toBeVisible();
  expect(errors).toEqual([]);
  expect(dataRequests).toEqual([]);
});

test("synthetic cancellation and worker failure preserve the active dataset and permit retry", async ({ page }) => {
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    let syntheticAttempts = 0;
    Worker.prototype.postMessage = function (command, ...rest: [options?: Transferable[] | StructuredSerializeOptions]) {
      if (command.type === "synthetic") {
        syntheticAttempts++;
        if (syntheticAttempts === 2) return;
        if (syntheticAttempts === 3) {
          queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", {
            data: { id: command.id, type: "error", message: "Simulated demo worker failure." },
          })));
          return;
        }
      }
      Reflect.apply(post, this, [command, ...rest]);
    };
  });
  await page.goto("/");
  await loadDemo(page);
  const replace = page.getByRole("button", { name: "Change Dataset / Import New File" });
  const dialog = page.getByRole("dialog");
  const importAlert = page.locator(".import-workspace").getByRole("alert");
  await replace.click();
  await demoButton(page).click();
  await expect(dialog).toHaveAttribute("aria-busy", "true");
  await expect(dialog.getByRole("progressbar")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel import" }).click();
  await expect(dialog).toBeHidden();
  await expect(total(page)).toHaveText("36,540");
  await page.getByText("Dataset validation and analytical coverage", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "Dataset validation passed" })).toBeVisible();
  await replace.click();
  await demoButton(page).click();
  await expect(dialog.getByRole("alert")).toHaveText("Simulated demo worker failure.");
  await dialog.getByRole("button", { name: "Close and review mapping" }).click();
  await expect(importAlert).toHaveText("Simulated demo worker failure.");
  await loadDemo(page);
  await expect(importAlert).toHaveCount(0);
});
