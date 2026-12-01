import { test, expect } from "@playwright/test";

test("desktop: missing-source states, all navigation, offline requests and no runtime errors", async ({
  page,
}, testInfo) => {
  const errors: string[] = [],
    external: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (route) => {
    if (!route.request().url().startsWith(new URL(process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3000").origin)) {
      external.push(route.request().url());
      return route.abort();
    }
    return route.continue();
  });
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Import Your Call Center Data", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".metric, .recharts-wrapper, .weekday-grid")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Choose CSV or Excel" }),
  ).toBeEnabled();
  await page.screenshot({
    path: testInfo.outputPath("overview-desktop.png"),
    fullPage: true,
  });
  for (const name of [
    "Demand Analysis",
    "Service Performance",
    "Staffing Optimization",
    "Scenarios & Costs",
    "Recommendations",
    "AI Use Log",
  ]) {
    await page
      .getByRole("navigation")
      .getByRole("link", { name, exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: ["Demand Analysis", "Service Performance"].includes(name) ? "Import Your Call Center Data" : name, exact: true }),
    ).toBeVisible();
    if (name === "Demand Analysis")
      await expect(
        page.getByRole("button", { name: "Choose CSV or Excel", exact: true }),
      ).toBeEnabled();
  }
  await expect(page.getByText("No interactions recorded.", { exact: false })).toBeVisible();
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});
test("mobile: sidebar, responsive layout, deep link and persistent AI log", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Choose CSV or Excel" }),
  ).toBeEnabled();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("overview-mobile.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "AI Use Log" })
    .click();
  await page.getByRole("button", { name: "Add interaction", exact: true }).click();
  await page.getByLabel("Date", { exact: true }).fill("2026-11-10");
  await page.getByLabel("AI tool", { exact: true }).fill("Synthetic test tool");
  await page.getByLabel("What we asked", { exact: true }).fill("TEST ONLY");
  await page
    .getByLabel("What AI produced", { exact: true })
    .fill("Test entry");
  await page
    .getByLabel("What the team kept", { exact: true })
    .fill("Test decision");
  await page
    .getByLabel("Human verification", { exact: true })
    .fill("Automated browser test only");
  await page.getByLabel("What the team changed or rejected", { exact:true }).fill("Test correction");
  await page.getByLabel("Relevant evidence reference", { exact:true }).fill("Automated test only");
  await page.getByRole("button", { name: "Save log entry" }).click();
  await expect(page.getByRole("table", { name: "AI interaction summary" }).getByText("TEST ONLY", { exact:true })).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "AI Use Log", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("table", { name: "AI interaction summary" }).getByText("TEST ONLY", { exact:true })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  expect((await download).suggestedFilename()).toBe(
    "summit-pines-ai-use-log.json",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
test("synthetic fixture: charts, three filter dimensions, no-results state and service separation", async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto("/#demand");
  await page.getByLabel("Call center dataset file").setInputFiles({name:"SYNTHETIC-BROWSER-TEST.csv",mimeType:"text/csv",buffer:Buffer.from("Call_ID,Date,Hour,Abandoned,Wait_Time_Sec,Handle_Time_Sec\na,2025-10-01,9,No,30,120\nb,2025-10-01,9,No,60,120\nc,2025-11-01,17,No,30,120\nd,2025-11-01,17,Yes,300,0\ne,2025-12-01,1,No,30,120")});
  await expect(page.getByRole("button",{name:"Validate & Run Analysis"})).toBeEnabled();
  await page.getByRole("button",{name:"Validate & Run Analysis"}).click();
  await expect(page.locator(".approved-kpis")).toContainText("5");
  await page.getByRole("navigation").getByRole("link",{name:"Demand Analysis",exact:true}).click();
  await expect(
    page.getByRole("combobox", { name: "Month", exact: true }),
  ).toBeEnabled();
  await expect(page.locator(".metric").first().locator("strong")).toHaveText(
    "5",
  );
  await expect(page.locator(".recharts-wrapper")).toHaveCount(6);
  await page
    .getByRole("combobox", { name: "Month", exact: true })
    .selectOption("2025-11");
  await page
    .getByRole("combobox", { name: "Day type", exact: true })
    .selectOption("Weekend");
  await page
    .getByRole("combobox", { name: "Shift", exact: true })
    .selectOption("Evening");
  await expect(page.locator(".metric").first().locator("strong")).toHaveText(
    "2",
  );
  await expect(page.getByRole("table", { name: "Month, day type and shift summary" }).locator("tbody tr")).toHaveCount(1);
  await expect(page.getByRole("table", { name: "Month, day type and shift summary" })).toContainText("50.00%");
  await page.screenshot({
    path: testInfo.outputPath("demand-SYNTHETIC-TEST.png"),
    fullPage: true,
  });
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Service Performance", exact: true })
    .click();
  await expect(page.locator(".metric").nth(2).locator("strong")).toHaveText(
    "30.0 s",
  );
  await expect(page.locator(".metric").nth(3).locator("strong")).toHaveText(
    "300.0 s",
  );
  await page
    .getByRole("combobox", { name: "Shift", exact: true })
    .selectOption("Midnight");
  await expect(page.getByText("No matching calls").first()).toBeVisible();
  await expect(page.locator(".metric").first().locator("strong")).toHaveText(
    "0",
  );
  await page.getByRole("button", { name: "Reset filters" }).click();
  await expect(page.locator(".metric").first().locator("strong")).toHaveText(
    "1",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
test("the public build serves original branding and excludes legacy case routes and assets", async ({ request }) => {
  const mark = await request.get("/summit-pines-mark.svg");
  expect(mark.status()).toBe(200);
  expect(mark.headers()["content-type"]).toContain("image/svg+xml");
  for (const path of ["/api/analytics", "/api/competition-data", "/approved/brand.jpg", "/approved/mountains.jpg", "/approved/university.jpg", "/approved/cabin.jpg"]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
});
