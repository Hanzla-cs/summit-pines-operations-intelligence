import {test,expect,type Page} from "@playwright/test";

const sample="Call_ID,Date,Hour,Abandoned,Wait_Time_Sec,Handle_Time_Sec,Call_Reason\na,2026-01-05,9,No,4,60,Order Status\nb,2026-01-05,10,Yes,90,0,Other";
async function select(page:Page,text=sample,name="SYNTHETIC-MVP-TEST.csv") {
  await page.getByLabel("Call center dataset file").setInputFiles({name,mimeType:"text/csv",buffer:Buffer.from(text)});
  await expect(page.getByRole("button",{name:"Validate & Run Analysis",exact:true})).toBeEnabled({timeout:60000});
}
async function navigate(page:Page,name:string) {
  if(await page.getByRole("button",{name:"Open navigation"}).isVisible()) await page.getByRole("button",{name:"Open navigation"}).click();
  await page.getByRole("navigation").getByRole("link",{name,exact:true}).click();
}
async function contained(page:Page) {
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
}

test("mapping action, centered modal, truthful completion hold and responsive layouts",async({page},testInfo)=>{
  test.setTimeout(90000);
  const timings:{width:number;elapsedMs:number}[]=[];
  await page.goto("/#overview");
  for(const width of [1536,1440,768,375]) {
    await page.setViewportSize({width,height:width<700?812:960});
    await page.reload();
    await expect(page.getByRole("heading",{name:"Import Your Call Center Data"})).toBeVisible();
    await expect(page.locator(".metric,.recharts-wrapper,.weekday-grid")).toHaveCount(0);
    await contained(page);
    await page.screenshot({path:testInfo.outputPath(`import-${width}.png`),fullPage:true});
    await select(page);
    const action=page.getByRole("button",{name:"Validate & Run Analysis",exact:true});
    await expect(action).toBeInViewport();
    const header=await page.locator(".mapping-header").boundingBox(),button=await action.boundingBox();
    expect(button!.x+button!.width).toBeLessThanOrEqual(header!.x+header!.width);
    if(width>=768) expect(button!.x).toBeGreaterThan(header!.x+header!.width/2);
    await contained(page);
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:testInfo.outputPath(`mapping-${width}.png`),fullPage:true});
    const started=Date.now();
    await action.click();
    const modal=page.getByRole("dialog");
    await expect(modal).toBeVisible();
    const box=await modal.boundingBox();
    expect(Math.abs(box!.x+box!.width/2-width/2)).toBeLessThan(3);
    await page.keyboard.press("Tab");
    expect(await modal.evaluate(element=>element.contains(document.activeElement))).toBe(true);
    await page.screenshot({path:testInfo.outputPath(`analysis-modal-${width}.png`),animations:"disabled"});
    await expect(page.locator(".approved-kpis")).toContainText("2",{timeout:15000});
    expect(Date.now()-started).toBeGreaterThanOrEqual(2200);
    timings.push({width,elapsedMs:Date.now()-started});
    await expect(modal).not.toBeVisible();
    await expect.poll(()=>page.evaluate(()=>scrollY)).toBe(0);
    await expect(page.locator(".approved-plan")).toHaveCount(0);
    await contained(page);
  }
  await testInfo.attach("modal-timings",{body:JSON.stringify(timings,null,2),contentType:"application/json"});
});

test("failed analysis supports correction and Escape cancels an atomic replacement",async({page})=>{
  await page.goto("/");
  await select(page);
  await page.getByRole("button",{name:"Validate & Run Analysis"}).click();
  await expect(page.locator(".approved-kpis")).toContainText("2",{timeout:15000});
  await page.getByRole("button",{name:"Change Dataset / Import New File"}).click();
  await select(page,"Call_ID,Date,CorrectDate,Hour,Abandoned\nc,bad-date,2026-02-03,8,No","CORRECTION-SYNTHETIC-TEST.csv");
  await page.getByRole("button",{name:"Validate & Run Analysis"}).click();
  await expect(page.getByRole("dialog")).toHaveAttribute("data-status","failed");
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Date does not match");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page.getByLabel("Map Date",{exact:true}).selectOption("CorrectDate");
  await page.getByRole("button",{name:"Validate & Run Analysis"}).click();
  await expect(page.getByRole("region",{name:"Active dataset"})).toContainText("CORRECTION-SYNTHETIC-TEST.csv",{timeout:15000});
  await page.getByRole("button",{name:"Change Dataset / Import New File"}).click();
  await select(page);
  await page.getByRole("button",{name:"Validate & Run Analysis"}).click();
  await expect(page.getByRole("dialog")).toHaveAttribute("data-status","complete",{timeout:10000});
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(page.getByRole("region",{name:"Active dataset"})).toContainText("CORRECTION-SYNTHETIC-TEST.csv");
});
