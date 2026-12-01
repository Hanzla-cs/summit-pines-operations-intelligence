import test from "node:test";
import assert from "node:assert/strict";
import { syntheticDemoFile, loadSyntheticDemo } from "../src/lib/synthetic-demo";
import { analyze } from "../src/lib/analytics";

test("synthetic demo is deterministic, fully validated and labeled fictional", async () => {
  const csv = await syntheticDemoFile().text();
  assert.equal(csv, await syntheticDemoFile().text());
  const rows = csv.trimEnd().split("\n").slice(1).map(line => line.split(","));
  const dates = rows.map(row => row[1]).sort();
  const abandoned = rows.filter(row => row[3] === "Yes").length;
  assert.equal(rows.length, 36540);
  assert.equal(abandoned, 4415);
  assert.equal((100 * abandoned / rows.length).toFixed(2), "12.08");
  assert.deepEqual(["2024-10", "2024-11", "2024-12"].map(month =>
    rows.filter(row => row[1].startsWith(month)).length), [9039, 11958, 15543]);
  assert.equal(new Set(rows.map(row => `${row[1]} ${row[2]}`)).size, 2208);
  assert.deepEqual([dates[0], dates.at(-1)], ["2024-10-01", "2024-12-31"]);
  const stages: string[] = [];
  const { dataset, report, analytics } = await loadSyntheticDemo(stage => stages.push(stage));
  assert.ok(stages.includes("Checking fictional dataset coverage"));
  assert.equal(report.passed, true);
  assert.equal(report.rejectedRecords, 0);
  assert.equal(report.duplicates, 0);
  assert.equal(report.acceptedRecords, 36540);
  assert.equal(dataset.cells.length, 2208);
  assert.equal(analytics.total.calls, 36540);
  assert.equal(analytics.total.abandoned, 4415);
  assert.equal(analytics.audit?.datasetInfo?.origin, "synthetic");
  assert.deepEqual(analytics.monthly.map(group => group.calls), [9039, 11958, 15543]);
  assert.equal(analyze(dataset, { month: "2024-12" }).total.calls, 15543);
  assert.equal(analytics.callReasons?.measuredCalls, 36540);
});
