import { SHIFT_HOURS, type Shift, type WeekdayHour } from "./types";

export function heatmapObservationState(cell: WeekdayHour, selectedShift?: string) {
  if (cell.observations > 0) return "observed" as const;
  if (selectedShift && Object.hasOwn(SHIFT_HOURS, selectedShift) && !SHIFT_HOURS[selectedShift as Shift].includes(cell.hour))
    return "outside-selected-shift" as const;
  return "no-observations" as const;
}
