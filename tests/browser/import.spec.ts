import { test, expect, type Page } from "@playwright/test";

const syntheticHeader = "Call_ID,Date,Hour,Abandoned,Wait_Time_Sec,Handle_Time_Sec,Call_Reason\n";

async function navigate(page: Page, name: string) {
  if (await page.getByRole("button", {name:"Open navigation"}).isVisible())
    await page.getByRole("button", {name:"Open navigation"}).click();
  await page.getByRole("navigation").getByRole("link", {name,exact:true}).click();
}
async function validate(page: Page) {
  const button = page.getByRole("button", {name:"Validate & Run Analysis",exact:true});
  await expect(button).toBeEnabled({timeout:60000});
  await button.click();
  const modal = page.locator("dialog.analysis-modal");
  await expect(modal).toBeVisible();
  await expect(modal).not.toHaveAttribute("data-status", "processing", {timeout:90000});
  if (await modal.getAttribute("data-status") === "failed")
    await modal.getByRole("button", {name:"Close and review mapping"}).click();
  else await expect(modal).not.toBeVisible({timeout:90000});
}
async function uploadText(page: Page, name: string, text: string) {
  await page.getByLabel("Call center dataset file").setInputFiles({name,mimeType:"text/csv",buffer:Buffer.from(text)});
}
async function responsive(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}
test("validation failures, manual mapping, atomic replacement, drag/drop and session lifecycle", async ({page},testInfo)=>{
  test.setTimeout(90000);
  await page.setViewportSize({width:1440,height:1000});
  await page.goto("/");
  await uploadText(page,"unsupported.txt","not data");
  await expect(page.locator(".error-banner[role=alert]")).toContainText("Supported formats");
  await uploadText(page,"missing.csv","Call_ID,Hour\na,9");
  await validate(page);
  await expect(page.getByRole("heading",{name:"Dataset validation failed"})).toBeVisible();
  await expect(page.getByRole("table",{name:"Import validation errors"})).toContainText("Map required fields");
  await uploadText(page,"duplicate.csv",syntheticHeader+"\na,2026-01-01,9,No,4,50,Order Status\n\na,2026-01-01,10,No,6,70,Order Status");
  await validate(page);
  await expect(page.getByRole("table",{name:"Import validation errors"})).toContainText("Duplicate call identifier");
  await expect(page.locator(".validation-counts")).toContainText("Accepted records0");
  await expect(page.locator(".validation-counts")).toContainText("Blank rows skipped2");
  await page.setViewportSize({width:390,height:844});
  await responsive(page);
  await page.screenshot({path:testInfo.outputPath("import-error-mobile.png"),fullPage:true});
  // Exercise real DataTransfer drag/drop and custom column mapping.
  const dropped=await page.evaluateHandle(text=>{
    const transfer=new DataTransfer();transfer.items.add(new File([text],"custom-SYNTHETIC-TEST.csv",{type:"text/csv"}));return transfer;
  },"Ticket,When,Clock,Result,QueueSeconds,TalkSeconds,Topic\na,2026-01-01,9,Answered,4,50,Order Status\nb,2026-01-01,10,Abandoned,60,0,<img src=x onerror=alert(1)>");
  await page.locator(".import-dropzone").dispatchEvent("drop",{dataTransfer:dropped});
  await expect(page.getByRole("table",{name:"Imported file preview"})).toBeVisible();
  for(const [field,column] of [["Call identifier","Ticket"],["Date","When"],["Clock hour","Clock"],["Answered / abandoned status","Result"],["Wait duration","QueueSeconds"],["Handle duration","TalkSeconds"],["Call reason","Topic"]])
    await page.getByLabel(`Map ${field}`,{exact:true}).selectOption(column);
  await validate(page);
  await expect(page.locator(".approved-kpis")).toContainText("2");
  await responsive(page);
  await expect(page.locator(".approved-cost")).toHaveCount(0);
  await navigate(page,"Demand Analysis");
  await expect(page.locator(".metric").first().locator("strong")).toHaveText("2");
  await expect(page.getByText("<img src=x onerror=alert(1)>",{exact:true}).first()).toBeVisible();
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
  await page.getByRole("combobox",{name:"Shift",exact:true}).selectOption("Day");
  await page.getByRole("button",{name:"Change Dataset / Import New File"}).click();
  await uploadText(page,"incomplete.csv",syntheticHeader+"c,,5,No,1,20,Order Status");
  await validate(page);
  await expect(page.getByRole("heading",{name:"Dataset validation failed"})).toBeVisible();
  await page.getByRole("button",{name:"Return to current analysis"}).click();
  await expect(page.locator(".metric").first().locator("strong")).toHaveText("2");
  await page.getByRole("button",{name:"Change Dataset / Import New File"}).click();
  await uploadText(page,"replacement-SYNTHETIC-TEST.csv",syntheticHeader+"c,2026-02-03,1,No,10,40,Product Question");
  await validate(page);
  await expect(page.getByRole("region",{name:"Active dataset"})).toContainText("replacement-SYNTHETIC-TEST.csv");
  await navigate(page,"Demand Analysis");
  await expect(page.locator(".metric").first().locator("strong")).toHaveText("1");
  await expect(page.getByRole("combobox",{name:"Shift",exact:true})).toHaveValue("");
  await expect(page.getByRole("combobox",{name:"Month",exact:true}).locator("option")).toHaveCount(2);
  await expect(page.getByRole("combobox",{name:"Month",exact:true})).toContainText("2026-02");
  await expect(page.locator(".weekday-grid button.no-observation")).toHaveCount(167);
  await page.getByRole("button",{name:"Clear dataset",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Import Your Call Center Data"})).toBeVisible();
  await expect(page.locator(".metric,.recharts-wrapper,.weekday-grid")).toHaveCount(0);
  await responsive(page);
});
