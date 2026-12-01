import { analyze } from "../lib/analytics";
import { loadSyntheticDemo } from "../lib/synthetic-demo";
import { dashboardData } from "../lib/dashboard-data";
import { inspectSource, prepareImport, validateImport, type ImportMapping, type PreparedImport } from "../lib/browser-import";
import type { Dataset, Filter } from "../lib/types";

export type ImportCommand =
  | { id: number; type: "inspect"; file: File }
  | { id: number; type: "preview"; sheet: string; headerRow: number }
  | { id: number; type: "validate"; mapping: ImportMapping }
  | { id: number; type: "synthetic" }
  | { id: number; type: "analyze"; filters: Filter };

let prepared: PreparedImport | undefined;
let dataset: Dataset | undefined;
const scope = self as unknown as {
  onmessage: (event: MessageEvent<ImportCommand>) => void;
  postMessage: (message: unknown) => void;
};
scope.onmessage = async ({ data: command }) => {
  const progress = (stage: string, percent: number | null) => scope.postMessage({ id: command.id, type: "progress", stage, percent });
  try {
    let value: unknown;
    switch (command.type) {
      case "inspect":
        prepared = await prepareImport(command.file, progress);
        value = prepared.inspection;
        break;
      case "preview":
        if (!prepared) throw new Error("Select a file first.");
        prepared.inspection = await inspectSource(prepared.source, command.sheet, command.headerRow);
        value = prepared.inspection;
        break;
      case "validate": {
        if (!prepared) throw new Error("Select a file first.");
        const result = await validateImport(prepared, command.mapping, progress);
        if (result.dataset) {
          dataset = result.dataset;
          prepared = undefined;
        }
        value = { report: result.report, analytics: result.analytics };
        break;
      }
      case "synthetic": {
        const result = await loadSyntheticDemo(progress);
        dataset = result.dataset;
        prepared = undefined;
        value = { report: result.report, analytics: result.analytics };
        break;
      }
      case "analyze":
        if (!dataset) throw new Error("No validated dataset is active in this worker.");
        value = dashboardData(analyze(dataset, command.filters));
        break;
    }
    scope.postMessage({ id: command.id, type: "result", value });
  } catch (error) {
    scope.postMessage({ id: command.id, type: "error", message: (error as Error).message || "Unable to read the selected file." });
  }
};
