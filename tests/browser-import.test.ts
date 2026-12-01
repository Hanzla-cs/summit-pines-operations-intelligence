import test from "node:test";
import assert from "node:assert/strict";
import {prepareImport,validateImport,MAX_FILE_BYTES,MAX_EXPANDED_BYTES} from "../src/lib/browser-import";

const header="Call_ID,Date,Hour,Abandoned,Wait_Time_Sec,Handle_Time_Sec,Call_Reason";
async function imported(text:string) {
  const prepared=await prepareImport(new File([text],"SYNTHETIC-TEST.csv"));
  return validateImport(prepared,prepared.inspection.mapping);
}
test("browser import computes dates and volumes from the source data",async()=>{
  const result=await imported(`${header}\na,2026-01-05,0,No,0,60,Order Status\nb,2026-02-03,15,Yes,90,0,Other`);
  assert.equal(result.report.passed,true);
  assert.equal(result.analytics!.total.calls,2);
  assert.equal(result.analytics!.total.abandoned,1);
  assert.deepEqual(result.analytics!.options.months,["2026-01","2026-02"]);
  assert.equal(result.analytics!.weekdayHeatmap![0].observations,1);
});
test("duplicate identifiers reject the whole candidate",async()=>{
  const result=await imported(`${header}\na,2026-01-05,0,No,0,60,Other\na,2026-01-06,1,No,5,90,Other`);
  assert.equal(result.report.duplicates,1);
  assert.equal(result.report.acceptedRecords,0);
  assert.equal(result.report.validRecords,1);
  assert.equal(result.report.rejectedRecords,1);
  assert.equal(result.dataset,undefined);
});

test("blank CSV rows are counted and retain the source record positions",async()=>{
  const result=await imported(`${header}\n\na,2026-01-05,0,No,0,60,Other\n\na,2026-01-06,1,No,5,90,Other`);
  assert.equal(result.report.totalRecords,2);
  assert.equal(result.report.blankRows,2);
  assert.equal(result.report.duplicates,1);
  assert.equal(result.report.errors[0].row,5);
});

test("analysis progress reports checked-row percentages and completed results",async()=>{
  const rows=Array.from({length:5001},(_,index)=>`call-${index},2026-01-05,8,No,4,60,Other`);
  const prepared=await prepareImport(new File([`${header}\n${rows.join("\n")}`],"SYNTHETIC-PROGRESS-TEST.csv"));
  const stages:{stage:string;percent:number|null}[]=[];
  const result=await validateImport(prepared,prepared.inspection.mapping,(stage,percent)=>stages.push({stage,percent}));
  assert.equal(result.report.acceptedRecords,5001);
  const checked=stages.filter(item=>item.stage.startsWith("Validating records"));
  assert.deepEqual(checked.map(item=>item.percent),[1,2001,4001].map(count=>100*count/5001));
  assert.ok(stages.some(item=>item.percent===null&&item.stage.includes("Calculating operational statistics")));
  assert.deepEqual(stages.at(-1),{stage:"Visualization results prepared",percent:100});
  assert.equal(result.analytics!.total.calls,5001);
});
test("missing critical date blocks activation",async()=>{
  const result=await imported(`${header}\na,,0,No,0,60,Other`);
  assert.equal(result.report.passed,false);
  assert.equal(result.report.missingFields.date,1);
  assert.equal(result.report.acceptedRecords,0);
});
test("negative durations and contradictory abandoned handles are rejected",async()=>{
  for(const [wait,handle] of [[-1,60],[30,-10],[30,20]]) {
    const status=handle===20?"Yes":"No";
    const result=await imported(`${header}\na,2026-01-05,0,${status},${wait},${handle},Other`);
    assert.equal(result.report.passed,false);
  }
});
test("unmapped or missing optional measurements remain unavailable",async()=>{
  const result=await imported("Call_ID,Date,Hour,Abandoned\na,2026-01-05,8,No");
  assert.equal(result.report.passed,true);
  assert.equal(result.analytics!.total.answeredWait.mean,null);
  assert.equal(result.analytics!.total.handle.mean,null);
  assert.equal(result.analytics!.callReasons!.measuredCalls,0);
  assert.equal(result.analytics!.audit!.datasetInfo!.capabilities.reasons,false);
});
test("timestamp date/hour remain on the written civil clock",async()=>{
  const result=await imported("Call_ID,Call_Start,Abandoned,Handle_Time_Sec\na,2026-01-05T23:15:00-07:00,No,60");
  assert.equal(result.report.passed,true);
  assert.equal(result.dataset!.cells[0].date,"2026-01-05");
  assert.equal(result.dataset!.cells[0].hour,23);
  const invalid=await imported("Call_ID,Call_Start,Abandoned\na,2026-01-05T25:15:00,No");
  assert.equal(invalid.report.passed,false);
});
test("calendar and clock-shift mismatches fail validation",async()=>{
  for(const row of ["a,2031-11-29,12,No,Weekday,Day","b,2031-10-01,23,No,Weekday,Midnight"]) {
    const result=await imported(`Call_ID,Date,Hour,Abandoned,Day_Type,Shift\n${row}`);
    assert.equal(result.report.passed,false);
  }
});
test("hourly summaries keep observed zeros and avoid invented call-level distributions",async()=>{
  const result=await imported("Date,Hour,Calls_Received,Calls_Abandoned,Avg_Wait_Sec,Avg_Handle_Sec\n2026-01-05,0,0,0,0,0\n2026-01-12,0,10,2,20,120");
  assert.equal(result.report.passed,true);
  assert.equal(result.analytics!.total.calls,10);
  assert.equal(result.analytics!.total.abandoned,2);
  assert.equal(result.analytics!.total.answeredWait.mean,null);
  assert.equal(result.analytics!.total.abandonedWait.mean,null);
  assert.equal(result.analytics!.total.handle.mean,120);
  assert.equal(result.dataset!.cells[1].handleCount,8);
  assert.deepEqual(result.analytics!.weekdayHeatmap![0],{weekday:0,hour:0,calls:10,observations:2,mean:5,firstDate:"2026-01-05",lastDate:"2026-01-12"});
  assert.equal(result.analytics!.total.allCallWaitMean,20);
});
test("summary without abandoned counts masks unsupported answered and abandoned metrics",async()=>{
  const result=await imported("Date,Hour,Calls_Received,Avg_Handle_Sec\n2026-01-05,8,5,120");
  assert.equal(result.report.passed,true);
  assert.equal(result.analytics!.total.answered,null);
  assert.equal(result.analytics!.total.abandoned,null);
  assert.equal(result.analytics!.total.abandonmentPct,null);
  assert.equal(result.analytics!.total.handle.mean,null);
});
test("duplicate summary hours and impossible counts are rejected",async()=>{
  for(const rows of ["2026-01-05,0,10,11","2026-01-05,0,2.5,0","2026-01-05,0,10,0\n2026-01-05,0,10,0"]) {
    const result=await imported(`Date,Hour,Calls_Received,Calls_Abandoned\n${rows}`);
    assert.equal(result.report.passed,false);
  }
});
test("missing mapping provides field-specific guidance",async()=>{
  const result=await imported("Item,Value\nUnknown,4");
  assert.equal(result.report.passed,false);
  assert.match(result.report.errors[0].message,/status/);
  assert.match(result.report.errors[0].message,/date/);
});

test("blank mapped classifications are disclosed while calendar rules derive their values",async()=>{
  const result=await imported("Call_ID,Date,Hour,Abandoned,Day_Type,Shift,Month,Day_of_Week\na,2026-01-05,8,No,,,,");
  assert.equal(result.report.passed,true);
  assert.deepEqual(result.report.missingFields,{dayType:1,shift:1,weekday:1,month:1});
  assert.equal(result.dataset!.cells[0].dayType,"Weekday");
  assert.equal(result.dataset!.cells[0].shift,"Day");
  assert.ok(result.report.warnings.some(warning=>warning.includes("Calendar and clock-hour rules")));
});
test("unsupported, binary, malformed and oversized files fail safely",async()=>{
  await assert.rejects(prepareImport(new File(["data"],"file.pdf")),/Supported formats/);
  await assert.rejects(prepareImport(new File(["\0data"],"file.csv")),/UTF-8 CSV/);
  await assert.rejects(prepareImport(new File(['ID,Date\na,"unterminated'],"file.csv")));
  const fake={name:"huge.csv",size:MAX_FILE_BYTES+1} as File;
  await assert.rejects(prepareImport(fake),/80 MiB/);
});
test("worksheet selection and mapped formula rejection work without formula evaluation",async()=>{
  const XLSX=await import("xlsx");
  const book=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([["Notes"],["Synthetic test only"]]),"About");
  const sheet=XLSX.utils.aoa_to_sheet([["Call_ID","Date","Hour","Abandoned","Wait_Time_Sec"],["a","2026-01-05",8,"No",5]]);
  sheet.E2={t:"n",v:5,f:"1+4"};
  XLSX.utils.book_append_sheet(book,sheet,"Call_Data");
  const prepared=await prepareImport(new File([XLSX.write(book,{type:"array",bookType:"xlsx"})],"SYNTHETIC.xlsx"));
  assert.deepEqual(prepared.inspection.sheets,["About","Call_Data"]);
  assert.equal(prepared.inspection.sheet,"Call_Data");
  const result=await validateImport(prepared,prepared.inspection.mapping);
  assert.equal(result.report.passed,false);
  assert.match(result.report.errors[0].message,/Formula cells/);
});
test("declared oversized ZIP expansion is rejected before workbook parsing",async()=>{
  const bytes=new ArrayBuffer(68), view=new DataView(bytes);
  view.setUint32(0,0x02014b50,true);
  view.setUint32(24,MAX_EXPANDED_BYTES+1,true);
  view.setUint32(46,0x06054b50,true);
  view.setUint16(56,1,true);
  view.setUint32(62,0,true);
  await assert.rejects(prepareImport(new File([bytes],"bomb.xlsx")),/expanded-data/);
});
