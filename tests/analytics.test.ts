import test from "node:test";
import assert from "node:assert/strict";
import { addCall, analyze, statistics, summarize } from "../src/lib/analytics";
import { normalize, validateConfig } from "../src/lib/importer";
import type { Call, Cell, Dataset, ImportConfig } from "../src/lib/types";

export const config: ImportConfig = {
  reviewed: true,
  mappingEvidence: "SYNTHETIC TEST ONLY; not a competition definition",
  columns: {
    date: "date",
    hour: "hour",
    dayType: "day",
    shift: "shift",
    status: "status",
    wait: "wait",
    handle: "handle",
    id: "id",
  },
  dateFormat: "YYYY-MM-DD",
  waitUnit: "seconds",
  handleUnit: "seconds",
  answeredValues: ["answered"],
  abandonedValues: ["abandoned"],
  dayTypeMap: { weekday: "Weekday", weekend: "Weekend" },
  shiftMap: { day: "Day", evening: "Evening", night: "Midnight" },
  shiftHours: {
    Day: [8, 9, 10, 11, 12, 13, 14, 15],
    Evening: [16, 17, 18, 19, 20, 21, 22, 23],
    Midnight: [0, 1, 2, 3, 4, 5, 6, 7],
  },
};
const base: Call = {
  date: "2025-10-01",
  month: "October",
  hour: 8,
  dayType: "Weekday",
  shift: "Day",
  abandoned: false,
  waitSeconds: 30,
  handleSeconds: 120,
};
function dataset(calls: Call[]): Dataset {
  const map = new Map<string, Cell>();
  calls.forEach((c) => addCall(map, c));
  return {
    version: 1,
    audit: {
      sourceFile: "TEST FIXTURE ONLY",
      sourceSha256: "fixture",
      importedAt: "2026-11-10T00:00:00.000Z",
      recordCount: calls.length,
      mappingEvidence: "Synthetic tests only",
      warnings: [],
    },
    cells: [...map.values()],
  };
}
test("weighted abandonment uses call counts rather than average group rates", () => {
  const d = dataset([
    { ...base, abandoned: true, handleSeconds: null },
    ...Array.from({ length: 9 }, () => ({
      ...base,
      date: "2025-11-03",
      month: "November" as const,
    })),
  ]);
  assert.equal(summarize(d.cells).abandonmentPct, 10);
});
test("exact median and population standard deviation survive merged frequencies", () => {
  assert.deepEqual(statistics({ "1": 1, "2": 2, "3": 1 }), {
    n: 4,
    mean: 2,
    median: 2,
    min: 1,
    max: 3,
    stdDev: Math.sqrt(0.5),
  });
  assert.equal(statistics({ "1": 1, "9": 1 }).median, 5);
  assert.equal(statistics({}).mean, null);
});
test("answered and abandoned waits remain separate; missing and zero are distinct", () => {
  const s = summarize(
    dataset([
      { ...base, waitSeconds: 0 },
      { ...base, waitSeconds: null, handleSeconds: null },
      { ...base, abandoned: true, waitSeconds: 1000, handleSeconds: null },
    ]).cells,
  );
  assert.equal(s.answeredWait.n, 1);
  assert.equal(s.answeredWait.mean, 0);
  assert.equal(s.abandonedWait.mean, 1000);
  assert.equal(s.handle.mean, 120);
  assert.equal(s.handle.n, 1);
});
test("all filter dimensions intersect, with totals consistent across every chart", () => {
  const d = dataset([
    base,
    { ...base, month: "November", date: "2025-11-03" },
    { ...base, month: "November", date: "2025-11-01", dayType: "Weekend" },
    {
      ...base,
      month: "November",
      date: "2025-11-01",
      dayType: "Weekend",
      shift: "Evening",
      hour: 17,
    },
  ]);
  const a = analyze(d, {
    month: "November",
    dayType: "Weekend",
    shift: "Evening",
  });
  assert.equal(a.total.calls, 1);
  assert.equal(a.hourly[17].calls, 1);
  assert.equal(a.hourlyVolume.mean, 1);
  for (const groups of [
    a.monthly,
    a.dayTypes,
    a.shifts,
    a.hourly,
    a.heatmap,
    a.periods,
  ])
    assert.equal(
      groups.reduce((s, g) => s + g.calls, 0),
      1,
    );
});
test("no matching records yields null rates and empty statistics", () => {
  const a = analyze(dataset([base]), { shift: "Midnight" });
  assert.equal(a.total.calls, 0);
  assert.equal(a.total.abandonmentPct, null);
  assert.equal(a.total.handle.median, null);
});
test("wait buckets include each boundary exactly once", () => {
  const a = analyze(
    dataset(
      [0, 30, 31, 60, 61, 120, 121, 300, 301].map((waitSeconds) => ({
        ...base,
        waitSeconds,
      })),
    ),
  );
  assert.deepEqual(
    a.waitDistribution.map((b) => b.answered),
    [2, 2, 2, 2, 1],
  );
});
test("missing source never becomes a ready zero-call dataset", () => {
  const a = analyze(null);
  assert.equal(a.status, "missing");
  assert.equal(a.audit, undefined);
  assert.equal(a.total.abandonmentPct, null);
});
test("mapping requires evidence, review and nonoverlapping hour coverage", () => {
  assert.doesNotThrow(() => validateConfig(config));
  assert.throws(
    () => validateConfig({ ...config, reviewed: false }),
    /reviewed/,
  );
  assert.throws(
    () =>
      validateConfig({
        ...config,
        shiftHours: { ...config.shiftHours, Day: [7, 8] },
      }),
    /0–23/,
  );
});
const row = {
  id: "1",
  date: "2025-10-01",
  hour: "8",
  day: "weekday",
  shift: "day",
  status: "answered",
  wait: "0",
  handle: "2",
};
test("normalization respects units and validates actual dates", () => {
  assert.equal(
    normalize(row, { ...config, handleUnit: "minutes" }, 1).handleSeconds,
    120,
  );
  assert.equal(normalize(row, config, 1).waitSeconds, 0);
  assert.throws(
    () => normalize({ ...row, date: "2025-11-31" }, config, 1),
    /valid/,
  );
  assert.equal(normalize({ ...row, date: "2026-10-01" }, config, 1).month, "2026-10");
});
test("invalid status, negative durations, shifts and day types are rejected", () => {
  for (const change of [
    { status: "unknown" },
    { wait: "-1" },
    { wait: "NaN" },
    { hour: "7" },
    { day: "holiday" },
    { shift: "swing" },
    { status: "abandoned" },
  ])
    assert.throws(() => normalize({ ...row, ...change }, config, 1));
});
test("optional weekday rules are checked", () => {
  assert.throws(
    () =>
      normalize(row, { ...config, weekdayDayTypes: { "3": ["Weekend"] } }, 1),
    /weekday/,
  );
});
test("scale: 205,000 synthetic records aggregate without raw record payloads", () => {
  const cells = new Map<string, Cell>();
  for (let i = 0; i < 205000; i++)
    addCall(cells, {
      ...base,
      abandoned: i < 19000,
      handleSeconds: i < 19000 ? null : 120,
    });
  const s = summarize([...cells.values()]);
  assert.equal(s.calls, 205000);
  assert.equal(s.abandoned, 19000);
  assert.equal(cells.size, 1);
  assert.ok(JSON.stringify([...cells.values()]).length < 1000);
});
