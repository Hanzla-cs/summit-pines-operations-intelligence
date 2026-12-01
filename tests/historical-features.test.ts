import test from "node:test";
import assert from "node:assert/strict";
import { addCall, analyze, meanClockHours, weekdayHeatmap } from "../src/lib/analytics";
import { dashboardData } from "../src/lib/dashboard-data";
import type { Call, Cell, Dataset } from "../src/lib/types";

const base: Call = { date: "2025-10-06", month: "October", hour: 0, dayType: "Weekday",
  shift: "Midnight", abandoned: false, waitSeconds: 0, handleSeconds: 60 };
function cell(date: string, hour: number, calls: number): Cell {
  return { date, month: "October", hour, dayType: "Weekday", shift: "Midnight", calls,
    abandoned: 0, answeredWait: {}, abandonedWait: {}, handle: {} };
}

test("weekday/hour means include observed zeros and preserve missing observations", () => {
  const cells = [cell("2025-10-06", 0, 0), cell("2025-10-13", 0, 20), cell("2025-10-01", 23, 9)];
  const grid = weekdayHeatmap(cells);
  assert.equal(grid.length, 168);
  assert.deepEqual(grid[0], { weekday: 0, hour: 0, calls: 20, observations: 2, mean: 10,
    firstDate: "2025-10-06", lastDate: "2025-10-13" });
  assert.deepEqual(grid[1], { weekday: 0, hour: 1, calls: 0, observations: 0, mean: null,
    firstDate: null, lastDate: null });
  assert.equal(grid[2 * 24 + 23].calls, 9);
  assert.equal(grid.reduce((sum, row) => sum + row.calls, 0), 29);
  assert.equal(meanClockHours(cells)[0].mean, 10);
  assert.equal(meanClockHours(cells)[1].mean, null);
});

function dataset(calls: Call[]): Dataset {
  const cells = new Map<string, Cell>();
  calls.forEach(call => addCall(cells, call));
  return { version: 1, cells: [...cells.values()], audit: { sourceFile: "SYNTHETIC TEST ONLY",
    sourceSha256: "fixture", importedAt: "2026-11-11T00:00:00Z", recordCount: calls.length,
    mappingEvidence: "Synthetic unit fixture", warnings: [] } };
}

test("recorded call reasons retain coverage and intersect all historical filters", () => {
  const source = dataset([{ ...base, reason: "Order Status" }, { ...base, reason: "Order Status" },
    { ...base, reason: "Product Question", hour: 8, shift: "Day" },
    { ...base, date: "2025-11-01", month: "November", dayType: "Weekend" }]);
  const all = analyze(source);
  assert.equal(all.callReasons!.measuredCalls, 3);
  assert.equal(all.callReasons!.items[0].sharePct, 200 / 3);
  const filtered = analyze(source, { month: "October", dayType: "Weekday", shift: "Midnight" });
  assert.equal(filtered.callReasons!.measuredCalls, 2);
  assert.equal(filtered.callReasons!.items[0].sharePct, 100);
  assert.equal(filtered.weekdayHeatmap![0].mean, 2);
  const legacy = analyze(source, { month: "November" });
  assert.equal(legacy.total.calls, 1);
  assert.equal(legacy.callReasons!.measuredCalls, 0);
  assert.ok(legacy.callReasons!.items.every(item => item.sharePct === null));
  const thin = dashboardData(filtered);
  assert.deepEqual(thin.weekdayHeatmap, filtered.weekdayHeatmap);
  assert.deepEqual(thin.callReasons, filtered.callReasons);
  assert.equal(Object.hasOwn(thin, "cells"), false);
});

test("category aggregation treats reserved object names as literal labels", () => {
  const result = analyze(dataset([{ ...base, reason: "__proto__" }]));
  assert.deepEqual(result.callReasons!.items, [{ label: "__proto__", calls: 1, sharePct: 100 }]);
});
