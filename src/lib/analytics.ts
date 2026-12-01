import {
  SHIFTS,
  type Analytics,
  type Call,
  type Cell,
  type Dataset,
  type Filter,
  type Frequency,
  type Group,
  type Statistics,
  type Summary,
  type MeanDemand,
  type WeekdayHour,
  type ReasonGroup,
} from "./types";

export function addFrequency(freq: Frequency, value: number | null, count = 1) {
  if (value !== null) freq[String(value)] = (freq[String(value)] || 0) + count;
}
export function statistics(freq: Frequency): Statistics {
  const entries = Object.entries(freq)
    .map(([v, n]) => [Number(v), n])
    .sort((a, b) => a[0] - b[0]);
  const n = entries.reduce((s, [, c]) => s + c, 0);
  if (!n)
    return {
      n: 0,
      mean: null,
      median: null,
      min: null,
      max: null,
      stdDev: null,
    };
  const mean = entries.reduce((s, [v, c]) => s + v * c, 0) / n;
  let cumulative = 0,
    left = 0,
    right = 0;
  for (const [value, count] of entries) {
    const prev = cumulative;
    cumulative += count;
    if (prev <= Math.floor((n - 1) / 2) && cumulative > Math.floor((n - 1) / 2))
      left = value;
    if (prev <= Math.floor(n / 2) && cumulative > Math.floor(n / 2))
      right = value;
  }
  return {
    n,
    mean,
    median: (left + right) / 2,
    min: entries[0][0],
    max: entries.at(-1)![0],
    stdDev: Math.sqrt(
      entries.reduce((s, [v, c]) => s + c * (v - mean) ** 2, 0) / n,
    ),
  };
}
export function addCall(cells: Map<string, Cell>, call: Call) {
  const key = JSON.stringify([call.date, call.hour, call.dayType, call.shift]);
  let cell = cells.get(key);
  if (!cell) {
    cell = {
      date: call.date,
      month: call.month,
      hour: call.hour,
      dayType: call.dayType,
      shift: call.shift,
      calls: 0,
      abandoned: 0,
      answeredWait: {},
      abandonedWait: {},
      handle: {},
    };
    cells.set(key, cell);
  }
  cell.calls++;
  if (call.abandoned) cell.abandoned++;
  addFrequency(
    call.abandoned ? cell.abandonedWait : cell.answeredWait,
    call.waitSeconds,
  );
  if (!call.abandoned) addFrequency(cell.handle, call.handleSeconds);
  if (call.reason) {
    cell.reasons ??= Object.create(null) as Frequency;
    cell.reasons[call.reason] = (cell.reasons[call.reason] ?? 0) + 1;
  }
}

export function meanClockHours(cells: Cell[]): MeanDemand[] {
  return Array.from({ length: 24 }, (_, hour) => {
    const selected = cells.filter(cell => cell.hour === hour);
    const observations = new Set(selected.map(cell => cell.date)).size;
    const calls = selected.reduce((sum, cell) => sum + cell.calls, 0);
    return { label: String(hour), calls, observations, mean: observations ? calls / observations : null };
  });
}

export function weekdayHeatmap(cells: Cell[]): WeekdayHour[] {
  const weekdays = cells.map(cell => ({ cell, weekday: (new Date(`${cell.date}T00:00:00Z`).getUTCDay() + 6) % 7 }));
  return Array.from({ length: 7 }, (_, weekday) =>
    Array.from({ length: 24 }, (_, hour) => {
      const selected = weekdays.filter(row => row.weekday === weekday && row.cell.hour === hour);
      const dates = [...new Set(selected.map(row => row.cell.date))].sort();
      const calls = selected.reduce((sum, row) => sum + row.cell.calls, 0);
      return { weekday, hour, calls, observations: dates.length,
        mean: dates.length ? calls / dates.length : null,
        firstDate: dates[0] ?? null, lastDate: dates.at(-1) ?? null };
    }),
  ).flat();
}

function reasons(cells: Cell[], labels: string[]): ReasonGroup[] {
  const counts: Frequency = Object.create(null) as Frequency;
  for (const cell of cells)
    for (const [label, count] of Object.entries(cell.reasons ?? {}))
      counts[label] = (counts[label] ?? 0) + count;
  const measured = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return labels.map(label => ({ label, calls: counts[label] ?? 0,
    sharePct: measured ? 100 * (counts[label] ?? 0) / measured : null }));
}
function frequencies(
  cells: Cell[],
  field: "answeredWait" | "abandonedWait" | "handle",
) {
  const f: Frequency = {};
  for (const c of cells)
    for (const [v, n] of Object.entries(c[field]))
      addFrequency(f, Number(v), n);
  return f;
}
export function summarize(cells: Cell[]): Summary {
  const calls = cells.reduce((s, c) => s + c.calls, 0),
    abandoned = cells.reduce((s, c) => s + c.abandoned, 0);
  const handle = statistics(frequencies(cells, "handle"));
  if (cells.some(cell => cell.handleCount !== undefined)) {
    handle.n = cells.reduce((sum, cell) => sum + (cell.handleCount ?? 0), 0);
    handle.mean = handle.n ? cells.reduce((sum, cell) => sum + (cell.handleSum ?? 0), 0) / handle.n : null;
  }
  let allWaitSum = 0, allWaitCount = 0;
  for (const cell of cells) {
    if (cell.allWaitCount !== undefined) {
      allWaitSum += cell.allWaitSum ?? 0;
      allWaitCount += cell.allWaitCount;
    } else {
      for (const field of [cell.answeredWait, cell.abandonedWait])
        for (const [value, count] of Object.entries(field)) {
          allWaitSum += Number(value) * count;
          allWaitCount += count;
        }
    }
  }
  return {
    calls,
    abandoned,
    answered: calls - abandoned,
    abandonmentPct: calls ? (abandoned / calls) * 100 : null,
    answeredWait: statistics(frequencies(cells, "answeredWait")),
    abandonedWait: statistics(frequencies(cells, "abandonedWait")),
    handle,
    allCallWaitMean: allWaitCount ? allWaitSum / allWaitCount : null,
  };
}
export function filterCells(cells: Cell[], f: Filter) {
  return cells.filter(
    (c) =>
      (!f.month || c.month === f.month) &&
      (!f.dayType || c.dayType === f.dayType) &&
      (!f.shift || c.shift === f.shift),
  );
}
function grouped(
  cells: Cell[],
  labels: string[],
  field: "month" | "dayType" | "shift" | "hour",
): Group[] {
  return labels.map((label) => ({
    label,
    ...summarize(cells.filter((c) => String(c[field]) === label)),
  }));
}
export function analyze(
  dataset: Dataset | null,
  filters: Filter = {},
): Analytics {
  const all = dataset?.cells ?? [],
    cells = filterCells(all, filters);
  const dayTypes = [...new Set(all.map((c) => c.dayType))].sort();
  const months = [...new Set([...all].sort((a, b) => a.date.localeCompare(b.date)).map(cell => cell.month))];
  const periods = [
    ...new Set(cells.map((c) => JSON.stringify([c.month, c.dayType, c.shift]))),
  ]
    .map((key) => {
      const [month, dayType, shift] = JSON.parse(key) as string[];
      return {
        label: `${month} / ${dayType} / ${shift}`,
        month,
        dayType,
        shift,
        ...summarize(filterCells(cells, { month, dayType, shift })),
      };
    })
    .sort(
      (a, b) =>
        (b.abandonmentPct ?? 0) - (a.abandonmentPct ?? 0) || b.calls - a.calls,
    );
  const edges = [0, 30, 60, 120, 300, Infinity],
    labels = ["0–30 s", ">30–60 s", ">60–120 s", ">120–300 s", ">300 s"];
  const answered = frequencies(cells, "answeredWait"),
    abandoned = frequencies(cells, "abandonedWait");
  const bin = (f: Frequency, i: number) =>
    Object.entries(f).reduce(
      (s, [v, n]) =>
        s +
        ((i === 0 ? Number(v) >= 0 : Number(v) > edges[i]) &&
        Number(v) <= edges[i + 1]
          ? n
          : 0),
      0,
    );
  const volumes: Frequency = {};
  for (const cell of cells) addFrequency(volumes, cell.calls);
  const reasonLabels = [...new Set(all.flatMap(cell => Object.keys(cell.reasons ?? {})))].sort();
  const reasonItems = reasons(cells, reasonLabels);
  const demandGroups = [
    ...months.map(label => ({ dimension: "Month", label, selected: cells.filter(cell => cell.month === label) })),
    ...dayTypes.map(label => ({ dimension: "Day type", label, selected: cells.filter(cell => cell.dayType === label) })),
    ...SHIFTS.map(label => ({ dimension: "Shift", label, selected: cells.filter(cell => cell.shift === label) })),
  ].filter(group => group.selected.length);
  return {
    status: dataset ? "ready" : "missing",
    audit: dataset?.audit,
    filters,
    options: { months, dayTypes, shifts: [...SHIFTS] },
    total: summarize(cells),
    monthly: grouped(cells, months, "month"),
    dayTypes: grouped(cells, dayTypes, "dayType"),
    shifts: grouped(cells, [...SHIFTS], "shift"),
    hourly: grouped(
      cells,
      Array.from({ length: 24 }, (_, i) => String(i)),
      "hour",
    ),
    heatmap: months.flatMap((month) =>
      Array.from({ length: 24 }, (_, hour) => ({
        month,
        hour,
        calls: cells
          .filter((c) => c.month === month && c.hour === hour)
          .reduce((s, c) => s + c.calls, 0),
      })),
    ),
    periods,
    waitDistribution: labels.map((label, i) => ({
      label,
      answered: bin(answered, i),
      abandoned: bin(abandoned, i),
    })),
    hourlyVolume: statistics(volumes),
    meanClockHours: meanClockHours(cells),
    weekdayHeatmap: weekdayHeatmap(cells),
    demandIntensity: demandGroups.map(({ dimension, label, selected }) => {
      const calls = selected.reduce((sum, cell) => sum + cell.calls, 0);
      const observations = new Set(selected.map(cell => `${cell.date}/${cell.hour}`)).size;
      return { dimension, label, calls, observations, mean: calls / observations };
    }),
    demandPeaks: demandGroups.map(({ dimension, label, selected }) => {
      const peak = meanClockHours(selected).filter(row => row.observations)
        .sort((a, b) => b.mean! - a.mean! || Number(a.label) - Number(b.label))[0];
      return { dimension, label, hour: Number(peak.label), mean: peak.mean!, observations: peak.observations };
    }),
    callReasons: { measuredCalls: reasonItems.reduce((sum, item) => sum + item.calls, 0), items: reasonItems,
      monthly: months.map(label => ({ label, items: reasons(cells.filter(cell => cell.month === label), reasonLabels) })) },
  };
}
