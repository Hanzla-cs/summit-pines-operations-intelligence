import { prepareImport, validateImport, type ImportProgress } from "./browser-import";

// Deterministic fictional call records for exploring the dashboard.
export const SYNTHETIC_DEMO_NAME = "SYNTHETIC-DEMO-2024.csv";
export function syntheticDemoFile(): File {
  const rows = ["Call_ID,Date,Hour,Abandoned,Wait_Time_Sec,Handle_Time_Sec,Call_Reason,Day_Type"];
  const peaks = new Set(["2024-11-29", "2024-12-02", "2024-12-26"]);
  const holidays = new Set(["2024-11-28", "2024-12-25"]);
  const reasons = ["Order Status", "Product Question", "Returns", "Account Help"];
  for (let day = 0; day < 92; day++) {
    const date = new Date(Date.UTC(2024, 9, 1 + day));
    const iso = date.toISOString().slice(0, 10);
    const month = date.getUTCMonth() - 9;
    const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
    const peak = peaks.has(iso);
    const dayType = peak ? "Peak" : holidays.has(iso) ? "Holiday" : weekend ? "Weekend" : "Weekday";
    for (let hour = 0; hour < 24; hour++) {
      const busy = hour >= 9 && hour < 18;
      const count = 8 + 4 * month + (busy ? 9 : 0) + (weekend ? 3 : 0) + (peak ? 10 : 0);
      for (let i = 0; i < count; i++) {
        const abandoned = (i + day + hour) % (peak ? 4 : busy ? 7 : 12) === 0;
        const wait = 5 + ((i * 17 + day * 3 + hour * 7) % 45) + (busy ? 15 : 0) + (peak ? 35 : 0) + (abandoned ? 60 : 0);
        const handle = abandoned ? 0 : 90 + ((day * 13 + hour * 11 + i * 19) % 240);
        const reason = reasons[(i + hour + day) % reasons.length];
        rows.push(["demo-" + day + "-" + hour + "-" + i, iso, hour, abandoned ? "Yes" : "No", wait, handle, reason, dayType].join(","));
      }
    }
  }
  return new File([rows.join("\n") + "\n"], SYNTHETIC_DEMO_NAME, { type: "text/csv" });
}

export async function loadSyntheticDemo(progress: ImportProgress = () => {}) {
  progress("Generating fictional demo records", null);
  const prepared = await prepareImport(syntheticDemoFile(), progress);
  const result = await validateImport(prepared, prepared.inspection.mapping, progress, "synthetic");
  if (!result.report.passed || !result.dataset || !result.analytics)
    throw new Error("Synthetic demo validation failed.");
  return { dataset: result.dataset, report: result.report, analytics: result.analytics };
}
