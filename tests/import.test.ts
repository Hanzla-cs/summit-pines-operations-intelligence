import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

test("CSV import is reproducible, rejects bad records atomically and preserves its source", async () => {
  await mkdir("test-results", { recursive: true });
  const dir = await mkdtemp(resolve("test-results/import-"));
  const csv =
    'id,date,hour,day,shift,status,wait,handle\r\n1,2025-10-01,8,"Weekday, standard",D,answered,30,120\r\n2,2025-10-01,8,"Weekday, standard",D,abandoned,60,0\r\n';
  const source = join(dir, "test-only.csv"),
    mapping = join(dir, "mapping.json");
  const c = {
    reviewed: true,
    mappingEvidence: "Synthetic integration fixture only",
    columns: {
      id: "id",
      date: "date",
      hour: "hour",
      dayType: "day",
      shift: "shift",
      status: "status",
      wait: "wait",
      handle: "handle",
    },
    dateFormat: "YYYY-MM-DD",
    waitUnit: "seconds",
    handleUnit: "seconds",
    answeredValues: ["answered"],
    abandonedValues: ["abandoned"],
    dayTypeMap: { "Weekday, standard": "Weekday" },
    shiftMap: { D: "Day" },
    shiftHours: {
      Day: [8, 9, 10, 11, 12, 13, 14, 15],
      Evening: [16, 17, 18, 19, 20, 21, 22, 23],
      Midnight: [0, 1, 2, 3, 4, 5, 6, 7],
    },
  };
  await writeFile(source, csv);
  await writeFile(mapping, JSON.stringify(c));
  const run = () =>
    spawnSync(
      process.execPath,
      [
        resolve("node_modules/tsx/dist/cli.mjs"),
        resolve("scripts/import.ts"),
        source,
        mapping,
      ],
      { cwd: dir, encoding: "utf8" },
    );
  let r = run();
  assert.equal(r.status, 0, r.stderr);
  const output = join(dir, "data/generated/historical.json");
  const before = await readFile(output, "utf8");
  const data = JSON.parse(before);
  assert.equal(data.audit.recordCount, 2);
  assert.equal(data.cells[0].abandoned, 1);
  assert.equal(
    data.audit.sourceSha256,
    createHash("sha256").update(csv).digest("hex"),
  );
  assert.equal(await readFile(source, "utf8"), csv);
  await writeFile(source, csv.replace("2,2025", "1,2025"));
  r = run();
  assert.equal(r.status, 1);
  assert.match(r.stderr, /duplicate call ID/);
  assert.equal(await readFile(output, "utf8"), before);
});
