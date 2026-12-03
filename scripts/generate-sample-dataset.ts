import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { syntheticDemoFile } from "../src/lib/synthetic-demo";

async function main() {
  const file = syntheticDemoFile();
  const destination = join("public", "datasets", file.name);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, Buffer.from(await file.arrayBuffer()));
  console.log(`Generated ${destination} (${file.size} bytes)`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
