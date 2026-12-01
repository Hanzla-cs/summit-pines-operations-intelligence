"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import type { Filter, WeekdayHour } from "@/lib/types";
import { heatmapObservationState } from "@/lib/heatmap-state";

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const format = (value: number, decimals = 0) => value.toLocaleString("en-US", { maximumFractionDigits: decimals });
const clock = (hour: number) => `${String(hour).padStart(2, "0")}:00`;
function scale(value: number, maximum: number) {
  const ratio = maximum ? value / maximum : 0;
  const start = [239, 246, 247], end = [15, 118, 110];
  const rgb = start.map((channel, index) => Math.round(channel + ratio * (end[index] - channel)));
  const linear = rgb.map(channel => {
    const normalized = channel / 255;
    return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  const luminance = linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  return { background: `rgb(${rgb.join(",")})`, color: luminance < 0.179 ? "#ffffff" : "#000000" };
}

export function DemandHeatmap({ cells, filters, dateRange }: { cells: WeekdayHour[]; filters: Filter; dateRange?: { start: string; end: string } }) {
  const [metric, setMetric] = useState<"mean" | "calls">("mean");
  const [inspected, setInspected] = useState(0);
  const [focusIndex, setFocusIndex] = useState(0);
  const container = useRef<HTMLDivElement>(null);
  const dates=cells.flatMap(cell => cell.firstDate && cell.lastDate ? [cell.firstDate,cell.lastDate] : []).sort();
  const range=dateRange ? `${dateRange.start} – ${dateRange.end}` : dates.length ? `${dates[0]} – ${dates.at(-1)}` : "No observed dates";
  const period = [range, filters.month ?? "All months", filters.dayType ?? "All day types", filters.shift ?? "All shifts"].join(" · ");
  const observed = cells.filter(cell => cell.observations > 0);
  const maximum = Math.max(0, ...observed.map(cell => cell[metric]!));
  const peaks = observed.filter(cell => cell[metric] === maximum);
  const active = cells[inspected];
  const description = (cell: WeekdayHour) => {
    const state = heatmapObservationState(cell, filters.shift);
    if (state === "outside-selected-shift")
      return `${WEEKDAYS[cell.weekday]} ${clock(cell.hour)}. Outside selected shift (${filters.shift}). This clock hour is excluded from the selected shift and is not a zero-demand observation. ${period}.`;
    if (state === "no-observations")
      return `${WEEKDAYS[cell.weekday]} ${clock(cell.hour)}. No observations in the filtered dataset; missing observations are not treated as zero calls. ${period}.`;
    return `${WEEKDAYS[cell.weekday]} ${clock(cell.hour)}. ${format(cell.mean!, 4)} mean calls per observed day-hour (total calls ÷ observed date-hours). ${format(cell.calls)} total calls. n=${cell.observations} observed date-hours. ${cell.firstDate} through ${cell.lastDate}. ${period}.`;
  };
  const stateLabel = (cell: WeekdayHour) => {
    const state = heatmapObservationState(cell, filters.shift);
    return state === "observed" ? "Observed" : state === "outside-selected-shift" ? "Outside selected shift" : "No observations";
  };

  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const rowStart = Math.floor(index / 24) * 24;
    const destination: Record<string, number> = {
      ArrowLeft: Math.max(0, index - 1), ArrowRight: Math.min(167, index + 1),
      ArrowUp: Math.max(0, index - 24), ArrowDown: Math.min(167, index + 24),
      Home: event.ctrlKey ? 0 : rowStart, End: event.ctrlKey ? 167 : rowStart + 23,
    };
    if (destination[event.key] === undefined) return;
    event.preventDefault();
    const next = destination[event.key];
    setFocusIndex(next);
    const target = container.current?.querySelector<HTMLButtonElement>(`button[data-cell="${next}"]`);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  if (cells.length !== 168) return <p className="table-note">Weekday/hour aggregates are unavailable in this snapshot.</p>;
  return <div className="weekday-demand">
    <div className="heatmap-controls">
      <label>Heatmap metric <select aria-label="Heatmap metric" value={metric} onChange={event => setMetric(event.target.value as "mean" | "calls")}>
        <option value="mean">Average calls per observed day-hour</option>
        <option value="calls">Total received calls</option>
      </select></label>
      <p>{period}</p>
    </div>
    <p className="heatmap-peak" aria-live="polite">{observed.length
      ? `Busiest ${metric === "mean" ? "mean demand" : "total volume"} · ${peaks.slice(0, 3).map(cell => `${WEEKDAYS[cell.weekday]} ${clock(cell.hour)} (n=${cell.observations})`).join(", ")} · ${format(maximum)} ${metric === "mean" ? "rounded calls per observed day-hour" : "calls"}${peaks.length > 3 ? ` · ${peaks.length} tied cells` : ""}`
      : "No observed day-hours match these filters."}</p>
    <p className="heatmap-definition">{metric === "mean" ? "Mean = total calls ÷ observed date-hours; n is the observed date-hour count." : "Total = received calls across observed date-hours; n shows observed date-hours, not call volume."}</p>
    <div className="weekday-grid-scroll" ref={container}>
      <table className="weekday-grid" aria-label="Average and total call demand by weekday and clock hour">
        <thead><tr><th scope="col">Weekday</th>{Array.from({ length: 24 }, (_, hour) => <th scope="col" key={hour}>{String(hour).padStart(2, "0")}</th>)}</tr></thead>
        <tbody>{WEEKDAYS.map((day, weekday) => <tr key={day}><th scope="row">{day}</th>
          {cells.filter(cell => cell.weekday === weekday).map(cell => {
            const index = weekday * 24 + cell.hour;
            const peak = cell.observations > 0 && cell[metric] === maximum;
            const state = heatmapObservationState(cell, filters.shift);
            const classes = [state === "no-observations" ? "no-observation" : "", state === "outside-selected-shift" ? "outside-selected-shift" : "", peak ? "peak-cell" : ""].filter(Boolean).join(" ");
            return <td key={cell.hour}><button data-cell={index} data-calls={cell.calls} data-observations={cell.observations} data-mean={cell.mean ?? ""} data-first-date={cell.firstDate ?? ""} data-last-date={cell.lastDate ?? ""} tabIndex={focusIndex === index ? 0 : -1}
              className={classes} data-state={state}
              style={cell.observations ? scale(cell[metric]!, maximum) : undefined}
              aria-label={description(cell)} aria-describedby="heatmap-inspection"
              title={description(cell)}
              onFocus={() => { setInspected(index); setFocusIndex(index); }}
              onMouseEnter={() => setInspected(index)} onClick={() => setInspected(index)}
              onKeyDown={event => move(event, index)}>
              {cell.observations ? format(cell[metric]!, metric === "mean" ? 1 : 0) : "—"}
            </button></td>;
          })}</tr>)}</tbody>
      </table>
    </div>
    <div className="weekday-legend"><span>0 {metric === "mean" ? "mean calls" : "calls"}</span><i /><span>{format(maximum)}</span><span className="no-observation-key">— No observations</span>{filters.shift && <span className="outside-shift-key">▧ Outside selected shift</span>}</div>
    <p className="heatmap-instructions">Focus a cell and use arrow keys to inspect adjacent hours or weekdays. Home and End move within a row. Scroll horizontally to inspect all 24 hours.</p>
    <div id="heatmap-inspection" className="heatmap-inspection" role="tooltip" aria-live="polite">{active ? description(active) : "Select a cell to inspect its values."}</div>
    <details className="heatmap-data-table"><summary>View weekday/hour data table</summary>
      <div className="table-scroll"><table aria-label="Weekday and hour demand data"><thead><tr><th>Weekday</th><th>Hour</th><th>Total calls</th><th>Observed date-hours (n)</th><th>Mean calls</th><th>Observation state</th><th>Observed date range</th></tr></thead>
        <tbody>{cells.map(cell => <tr key={`${cell.weekday}-${cell.hour}`}><th scope="row">{WEEKDAYS[cell.weekday]}</th><td>{clock(cell.hour)}</td><td>{cell.observations ? format(cell.calls) : "—"}</td><td>{cell.observations}</td><td>{cell.mean === null ? "—" : format(cell.mean, 4)}</td><td>{stateLabel(cell)}</td><td>{cell.observations ? `${cell.firstDate} – ${cell.lastDate}` : "—"}</td></tr>)}</tbody>
      </table></div>
    </details>
  </div>;
}
