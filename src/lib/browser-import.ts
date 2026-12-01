import { parse } from "csv-parse/browser/esm/sync";
import type { CellObject, WorkBook, WorkSheet } from "xlsx";
import { addCall, analyze } from "./analytics";
import { dashboardData } from "./dashboard-data";
import { normalize } from "./importer";
import { SHIFT_HOURS, shiftForHour, type Cell, type Dataset, type DatasetInfo, type ImportConfig } from "./types";

export const MAX_FILE_BYTES = 80 * 1024 * 1024;
export const MAX_EXPANDED_BYTES = 384 * 1024 * 1024;
export const MAX_RECORDS = 500_000;
export type Field = "id" | "date" | "timestamp" | "hour" | "status" | "wait" | "handle" | "reason" |
  "dayType" | "shift" | "month" | "weekday" | "calls" | "abandonedCount";
export interface ImportMapping {
  grain: "calls" | "hourly";
  columns: Partial<Record<Field, string>>;
  dateFormat: "YYYY-MM-DD" | "MM/DD/YYYY";
  waitUnit: "seconds" | "minutes";
  handleUnit: "seconds" | "minutes";
  answeredValues: string;
  abandonedValues: string;
}
export interface Inspection {
  name: string;
  bytes: number;
  sheets: string[];
  sheet: string;
  headerRow: number;
  headers: string[];
  preview: string[][];
  mapping: ImportMapping;
  estimatedRecords: number;
}
export interface ValidationReport {
  totalRecords: number;
  acceptedRecords: number;
  validRecords: number;
  rejectedRecords: number;
  duplicates: number;
  blankRows: number;
  missingFields: Record<string, number>;
  errors: { row: number; field: string; message: string }[];
  warnings: string[];
  dateStart: string | null;
  dateEnd: string | null;
  dimensions: string[];
  passed: boolean;
  elapsedMs: number;
}
export type ImportProgress = (stage: string, percent: number | null) => void;
type DenseSheet = WorkSheet & { "!data"?: CellObject[][] };
interface Source {
  file: File;
  bytes: ArrayBuffer;
  csv?: string[][];
  sheets: string[];
}
export interface PreparedImport { source: Source; inspection: Inspection }

const aliases: Record<Field, string[]> = {
  id: ["callid", "id"], date: ["date", "calldate"], timestamp: ["callstart", "timestamp", "datetime"],
  hour: ["hour", "hourofday"], status: ["abandoned", "status", "outcome"], wait: ["waittimesec", "waitseconds", "wait", "avgwaitsec"],
  handle: ["handletimesec", "handleseconds", "handle", "avghandlesec"], reason: ["callreason", "reason"],
  dayType: ["daytype"], shift: ["shift"], month: ["month"], weekday: ["dayofweek", "weekday"],
  calls: ["callsreceived", "received", "calls"], abandonedCount: ["callsabandoned", "abandonedcalls", "abandonedcount"],
};
const key = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
const pad = (value: number) => String(value).padStart(2, "0");
const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const monthNames = ["January","February","March","April","May","June","July","August","September","October","November","December"];

export function suggestMapping(headers: string[]): ImportMapping {
  const columns: ImportMapping["columns"] = {};
  for (const field of Object.keys(aliases) as Field[]) {
    const found = headers.find(header => aliases[field].includes(key(header)));
    if (found) columns[field] = found;
  }
  return { grain: columns.calls ? "hourly" : "calls", columns, dateFormat: "YYYY-MM-DD", waitUnit: "seconds", handleUnit: "seconds",
    answeredValues: key(columns.status ?? "") === "abandoned" ? "No" : "Answered",
    abandonedValues: key(columns.status ?? "") === "abandoned" ? "Yes" : "Abandoned" };
}

function checkArchive(bytes: ArrayBuffer) {
  const view = new DataView(bytes);
  let end = -1;
  for (let i = bytes.byteLength - 22; i >= Math.max(0, bytes.byteLength - 65557); i--)
    if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error("The XLSX ZIP container is unreadable.");
  if (view.getUint16(end + 4, true) || view.getUint16(end + 6, true)) throw new Error("Multi-part workbooks are unsupported.");
  const entries = view.getUint16(end + 10, true);
  let offset = view.getUint32(end + 16, true), expanded = 0;
  const names = new Set<string>();
  for (let i = 0; i < entries; i++) {
    if (offset + 46 > bytes.byteLength || view.getUint32(offset, true) !== 0x02014b50) throw new Error("Invalid XLSX directory.");
    if (view.getUint16(offset + 8, true) & 1) throw new Error("Encrypted workbooks are unsupported.");
    const size = view.getUint32(offset + 24, true);
    expanded += size;
    if (size === 0xffffffff || expanded > MAX_EXPANDED_BYTES) throw new Error("Workbook exceeds the 384 MiB expanded-data safety limit.");
    const length = view.getUint16(offset + 28, true);
    const name = new TextDecoder().decode(bytes.slice(offset + 46, offset + 46 + length));
    names.add(name);
    if (/vbaproject\.bin|macrosheets\//i.test(name)) throw new Error("Macro-bearing workbooks are unsupported. Use an ordinary XLSX data workbook.");
    offset += 46 + length + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
  }
  if (!names.has("xl/workbook.xml") || !names.has("[Content_Types].xml")) throw new Error("Select a valid XLSX workbook.");
}

async function excelRead(source: Source, sheet: string, rowLimit?: number): Promise<WorkBook> {
  const XLSX = await import("xlsx");
  return XLSX.read(source.bytes, { type: "array", dense: true, cellDates: false, cellNF: true,
    cellFormula: true, cellHTML: false, sheets: sheet, ...(rowLimit ? { sheetRows: rowLimit } : {}) });
}

function cellValue(cell: CellObject | undefined) {
  if (!cell) return "";
  if (cell.t === "e") throw new Error("Spreadsheet error value in a mapped source cell.");
  if (cell.f) throw new Error("Formula cells cannot supply imported source values. Select original data cells.");
  return String(cell.v ?? "").trim();
}

export async function prepareImport(file: File, progress: ImportProgress = () => {}): Promise<PreparedImport> {
  if (!/\.(csv|xlsx)$/i.test(file.name)) throw new Error("Supported formats are UTF-8 CSV and XLSX.");
  if (!file.size || file.size > MAX_FILE_BYTES) throw new Error("Select a nonempty file of at most 80 MiB.");
  progress("Reading file", null);
  const bytes = await file.arrayBuffer();
  const source: Source = { file, bytes, sheets: [] };
  if (/\.csv$/i.test(file.name)) {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (text.includes("\0") || text.startsWith("PK\u0003\u0004")) throw new Error("The file is not a readable UTF-8 CSV.");
    progress("Reading CSV records", null);
    source.csv = parse(text, { bom: true, relax_column_count: true, max_record_size: 65536, to: MAX_RECORDS + 2 });
    if (source.csv!.length > MAX_RECORDS + 1) throw new Error("File exceeds the 500,000-record safety limit.");
    source.sheets = ["CSV data"];
  } else {
    checkArchive(bytes);
    progress("Inspecting workbook worksheets", null);
    const XLSX = await import("xlsx");
    source.sheets = XLSX.read(bytes, { type: "array", bookSheets: true }).SheetNames;
  }
  if (!source.sheets.length) throw new Error("The file has no readable worksheets.");
  const sheet = source.sheets.find(name => /^call[_ ]?data$/i.test(name))
    ?? source.sheets.find(name => /^hourly[_ ]?summary$/i.test(name)) ?? source.sheets[0];
  const inspection = await inspectSource(source, sheet, 1);
  progress("Preview ready for mapping review", 100);
  return { source, inspection };
}

export async function inspectSource(source: Source, sheetName: string, headerRow: number): Promise<Inspection> {
  if (!source.sheets.includes(sheetName) || !Number.isInteger(headerRow) || headerRow < 1 || headerRow > 100)
    throw new Error("Choose an available worksheet and a header row between 1 and 100.");
  let rows: string[][], estimated: number;
  if (source.csv) {
    rows = source.csv.slice(headerRow - 1, headerRow + 5);
    estimated = source.csv.length - headerRow;
  } else {
    const XLSX = await import("xlsx");
    const workbook = await excelRead(source, sheetName, headerRow + 6);
    const sheet = workbook.Sheets[sheetName] as DenseSheet;
    if (!sheet?.["!ref"]) throw new Error("This worksheet has no data.");
    const bounds = XLSX.utils.decode_range(sheet["!fullref"] ?? sheet["!ref"]!);
    if (bounds.e.c >= 128 || bounds.e.r + 1 - headerRow > MAX_RECORDS) throw new Error("Worksheet exceeds 128 columns or 500,000 data rows.");
    const grid = sheet["!data"] ?? [];
    rows = Array.from({ length: Math.min(6, bounds.e.r + 2 - headerRow) }, (_, row) =>
      Array.from({ length: bounds.e.c + 1 }, (_, column) => {
        const cell = grid[headerRow - 1 + row]?.[column];
        return cell?.f ? "[Formula cell]" : String(cell?.w ?? cell?.v ?? "");
      }));
    estimated = bounds.e.r + 1 - headerRow;
  }
  const headers = (rows[0] ?? []).map(value => String(value).trim());
  if (!headers.length || headers.length > 128 || headers.every(header => !header)) throw new Error("No usable headers found. Select the source worksheet/header row.");
  const populated = headers.filter(Boolean);
  if (new Set(populated).size !== populated.length) throw new Error("Duplicate column headers must be resolved before import.");
  return { name: source.file.name, bytes: source.file.size, sheets: source.sheets, sheet: sheetName, headerRow,
    headers, preview: rows.slice(1), mapping: suggestMapping(headers), estimatedRecords: Math.max(0, estimated) };
}

export async function sha256(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
}
function calendarDate(value: string, format: ImportMapping["dateFormat"]) {
  const parts = format === "YYYY-MM-DD" ? /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value) : /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (!parts) throw new Error("Date does not match the selected format.");
  const year = Number(parts[format === "YYYY-MM-DD" ? 1 : 3]);
  const month = Number(parts[format === "YYYY-MM-DD" ? 2 : 1]);
  const day = Number(parts[format === "YYYY-MM-DD" ? 3 : 2]);
  const date = new Date(0); date.setUTCFullYear(year, month - 1, day); date.setUTCHours(0, 0, 0, 0);
  if (year < 100 || year > 9999 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) throw new Error("Invalid calendar date.");
  return date.toISOString().slice(0, 10);
}

export async function validateImport(
  prepared: PreparedImport,
  mapping: ImportMapping,
  progress: ImportProgress = () => {},
  origin: DatasetInfo["origin"] = "upload",
) {
  const start = performance.now();
  progress("Checking required source mappings", null);
  const { source, inspection } = prepared;
  const headers = inspection.headers;
  const columns = mapping.columns;
  const required = mapping.grain === "calls" ? ["status"] : ["calls"];
  const missing = required.filter(field => !columns[field as Field]);
  if (!columns.date && !columns.timestamp) missing.push("date or timestamp");
  if (!columns.hour && !columns.timestamp) missing.push("hour or timestamp");
  for (const [field, column] of Object.entries(columns)) if (column && !headers.includes(column)) missing.push(field);
  const report: ValidationReport = { totalRecords: 0, acceptedRecords: 0, validRecords: 0, rejectedRecords: 0,
    duplicates: 0, blankRows: 0, missingFields: {}, errors: [], warnings: [], dateStart: null, dateEnd: null,
    dimensions: ["Date", "Hour", "Month", "Day type", "Shift"], passed: false, elapsedMs: 0 };
  if (missing.length) {
    report.errors.push({ row: inspection.headerRow, field: "Mapping", message: `Map required fields: ${missing.join(", ")}.` });
    return { report };
  }
  const statusTokens = (value: string) => value.split(",").map(part => part.trim().toLowerCase()).filter(Boolean);
  const answeredValues = statusTokens(mapping.answeredValues), abandonedValues = statusTokens(mapping.abandonedValues);
  if (mapping.grain === "calls" && (!answeredValues.length || !abandonedValues.length || answeredValues.some(value => abandonedValues.includes(value)))) {
    report.errors.push({ row: 0, field: "Status mapping", message: "Answered and abandoned values must be nonempty and disjoint." });
    return { report };
  }
  const indexes = Object.fromEntries(Object.entries(columns).filter(([, column]) => column).map(([field, column]) => [field, headers.indexOf(column!)])) as Partial<Record<Field, number>>;
  let workbook: WorkBook | undefined, rows: (string[] | CellObject[])[], XLSX: typeof import("xlsx") | undefined;
  if (source.csv) rows = source.csv.slice(inspection.headerRow);
  else {
    progress("Reading selected Excel data worksheet", null);
    XLSX = await import("xlsx");
    workbook = await excelRead(source, inspection.sheet);
    rows = ((workbook.Sheets[inspection.sheet] as DenseSheet)["!data"] ?? []).slice(inspection.headerRow);
  }
  const cells = new Map<string, Cell>(), identifiers = new Set<string>(), wholeRows = new Set<string>(), dateTypes = new Map<string, string>();
  const reasonLabels = new Set<string>(), monthKeys = new Set<string>();
  const warningSet = new Set<string>();
  const noteMissing = (field: string) => { report.missingFields[field] = (report.missingFields[field] ?? 0) + 1; };
  if (!columns.id && mapping.grain === "calls") warningSet.add("Call IDs are unavailable. Exact repeated rows are checked; identifier uniqueness remains unverified.");
  if (!columns.dayType) warningSet.add("Unmapped day types use weekday and weekend. Map a day type to include peak days or holidays.");
  if (!columns.shift) warningSet.add("Shifts are derived using Day 08:00–16:00, Evening 16:00–00:00 and Midnight 00:00–08:00.");
  const config: ImportConfig = { reviewed: true, mappingEvidence: "User-reviewed browser import mapping",
    columns: { date: "date", hour: "hour", dayType: "dayType", shift: "shift", status: "status", wait: "wait", handle: "handle" },
    dateFormat: "YYYY-MM-DD", waitUnit: mapping.waitUnit, handleUnit: mapping.handleUnit, answeredValues, abandonedValues,
    dayTypeMap: { Weekday: "Weekday", Weekend: "Weekend", Peak: "Peak", Holiday: "Holiday" },
    shiftMap: { Day: "Day", Evening: "Evening", Midnight: "Midnight" }, shiftHours: SHIFT_HOURS };
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index] ?? [];
    if (!row.some(value => typeof value === "object" ? value?.v !== undefined || value?.f : String(value ?? "").trim())) { report.blankRows++; continue; }
    report.totalRecords++;
    const rowNumber = inspection.headerRow + index + 1;
    let field = "Record";
    const get = (name: Field) => {
      field = name;
      const position = indexes[name];
      if (position === undefined) return "";
      return source.csv ? String(row[position] ?? "").trim() : cellValue(row[position] as CellObject | undefined);
    };
    const dateValue = (name: "date" | "timestamp") => {
      const raw = get(name);
      if (!source.csv && raw && /^\d+(\.\d+)?$/.test(raw)) {
        const parsed = XLSX!.SSF.parse_date_code(Number(raw), { date1904: workbook?.Workbook?.WBProps?.date1904 });
        if (!parsed) throw new Error("Invalid Excel date serial.");
        const date = `${parsed.y}-${pad(parsed.m)}-${pad(parsed.d)}`;
        return name === "timestamp" ? `${date}T${pad(parsed.H)}:${pad(parsed.M)}:${pad(parsed.S)}` : date;
      }
      return raw;
    };
    try {
      if (source.csv && row.length !== headers.length) throw new Error("Record column count differs from the selected header.");
      const stamp = dateValue("timestamp");
      let stampDate = "", stampHour: number | undefined;
      if (stamp) {
        const parts = /^(.+?)[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/.exec(stamp);
        if (!parts || Number(parts[2]) > 23 || Number(parts[3]) > 59 || Number(parts[4] ?? 0) > 59) throw new Error("Invalid timestamp.");
        if (parts[5] && parts[5] !== "Z" && (Number(parts[5].slice(1,3)) > 14 || Number(parts[5].slice(4)) > 59)) throw new Error("Invalid timestamp offset.");
        stampDate = calendarDate(parts[1], /^\d{4}-/.test(parts[1]) ? "YYYY-MM-DD" : mapping.dateFormat);
        stampHour = Number(parts[2]);
      }
      const rawDate = dateValue("date");
      const date = rawDate ? calendarDate(rawDate, !source.csv && /^\d{4}-/.test(rawDate) ? "YYYY-MM-DD" : mapping.dateFormat) : stampDate;
      if (!date) { noteMissing("date"); throw new Error("A date or full timestamp is required."); }
      monthKeys.add(date.slice(0,7));
      if (monthKeys.size > 120) throw new Error("The interactive import supports at most 120 distinct months per dataset.");
      if (stampDate && date !== stampDate) throw new Error("Date disagrees with timestamp.");
      const rawHour = get("hour");
      const hour = rawHour ? Number(rawHour) : stampHour;
      if (hour === undefined || !/^\d{1,2}$/.test(String(hour)) || hour < 0 || hour > 23) { noteMissing("hour"); throw new Error("Hour must be 0–23 or supplied by a timestamp."); }
      if (stampHour !== undefined && hour !== stampHour) throw new Error("Hour disagrees with timestamp.");
      const day = new Date(`${date}T00:00:00Z`).getUTCDay();
      const expectedType = day === 0 || day === 6 ? "Weekend" : "Weekday";
      const rawType = get("dayType");
      if (columns.dayType && !rawType) noteMissing("dayType");
      const dayType = rawType ? Object.keys(config.dayTypeMap).find(value => value.toLowerCase() === rawType.toLowerCase()) : expectedType;
      if (!dayType) throw new Error("Day type must be Weekday, Weekend, Peak or Holiday. Unmap this field to derive it.");
      if ((dayType === "Weekday" && (day === 0 || day === 6)) || (dayType === "Weekend" && day > 0 && day < 6)) throw new Error("Day type disagrees with weekday.");
      const rawShift = get("shift"), shift = shiftForHour(hour);
      if (columns.shift && !rawShift) noteMissing("shift");
      if (rawShift && rawShift.toLowerCase() !== shift.toLowerCase()) throw new Error("Shift disagrees with the portfolio shift windows.");
      const weekday = get("weekday");
      if (columns.weekday && !weekday) noteMissing("weekday");
      if (weekday && ![weekdays[day].toLowerCase(), weekdays[day].slice(0,3).toLowerCase()].includes(weekday.toLowerCase())) throw new Error("Weekday disagrees with date.");
      const month = get("month"), calendarMonth = monthNames[Number(date.slice(5,7))-1];
      if (columns.month && !month) noteMissing("month");
      if (month && ![calendarMonth.toLowerCase(),calendarMonth.slice(0,3).toLowerCase(),String(Number(date.slice(5,7))),date.slice(0,7)].includes(month.toLowerCase())) throw new Error("Month disagrees with date.");
      if (dateTypes.has(date) && dateTypes.get(date) !== dayType) throw new Error("Conflicting day types within the same date.");
      const number = (name: Field, integer = false) => {
        const value = get(name);
        if (!value) return null;
        const parsed = Number(value);
        if (!/^\d+(\.\d+)?$/.test(value) || !Number.isFinite(parsed) || parsed > Number.MAX_SAFE_INTEGER / MAX_RECORDS || (integer && !Number.isInteger(parsed))) throw new Error(`${name} must be a finite nonnegative ${integer ? "integer" : "number"}.`);
        return parsed;
      };
      if (mapping.grain === "calls") {
        const id = get("id");
        if (columns.id && !id) { noteMissing("id"); throw new Error("Missing mapped call identifier."); }
        const duplicateKey = id || JSON.stringify(row);
        const set = id ? identifiers : wholeRows;
        if (set.has(duplicateKey)) { report.duplicates++; throw new Error(id ? "Duplicate call identifier." : "Repeated complete row. Supply unique call identifiers to resolve ambiguous duplicates."); }
        set.add(duplicateKey);
        const status = get("status").toLowerCase();
        if (!status) { noteMissing("status"); throw new Error("Missing answered/abandoned classification."); }
        if (!answeredValues.includes(status) && !abandonedValues.includes(status)) throw new Error("Unrecognized answered/abandoned classification. Review the status values.");
        const wait = number("wait"), handle = number("handle");
        for (const [name, value] of [["wait",wait],["handle",handle]] as const)
          if (columns[name] && value === null) noteMissing(name);
        if ((wait ?? 0) > 86400 || (handle ?? 0) > 86400) warningSet.add("Some durations exceed 24 hours. Verify the selected units and source definitions.");
        const call = normalize({ date, hour: String(hour), dayType, shift, status, wait: wait === null ? "" : String(wait), handle: handle === null ? "" : String(handle) }, config, rowNumber);
        const reason = get("reason");
        if (reason.length > 200) throw new Error("Call reason exceeds 200 characters.");
        if (reason) reasonLabels.add(reason);
        if (reasonLabels.size > 100) throw new Error("Call reason exceeds 100 categories. Choose a categorical reason field or leave it unmapped.");
        if (columns.reason && !reason) noteMissing("reason");
        call.reason = reason || undefined;
        addCall(cells, call);
      } else {
        const calls = number("calls", true), abandoned = number("abandonedCount", true);
        if (calls === null) { noteMissing("calls"); throw new Error("Missing received-call count."); }
        if (columns.abandonedCount && abandoned === null) { noteMissing("abandonedCount"); throw new Error("Missing mapped abandoned-call count."); }
        if (abandoned !== null && abandoned > calls) throw new Error("Abandoned calls exceed received calls.");
        const cellKey = JSON.stringify([date,hour]);
        if (cells.has(cellKey)) { report.duplicates++; throw new Error("Duplicate date-hour summary record."); }
        const averageWait = number("wait"), averageHandle = number("handle");
        const answered = abandoned === null ? null : calls-abandoned;
        if (columns.wait && averageWait === null) noteMissing("wait");
        if (columns.handle && averageHandle === null) noteMissing("handle");
        const cell: Cell = { date, hour, month: date.slice(0, 7), dayType, shift, calls, abandoned: abandoned ?? 0,
          answeredWait: {}, abandonedWait: {}, handle: {} };
        if (averageWait !== null) { cell.allWaitSum=averageWait*calls*(mapping.waitUnit === "minutes" ? 60 : 1); cell.allWaitCount=calls; }
        if (averageHandle !== null && answered !== null) { cell.handleSum=averageHandle*answered*(mapping.handleUnit === "minutes" ? 60 : 1); cell.handleCount=answered; }
        cells.set(cellKey,cell);
      }
      dateTypes.set(date,dayType);
      report.dateStart = report.dateStart === null || date < report.dateStart ? date : report.dateStart;
      report.dateEnd = report.dateEnd === null || date > report.dateEnd ? date : report.dateEnd;
      report.validRecords++;
    } catch (error) {
      report.rejectedRecords++;
      if (report.errors.length < 50) report.errors.push({ row: rowNumber, field, message: (error as Error).message });
    }
    if (index % 2000 === 0) progress(`Validating records and checking duplicates · ${(index+1).toLocaleString()} / ${rows.length.toLocaleString()} source rows`, 100*(index+1)/rows.length);
  }
  if (!report.totalRecords) report.errors.push({ row: 0, field: "Records", message: "The selected data area contains no records." });
  if (report.rejectedRecords || !report.totalRecords) { report.elapsedMs=performance.now()-start; report.warnings=[...warningSet]; return { report }; }
  progress(origin === "synthetic" ? "Checking fictional dataset coverage" : "Checking dataset coverage", null);
  const values = [...cells.values()];
  const expectedHours = (Date.parse(`${report.dateEnd}T00:00:00Z`)-Date.parse(`${report.dateStart}T00:00:00Z`))/86400000*24+24;
  if (values.length < expectedHours) warningSet.add(`${expectedHours-values.length} date-hours within the date range are unobserved. Missing hours remain unavailable.`);
  for (const [field,count] of Object.entries(report.missingFields)) {
    const treatment = ["dayType","shift","weekday","month"].includes(field)
      ? "Calendar and clock-hour rules supply the classification."
      : "Missing measurements are excluded.";
    warningSet.add(`${count} records have missing optional ${field} values. ${treatment}`);
  }
  if (mapping.grain === "hourly") warningSet.add("Hourly summaries provide weighted means where supported. Call-level wait distributions, medians, time standard deviations and reasons remain unavailable.");
  if (origin === "synthetic")
    warningSet.add("Fictional demo records for exploring dashboard calculations.");
  const info: DatasetInfo = { name: source.file.name, origin, grain: mapping.grain, loadedAt: new Date().toISOString(),
    fileBytes: source.file.size, records: report.totalRecords, dateStart: report.dateStart!, dateEnd: report.dateEnd!,
    observedHours: values.length, expectedHours, warnings: [...warningSet], capabilities: {
      abandonment: mapping.grain === "calls" || Boolean(columns.abandonedCount), answeredWait: mapping.grain === "calls" && Boolean(columns.wait),
      abandonedWait: mapping.grain === "calls" && Boolean(columns.wait), reasons: mapping.grain === "calls" && Boolean(columns.reason),
      handle: !columns.handle || (mapping.grain === "hourly" && !columns.abandonedCount) ? "unavailable" : mapping.grain === "hourly" ? "rounded-hourly" : "exact",
      allWait: !columns.wait ? "unavailable" : mapping.grain === "hourly" ? "rounded-hourly" : "exact" } };
  report.dimensions.push(...(info.capabilities.abandonment ? ["Abandonment"] : []),...(columns.wait ? ["Wait"] : []),...(info.capabilities.handle !== "unavailable" ? ["Handle"] : []),...(info.capabilities.reasons ? ["Call reason"] : []));
  const mappingEvidence = origin === "synthetic"
    ? "Built-in deterministic fictional 2024 records validated with the browser importer."
    : `${inspection.sheet}, header row ${inspection.headerRow}; user-reviewed ${mapping.grain} mapping; source civil dates/hours retained.`;
  const dataset: Dataset = { version: 1, cells: values, audit: { sourceFile: source.file.name, sourceSha256: await sha256(source.bytes),
    importedAt: info.loadedAt, recordCount: report.totalRecords, mappingEvidence,
    warnings: [...warningSet], datasetInfo: info } };
  report.passed=true; report.acceptedRecords=report.totalRecords; report.warnings=[...warningSet]; report.elapsedMs=performance.now()-start;
  progress("Calculating operational statistics and dashboard aggregations", null);
  const analytics = dashboardData(analyze(dataset));
  progress("Visualization results prepared", 100);
  return { report, dataset, analytics };
}
