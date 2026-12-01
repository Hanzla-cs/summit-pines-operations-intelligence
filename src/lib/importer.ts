import { SHIFTS, type Call, type ImportConfig } from "./types";
export function validateConfig(c: ImportConfig) {
  if (!c.reviewed || !c.mappingEvidence?.trim())
    throw new Error(
      "Mapping must be reviewed and have a source/evidence note.",
    );
  if (!["YYYY-MM-DD", "MM/DD/YYYY"].includes(c.dateFormat))
    throw new Error("Unsupported date format.");
  if (
    !["seconds", "minutes"].includes(c.waitUnit) ||
    !["seconds", "minutes"].includes(c.handleUnit)
  )
    throw new Error("Explicit time units required.");
  const hours = SHIFTS.flatMap((s) => c.shiftHours[s] ?? []);
  if (
    hours.length !== 24 ||
    new Set(hours).size !== 24 ||
    hours.some((h) => !Number.isInteger(h) || h < 0 || h > 23)
  )
    throw new Error("Shift hours must cover 0–23 exactly once.");
  if (
    !c.answeredValues.length ||
    !c.abandonedValues.length ||
    c.answeredValues.some((v) => c.abandonedValues.includes(v))
  )
    throw new Error(
      "Answered and abandoned statuses must be nonempty and disjoint.",
    );
  if (
    !Object.values(c.dayTypeMap).length ||
    Object.values(c.dayTypeMap).some((v) => !v.trim())
  )
    throw new Error("Explicit day-type mapping required.");
  if (Object.values(c.shiftMap).some((v) => !SHIFTS.includes(v)))
    throw new Error("Invalid shift mapping.");
}
export function normalize(
  row: Record<string, string>,
  c: ImportConfig,
  line: number,
): Call {
  const fail = (message: string): never => {
    throw new Error(`Record ${line}: ${message}`);
  };
  const value = (field: keyof ImportConfig["columns"]) => {
    const col = c.columns[field];
    if (!col || !(col in row)) return fail(`missing column for ${field}`);
    return row[col].trim();
  };
  const dateRaw = value("date");
  const parts =
    c.dateFormat === "YYYY-MM-DD"
      ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateRaw)
      : /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dateRaw);
  if (!parts) fail("date does not match configured format");
  const year = Number(parts![c.dateFormat === "YYYY-MM-DD" ? 1 : 3]),
    month = Number(parts![c.dateFormat === "YYYY-MM-DD" ? 2 : 1]),
    day = Number(parts![c.dateFormat === "YYYY-MM-DD" ? 3 : 2]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 100 || year > 9999 ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  )
    fail("expected a valid calendar date");
  const hourRaw = value("hour"),
    hour = Number(hourRaw);
  if (!/^\d{1,2}$/.test(hourRaw) || hour < 0 || hour > 23)
    fail("hour must be 0–23");
  const rawDay = value("dayType"),
    rawShift = value("shift");
  const dayType = Object.hasOwn(c.dayTypeMap, rawDay)
      ? c.dayTypeMap[rawDay]
      : undefined,
    shift = Object.hasOwn(c.shiftMap, rawShift)
      ? c.shiftMap[rawShift]
      : undefined;
  if (!dayType || !shift) fail("unmapped day type or shift");
  if (!c.shiftHours[shift!].includes(hour))
    fail("shift disagrees with configured hour boundaries");
  if (
    c.weekdayDayTypes &&
    !c.weekdayDayTypes[String(date.getUTCDay())]?.includes(dayType!)
  )
    fail("day type disagrees with configured weekday rules");
  const status = value("status"),
    abandoned = c.abandonedValues.includes(status);
  if (!abandoned && !c.answeredValues.includes(status))
    fail("unrecognized call status");
  const duration = (field: "wait" | "handle", unit: "seconds" | "minutes") => {
    const raw = value(field);
    if (raw === "") return null;
    if (!/^\d+(\.\d+)?$/.test(raw) || !Number.isFinite(Number(raw)))
      fail(`invalid ${field} duration`);
    const result = Number(raw) * (unit === "minutes" ? 60 : 1);
    if (!Number.isFinite(result)) fail("duration overflow");
    return result;
  };
  const waitSeconds = duration("wait", c.waitUnit),
    handleSeconds = duration("handle", c.handleUnit);
  if (abandoned && handleSeconds !== null && handleSeconds !== 0)
    fail("abandoned record has nonzero handle time; review definitions");
  return {
    date: date.toISOString().slice(0, 10),
    month: date.toISOString().slice(0, 7),
    hour,
    dayType: dayType!,
    shift: shift!,
    abandoned,
    waitSeconds,
    handleSeconds: abandoned ? null : handleSeconds,
    ...(c.columns.reason ? { reason: value("reason") || fail("missing configured call reason") } : {}),
  };
}
