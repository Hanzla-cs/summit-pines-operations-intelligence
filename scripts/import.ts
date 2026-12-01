import { createReadStream } from "node:fs";
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { resolve, basename, dirname } from "node:path";
import { createHash } from "node:crypto";
import { parse } from "csv-parse";
import { addCall, summarize } from "../src/lib/analytics";
import { normalize, validateConfig } from "../src/lib/importer";
import {
  type Cell,
  type Dataset,
  type ImportConfig,
} from "../src/lib/types";

async function main() {
  const [file, configFile] = process.argv.slice(2);
  if (!file || !configFile)
    throw new Error(
      'Usage: npm run data:import -- "source.csv" "reviewed-mapping.json"',
    );
  const output = resolve("data/generated/historical.json");
  if ([file, configFile].some((f) => resolve(f) === output))
    throw new Error("Output cannot overwrite an input.");
  const config = JSON.parse(await readFile(configFile, "utf8")) as ImportConfig;
  validateConfig(config);
  const cells = new Map<string, Cell>(),
    ids = new Set<string>(),
    dateTypes = new Map<string, string>();
  let count = 0;
  const hash = createHash("sha256");
  const input = createReadStream(file);
  input.on("data", (chunk) => hash.update(chunk));
  const parser = input.pipe(
    parse({
      bom: true,
      skip_empty_lines: true,
      columns: (headers: string[]) => {
        if (new Set(headers).size !== headers.length)
          throw new Error("Duplicate CSV headers.");
        for (const column of Object.values(config.columns))
          if (column && !headers.includes(column))
            throw new Error(`Missing configured column: ${column}`);
        return headers;
      },
    }),
  );
  for await (const row of parser) {
    count++;
    if (config.columns.id) {
      const id = row[config.columns.id]?.trim();
      if (!id || ids.has(id))
        throw new Error(`Record ${count}: missing or duplicate call ID`);
      ids.add(id);
    }
    const call = normalize(row, config, count);
    if (dateTypes.has(call.date) && dateTypes.get(call.date) !== call.dayType)
      throw new Error(
        `Record ${count}: conflicting day types for the same calendar date`,
      );
    dateTypes.set(call.date, call.dayType);
    addCall(cells, call);
  }
  if (!count) throw new Error("No call records found.");
  const data = [...cells.values()].sort(
      (a, b) => a.date.localeCompare(b.date) || a.hour - b.hour,
    ),
    totals = summarize(data);
  const warnings: string[] = [];
  if (!config.columns.id)
    warnings.push("No call ID configured; uniqueness cannot be verified.");
  if (!config.weekdayDayTypes)
    warnings.push(
      "Day types use the reviewed source mapping; weekday rules were not independently checked.",
    );
  if (totals.answeredWait.n !== totals.answered)
    warnings.push(
      `${totals.answered - totals.answeredWait.n} answered calls have missing waits.`,
    );
  if (totals.abandonedWait.n !== totals.abandoned)
    warnings.push(
      `${totals.abandoned - totals.abandonedWait.n} abandoned calls have missing waits.`,
    );
  if (totals.handle.n !== totals.answered)
    warnings.push(
      `${totals.answered - totals.handle.n} answered calls have missing handle times.`,
    );
  const dataset: Dataset = {
    version: 1,
    audit: {
      sourceFile: basename(file),
      sourceSha256: hash.digest("hex"),
      importedAt: new Date().toISOString(),
      recordCount: count,
      mappingEvidence: config.mappingEvidence,
      warnings,
    },
    cells: data,
  };
  await mkdir(dirname(output), { recursive: true });
  await writeFile(`${output}.tmp`, JSON.stringify(dataset));
  await rename(`${output}.tmp`, output);
  console.log(JSON.stringify(dataset.audit, null, 2));
  console.log(
    `Aggregate snapshot written to data/generated/historical.json.`,
  );
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
