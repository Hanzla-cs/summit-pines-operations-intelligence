import type { Analytics, DashboardAnalytics, Group } from "./types";

export function dashboardData(analytics: Analytics): DashboardAnalytics {
  const { status, message, audit, filters, options, total, monthly, dayTypes,
    shifts, hourly, heatmap, periods, waitDistribution, hourlyVolume,
    meanClockHours, weekdayHeatmap, demandIntensity, demandPeaks, callReasons } = analytics;
  const counts = ({ label, calls }: Group) => ({ label, calls });
  const mean = ({ mean }: { mean: number | null }) => ({ mean });
  const abandonmentAvailable = audit?.datasetInfo?.capabilities.abandonment !== false;
  return {
    status, message, audit, filters, options, heatmap, waitDistribution, hourlyVolume,
    meanClockHours, weekdayHeatmap, demandIntensity, demandPeaks, callReasons,
    total: {
      calls: total.calls, answered: abandonmentAvailable ? total.answered : null, abandoned: abandonmentAvailable ? total.abandoned : null,
      abandonmentPct: abandonmentAvailable ? total.abandonmentPct : null, answeredWait: total.answeredWait,
      abandonedWait: total.abandonedWait, handle: mean(total.handle),
      allCallWaitMean: total.allCallWaitMean,
    },
    monthly: monthly.map(group => ({
      ...counts(group), abandonmentPct: abandonmentAvailable ? group.abandonmentPct : null, answeredWait: mean(group.answeredWait), allCallWaitMean: group.allCallWaitMean,
    })),
    dayTypes: dayTypes.map(counts),
    shifts: shifts.map(counts),
    hourly: hourly.map(counts),
    periods: periods.map(group => ({
      ...counts(group), month: group.month, dayType: group.dayType, shift: group.shift,
      abandoned: abandonmentAvailable ? group.abandoned : null, abandonmentPct: abandonmentAvailable ? group.abandonmentPct : null,
      answeredWait: mean(group.answeredWait), handle: mean(group.handle),
      allCallWaitMean: group.allCallWaitMean,
    })),
  };
}
