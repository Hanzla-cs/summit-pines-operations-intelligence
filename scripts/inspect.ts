import { createReadStream } from "node:fs";
import { parse } from "csv-parse";
const file = process.argv[2];
if (!file)
  throw new Error('Usage: npm run data:inspect -- "path/to/source.csv"');
let headers: string[] = [],
  count = 0;
const parser = createReadStream(file).pipe(
  parse({
    bom: true,
    columns: (h: string[]) => {
      headers = h;
      return h;
    },
    skip_empty_lines: true,
  }),
);
for await (const row of parser) {
  void row;
  count++;
}
console.log(JSON.stringify({ file, headers, records: count }, null, 2));
