export const SHIFTS = ["Day", "Evening", "Midnight"] as const;
export type Shift = (typeof SHIFTS)[number];
export const SHIFT_HOURS: Record<Shift, readonly number[]> = {
  Day: [8, 9, 10, 11, 12, 13, 14, 15],
  Evening: [16, 17, 18, 19, 20, 21, 22, 23],
  Midnight: [0, 1, 2, 3, 4, 5, 6, 7],
};

export function shiftForHour(hour: number): Shift {
  return SHIFTS.find(shift => SHIFT_HOURS[shift].includes(hour))!;
}

export type Frequency = Record<string, number>;
export interface Call {
  date: string;
  month: string;
  hour: number;
  dayType: string;
  shift: Shift;
  abandoned: boolean;
  waitSeconds: number | null;
  handleSeconds: number | null;
  reason?: string;
}
export interface Cell {
  date: string;
  month: string;
  hour: number;
  dayType: string;
  shift: Shift;
  calls: number;
  abandoned: number;
  answeredWait: Frequency;
  abandonedWait: Frequency;
  handle: Frequency;
  reasons?: Frequency;
  handleSum?: number;
  handleCount?: number;
  allWaitSum?: number;
  allWaitCount?: number;
}
export interface Statistics {
  n: number;
  mean: number | null;
  median: number | null;
  min: number | null;
  max: number | null;
  stdDev: number | null;
}
export interface Summary {
  calls: number;
  abandoned: number;
  answered: number;
  abandonmentPct: number | null;
  answeredWait: Statistics;
  abandonedWait: Statistics;
  handle: Statistics;
  allCallWaitMean?: number | null;
}
export interface Filter {
  month?: string;
  dayType?: string;
  shift?: string;
}
export interface ImportConfig {
  reviewed: boolean;
  mappingEvidence: string;
  columns: {
    date: string;
    hour: string;
    dayType: string;
    shift: string;
    status: string;
    wait: string;
    handle: string;
    id?: string;
    reason?: string;
  };
  dateFormat: "YYYY-MM-DD" | "MM/DD/YYYY";
  waitUnit: "seconds" | "minutes";
  handleUnit: "seconds" | "minutes";
  answeredValues: string[];
  abandonedValues: string[];
  dayTypeMap: Record<string, string>;
  shiftMap: Record<string, Shift>;
  shiftHours: Record<Shift, readonly number[]>;
  weekdayDayTypes?: Record<string, string[]>;
}
export interface Audit {
  sourceFile: string;
  sourceSha256: string;
  importedAt: string;
  recordCount: number;
  mappingEvidence: string;
  warnings: string[];
  datasetInfo?: DatasetInfo;
}
export interface DatasetInfo {
  name: string;
  origin: "upload" | "synthetic";
  grain: "calls" | "hourly";
  loadedAt: string;
  dateStart: string;
  dateEnd: string;
  fileBytes: number;
  records: number;
  capabilities: {
    abandonment: boolean;
    answeredWait: boolean;
    abandonedWait: boolean;
    handle: "exact" | "rounded-hourly" | "unavailable";
    allWait: "exact" | "rounded-hourly" | "unavailable";
    reasons: boolean;
  };
  observedHours: number;
  expectedHours: number;
  warnings: string[];
}
export interface Dataset {
  version: 1;
  audit: Audit;
  cells: Cell[];
}
export interface Group extends Summary {
  label: string;
}
export interface Analytics {
  status: "missing" | "ready" | "error";
  message?: string;
  audit?: Audit;
  filters: Filter;
  options: { months: string[]; dayTypes: string[]; shifts: string[] };
  total: Summary;
  monthly: Group[];
  dayTypes: Group[];
  shifts: Group[];
  hourly: Group[];
  heatmap: { month: string; hour: number; calls: number }[];
  periods: (Group & { month: string; dayType: string; shift: string })[];
  waitDistribution: { label: string; answered: number; abandoned: number }[];
  hourlyVolume: Statistics;
  meanClockHours?: MeanDemand[];
  weekdayHeatmap?: WeekdayHour[];
  demandIntensity?: { dimension: string; label: string; calls: number; observations: number; mean: number }[];
  demandPeaks?: { dimension: string; label: string; hour: number; mean: number; observations: number }[];
  callReasons?: {
    measuredCalls: number;
    items: ReasonGroup[];
    monthly: { label: string; items: ReasonGroup[] }[];
  };
}
export interface MeanDemand {
  label: string;
  calls: number;
  observations: number;
  mean: number | null;
}
export interface WeekdayHour {
  weekday: number;
  hour: number;
  calls: number;
  observations: number;
  mean: number | null;
  firstDate: string | null;
  lastDate: string | null;
}
export interface ReasonGroup {
  label: string;
  calls: number;
  sharePct: number | null;
}
type CountGroup = Pick<Group, "label" | "calls">;
type Mean = Pick<Statistics, "mean">;
export type DashboardAnalytics = Omit<Analytics, "total" | "monthly" | "dayTypes" | "shifts" | "hourly" | "periods"> & {
  total: Omit<Summary, "handle" | "abandoned" | "answered"> & { handle: Mean; abandoned: number | null; answered: number | null };
  monthly: (CountGroup & { abandonmentPct: number | null; answeredWait: Mean; allCallWaitMean?: number | null })[];
  dayTypes: CountGroup[];
  shifts: CountGroup[];
  hourly: CountGroup[];
  periods: (CountGroup & Pick<Summary, "abandonmentPct"> & {
    abandoned: number | null;
    month: string;
    dayType: string;
    shift: string;
    answeredWait: Mean;
    handle: Mean;
    allCallWaitMean?: number | null;
  })[];
};
export interface AIEntry {
  id: string;
  date: string;
  tool: string;
  purpose: string;
  generated: string;
  disposition: string;
  humanVerification: string;
  kept?: string;
  changed?: string;
  evidence?: string;
}
