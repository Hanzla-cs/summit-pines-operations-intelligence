import test from "node:test";
import assert from "node:assert/strict";
import { emptyLog, judgeReport, mergeLog, validateLog } from "../src/lib/ai-log";
const legacy = {id:"actual-id",date:"2026-11-10",tool:"User-entered tool",purpose:"Actual task",generated:"Original output",disposition:"Original combined decision",humanVerification:"Original verification"};

test("legacy log migration preserves genuine fields and IDs without inventing work share",()=>{
  const migrated=validateLog([legacy]);
  assert.deepEqual(migrated.entries,[legacy]);
  assert.equal(migrated.workShare,undefined);
  assert.deepEqual(validateLog(emptyLog()).entries,[]);
});
test("log imports validate atomically and reject conflicts, duplicates and invalid declarations",()=>{
  const log=validateLog([legacy]);
  assert.equal(mergeLog(log,log).entries.length,1);
  assert.throws(()=>mergeLog(log,validateLog([{...legacy,purpose:"Conflict"}])));
  assert.throws(()=>validateLog([legacy,legacy]));
  assert.throws(()=>validateLog([{...legacy,tool:42}]));
  assert.throws(()=>validateLog({...log,workShare:{humanPercent:90,aiPercent:20}}));
  assert.throws(()=>validateLog({...log,workShare:{humanPercent:50,aiPercent:50,method:"",evidence:"",reviewer:"",date:""}}));
  assert.equal(log.entries[0].purpose,"Actual task");
});
test("judge HTML is readable, escapes injected markup and preserves full decisions",()=>{
  const log=validateLog([{...legacy,purpose:'<script>alert("x")</script>',kept:"Retained",changed:"Corrected",evidence:"Sheet!B10"}]);
  const html=judgeReport(log);
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("Original combined decision"));
  assert.ok(html.includes("Sheet!B10"));
  assert.ok(html.includes("Unrecorded. No percentage inferred."));
});
