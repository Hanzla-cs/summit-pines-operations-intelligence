"use client";

import { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Clock3,
  Database,
  FileCheck2,
  FileClock,
  Headphones,
  Info,
  LayoutDashboard,
  Menu,
  Phone,
  PhoneMissed,
  ShieldAlert,
  SlidersHorizontal,
  Trees,
  Users,
  X,
} from "lucide-react";
import type { DashboardAnalytics as Analytics, Filter } from "@/lib/types";
import { Panel } from "./panel";
import { AILog } from "./ai-use-log";
import { IllustrativePlanning } from "./illustrative-planning";
import { DemandHeatmap } from "./demand-heatmap";
import { DataImport, DatasetDetails, SampleDatasetDownload } from "./data-import";
import { AnalysisProgress } from "./analysis-progress";
import { useDataset } from "@/lib/use-dataset";

const nav = [
  { id: "overview", label: "Executive Overview", icon: LayoutDashboard },
  { id: "demand", label: "Demand Analysis", icon: BarChart3 },
  { id: "staffing", label: "Staffing Optimization", icon: Users },
  { id: "scenarios", label: "Scenarios & Costs", icon: SlidersHorizontal },
  { id: "service", label: "Service Performance", icon: Activity },
  { id: "options", label: "Options & Impact", icon: SlidersHorizontal },
  { id: "recommendations", label: "Recommendations", icon: FileCheck2 },
  { id: "ai-log", label: "AI Use Log", icon: BookOpen },
];
const num = (v: number | null | undefined, d = 0) =>
  v == null
    ? "—"
    : v.toLocaleString("en-US", {
        maximumFractionDigits: d,
        minimumFractionDigits: d,
      });
const tooltip = {
  backgroundColor: "#10283e",
  border: "1px solid #36556b",
  borderRadius: 10,
  color: "#e5edf6",
  fontSize: 12,
};
const axes = {
  stroke: "#9bb5ca",
  fontSize: 11,
  tickLine: false,
  axisLine: false,
};

function Empty({
  missing = true,
  measurements = false,
}: {
  missing?: boolean;
  measurements?: boolean;
}) {
  return (
    <div className="empty-chart">
      <div className="empty-icon">
        <BarChart3 size={23} />
      </div>
      <strong>
        {missing
          ? "Awaiting source data"
          : measurements
            ? "No measured waits"
            : "No matching calls"}
      </strong>
      <span>
        {missing
          ? "Charts appear after the validated CSV import."
          : measurements
            ? "Call records exist, but wait measurements are missing."
            : "Choose a different combination of filters."}
      </span>
    </div>
  );
}
function Metric({
  label,
  value,
  note,
  icon: Icon,
  tone = "cyan",
}: {
  label: string;
  value: string;
  note: string;
  icon: typeof Phone;
  tone?: string;
}) {
  return (
    <article className="metric">
      <div className="metric-top">
        <span>{label}</span>
        <span className={`metric-icon ${tone}`}>
          <Icon size={18} />
        </span>
      </div>
      <strong>{value}</strong>
      <p>{note}</p>
    </article>
  );
}
function Plot({
  data,
  field,
  unit = "",
  color = "#0f766e",
  kind = "bar",
  second,
  secondName,
}: {
  data: Record<string, unknown>[];
  field: string;
  unit?: string;
  color?: string;
  kind?: "bar" | "line" | "area";
  second?: string;
  secondName?: string;
}) {
  const Chart =
    kind === "line" ? LineChart : kind === "area" ? AreaChart : BarChart;
  return (
    <div className="plot">
      <ResponsiveContainer width="100%" height="100%">
        <Chart data={data} margin={{ top: 15, right: 20, bottom: 5, left: 0 }}>
          <CartesianGrid
            stroke="#dbe3eb"
            strokeDasharray="3 5"
            vertical={false}
          />
          <XAxis dataKey="label" {...axes} tickMargin={10} />
          <YAxis
            {...axes}
            allowDecimals={Boolean(unit) || field === "mean"}
            width={50}
            tickFormatter={(v) =>
              `${num(Number(v), Number(v) % 1 ? 1 : 0)}${unit}`
            }
          />
          <Tooltip
            contentStyle={tooltip}
            labelStyle={{ color: "#334155" }}
            formatter={(value, name) => [
              `${num(Number(value), field === "mean" ? 2 : unit ? 1 : 0)}${unit}`,
              name,
            ]}
            cursor={{ fill: "#0f766e0a", stroke: "#94a3b8" }}
          />
          {second && <Legend wrapperStyle={{ fontSize: 11, paddingTop: 12 }} />}
          {kind === "line" ? (
            <Line
              name={unit === " s" ? "Answered-call wait" : field === "mean" ? "Mean calls per observed hour" : "Abandonment"}
              dataKey={field}
              stroke={color}
              strokeWidth={3}
              dot={{ r: 4 }}
              isAnimationActive={false}
            />
          ) : kind === "area" ? (
            <Area
              name="Calls"
              dataKey={field}
              stroke={color}
              fill={color}
              fillOpacity={0.13}
              strokeWidth={2}
              isAnimationActive={false}
            />
          ) : (
            <Bar
              name={
                second
                  ? "Answered calls"
                  : field === "abandonmentPct"
                    ? "Abandonment"
                    : field === "mean" ? "Mean calls per observed hour" : "Calls"
              }
              dataKey={field}
              fill={color}
              radius={[5, 5, 0, 0]}
              maxBarSize={64}
              isAnimationActive={false}
            />
          )}
          {second && (
            <Bar
              dataKey={second}
              name={secondName}
              fill="#b4233d"
              radius={[5, 5, 0, 0]}
              isAnimationActive={false}
            />
          )}
        </Chart>
      </ResponsiveContainer>
    </div>
  );
}

export default function Dashboard() {
  const [active, setActive] = useState("overview"),
    [menu, setMenu] = useState(false),
    [filters, setFilters] = useState<Filter>({});
  const filtered = active === "demand" || active === "service";
  const dataset = useDataset(filters, filtered, () => {
    setFilters({}); setActive("overview"); location.hash = "overview";
    requestAnimationFrame(() => window.scrollTo(0, 0));
  });
  const { data, busy, error } = dataset;
  const info = data.audit?.datasetInfo;
  useEffect(() => {
    const sync = () => {
      const id = location.hash.slice(1);
      if (nav.some((n) => n.id === id)) setActive(id);
      else if (!id) setActive("overview");
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const ready = dataset.active && data.status === "ready",
    has = ready && data.hourlyVolume.n > 0,
    current = nav.find((n) => n.id === active)!;
  const navigate = (id: string) => {
    setActive(id);
    setMenu(false);
    window.scrollTo(0, 0);
  };
  return (
    <div className={`app-shell approved-shell ${active === "overview" ? "approved-overview" : ""}`}>
      <AnalysisProgress state={dataset.analysisModal} progress={dataset.progress} report={dataset.report} error={dataset.importError} cancel={dataset.cancelImport} dismiss={dataset.dismissAnalysis} />
      <div className="approved-header">
        <a href="#overview" onClick={() => navigate("overview")}><img src="/summit-pines-wordmark.svg" alt="Summit Pines" /></a>
        <div className="approved-title"><strong>Holiday Operations Intelligence</strong><span>Call center analytics &amp; planning</span></div>
        <span className="challenge-badge">Academic prototype</span>
        <span className="header-ridge" aria-hidden="true" />
      </div>
      <a className="skip-link" href="#main">
        Skip to dashboard
      </a>
      {menu && (
        <button
          aria-label="Close navigation"
          className="scrim"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className={`sidebar ${menu ? "is-open" : ""}`}>
        <a
          href="#overview"
          className="brand"
          onClick={() => navigate("overview")}
        >
          <span className="brand-mark">
            <Trees size={27} />
          </span>
          <span>
            SUMMIT PINES
          </span>
        </a>
        <button
          className="mobile-close"
          aria-label="Close navigation"
          onClick={() => setMenu(false)}
        >
          <X />
        </button>
        <div className="workspace-label">OPERATIONS WORKSPACE</div>
        <nav aria-label="Main navigation">
          {nav.map(({ id, label, icon: Icon }, i) => (
            <a
              key={id}
              href={`#${id}`}
              aria-label={label}
              onClick={() => navigate(id)}
              aria-current={id === active ? "page" : undefined}
              className={id === active ? "active" : ""}
            >
              <Icon size={18} />
              <span>{({ overview: "Overview", staffing: "Staffing Plan", scenarios: "Scenarios & Cost", service: "Wait Time Analysis" } as Record<string, string>)[id] ?? label}</span>
              {i >= 3 && i <= 5 ? (
                <span className="nav-dot" title="Illustrative planning" aria-hidden="true" />
              ) : id === active ? (
                <ChevronRight size={15} />
              ) : null}
            </a>
          ))}
        </nav>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-title">
            <button
              className="menu-button"
              aria-label="Open navigation"
              onClick={() => setMenu(true)}
            >
              <Menu />
            </button>
            <span>Holiday Operations Intelligence</span>
            <span className="phase-label">MVP</span>
          </div>
          <div className="local-badge">
            <span />
            Evidence-backed MVP
          </div>
        </header>
        <main id="main">
          {dataset.active && <section className="dataset-toolbar" aria-label="Active dataset">
            <div><strong>{info?.name ?? data.audit?.sourceFile}</strong>{info?.origin === "synthetic" && <p role="status">Synthetic demo · fictional records</p>}<p>{info?.dateStart} – {info?.dateEnd} · {info?.grain === "hourly" ? "Hourly summaries" : "Call records"} · Session only</p></div>
            <button onClick={dataset.openImport}>Change Dataset / Import New File</button>
            <button onClick={dataset.clear}>Clear dataset</button>
            <SampleDatasetDownload />
          </section>}
          {active !== "ai-log" && ((dataset.active && dataset.importOpen) || (["overview", "demand", "service"].includes(active) && !dataset.active)) ? <DataImport active={dataset.active} inspection={dataset.inspection} report={dataset.report} phase={dataset.phase} progress={dataset.progress} error={dataset.importError}
            selectFile={dataset.selectFile} preview={dataset.preview} validate={dataset.validate} loadSynthetic={dataset.loadSynthetic} cancel={dataset.cancelImport} /> : <>
          {active === "overview" && <div className="approved-toolbar">
            <span className="period-caption">Dataset period · {info?.dateStart} – {info?.dateEnd}</span>
            <label>Day Type <select aria-label="Overview day type" disabled={!ready} value={filters.dayType ?? ""} onChange={e => { setFilters({...filters, dayType: e.target.value || undefined}); navigate("demand"); location.hash = "demand"; }}><option value="">All Day Types</option>{data.options.dayTypes.map(day => <option key={day}>{day}</option>)}</select></label>
            <label>Shift <select aria-label="Overview shift" disabled={!ready} value={filters.shift ?? ""} onChange={e => { setFilters({...filters, shift: e.target.value || undefined}); navigate("demand"); location.hash = "demand"; }}><option value="">All Shifts</option>{data.options.shifts.map(shift => <option key={shift}>{shift}</option>)}</select></label>
          </div>}
          <div className="breadcrumb">
            WORKSPACE <ChevronRight size={12} /> <span>{current.label}</span>
          </div>
          <div className="page-heading">
            <div>
              <h1>{current.label}</h1>
              <p>
                {active === "overview"
                  ? "Call Center Staffing & Performance Optimization"
                  : active === "demand"
                    ? "Understand when customers need your team."
                    : active === "service"
                      ? "Examine observed waits and abandonment across the holiday season."
                      : active === "ai-log"
                        ? "Document assistance, team decisions, and human verification."
                        : "Explore an illustrative planning example."}
              </p>
            </div>
            <div className="period-badge">
              <CalendarDays size={16} />
              <span>
                {info ? `${info.dateStart} – ${info.dateEnd}` : "No active dataset"}<small>Observed dataset period</small>
              </span>
            </div>
          </div>
          {["overview", "demand", "service"].includes(active) && (
            <>
              <div
                className={`evidence-banner ${ready ? "verified" : ""}`}
              >
                <Database size={20} />
                <div>
                  <strong>
                    {data.status === "error"
                      ? "Dataset needs attention"
                      : ready
                        ? info?.origin === "synthetic"
                          ? "Synthetic demo loaded — fictional data"
                          : "Imported dataset validated"
                        : "No active dataset"}
                  </strong>
                  <p>
                    {ready
                      ? `${num(data.audit?.recordCount)} source records • ${data.audit?.sourceFile} • Loaded ${new Date(info?.loadedAt ?? data.audit!.importedAt).toLocaleDateString("en-US")}. Staffing compliance requires separate validation.`
                      : "Load the fictional demo or import a dataset to begin."}
                  </p>
                </div>
                <button
                  onClick={dataset.refresh}
                  disabled={busy}
                >
                  {busy ? "Checking…" : "Refresh data"}
                  <ArrowRight size={15} />
                </button>
              </div>
              {info && <DatasetDetails info={info} report={dataset.activeReport} />}
              {filtered && (
                <div className="filterbar">
                  <div className="filter-title">
                    <SlidersHorizontal size={17} />
                    Explore demand
                  </div>
                  {(
                    [
                      ["month", "Month", data.options.months],
                      ["dayType", "Day type", data.options.dayTypes],
                      ["shift", "Shift", data.options.shifts],
                    ] as const
                  ).map(([key, label, options]) => (
                    <label key={key}>
                      {label}
                      <select
                        value={filters[key] ?? ""}
                        disabled={!ready}
                        onChange={(e) =>
                          setFilters({
                            ...filters,
                            [key]: e.target.value || undefined,
                          })
                        }
                      >
                        <option value="">All {label.toLowerCase()}s</option>
                        {options.map((o) => (
                          <option key={o}>{o}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                  <button
                    className="text-button"
                    onClick={() => setFilters({})}
                    disabled={!Object.values(filters).some(Boolean)}
                  >
                    Reset filters
                  </button>
                </div>
              )}
              <div aria-live="polite">
                {error && (
                  <div className="error-banner">
                    {error}{" "}
                    <button onClick={dataset.refresh}>
                      Retry
                    </button>
                  </div>
                )}
              </div>
              <div
                className={`analytics-body ${busy || error ? "refreshing" : ""}`}
                aria-busy={busy}
              >
                {active === "overview" && (
                  <Overview
                    data={data}
                    has={has}
                    ready={ready}
                    onDemand={() => navigate("demand")}
                  />
                )}
                {active === "demand" && (
                  <Demand data={data} has={has} ready={ready} />
                )}
                {active === "service" && (
                  <Service data={data} has={has} ready={ready} />
                )}
              </div>
            </>
          )}
          {["staffing", "scenarios", "recommendations", "options"].includes(active) && (
            <IllustrativePlanning active={active} />
          )}
          {active === "ai-log" && <AILog />}
          </>}
          <footer>
            <span>
              SUMMIT PINES <span className="footer-divider">/</span> Holiday
              Operations Intelligence
            </span>
            <span>Call analytics · browser-local data.</span>
          </footer>
        </main>
      </div>
    </div>
  );
}

function Overview({ data, has, ready, onDemand }: { data: Analytics; has: boolean; ready: boolean; onDemand: () => void }) {
  const monthly = data.monthly as unknown as Record<string, unknown>[];
  const info=data.audit?.datasetInfo;
  const outcomeWait=info?.capabilities.answeredWait !== false;
  return <div className="approved-dashboard">
    <div className="kpi-grid approved-kpis">
      <Metric label="Total Calls" value={ready ? num(data.total.calls) : "—"} note="Received calls in the active dataset" icon={Phone} />
      <Metric label="Answered Calls" value={ready ? num(data.total.answered) : "—"} note="Observed answered population" icon={Headphones} />
      <Metric label="Avg. Handle Time" value={has && data.total.handle.mean !== null ? `${num(data.total.handle.mean, 1)} s` : "—"} note={info?.capabilities.handle === "rounded-hourly" ? "Weighted rounded hourly means" : "Measured answered calls"} icon={Clock3} />
      <Metric label="Abandoned Calls" value={ready ? num(data.total.abandoned) : "—"} note="Observed historical outcomes" icon={PhoneMissed} tone="rose" />
      <Metric label="Abandonment Rate" value={data.total.abandonmentPct !== null ? `${num(data.total.abandonmentPct, 2)}%` : "—"} note="Weighted · abandoned / received" icon={PhoneMissed} tone="rose" />
      <Metric label={outcomeWait ? "Answered-call Wait" : "All-call Mean Wait"} value={(outcomeWait ? data.total.answeredWait.mean : data.total.allCallWaitMean) != null ? `${num(outcomeWait ? data.total.answeredWait.mean : data.total.allCallWaitMean, 1)} s` : "—"} note={outcomeWait ? "Mean wait among measured answered calls" : "Weighted hourly averages · when available"} icon={FileClock} />
    </div>
    <div className="approved-workspace historical-only">
      <div className="approved-charts">
        <Panel title="Call Volume by Month">{has ? <Plot data={monthly} field="calls" color="#25c6d2" /> : <Empty missing={!ready} />}</Panel>
        <Panel title={outcomeWait ? "Answered Wait by Month" : "All-call Wait by Month"}>{has && (outcomeWait ? data.total.answeredWait.n : data.total.allCallWaitMean != null) ? <Plot data={data.monthly.map(month => ({label: month.label, wait: outcomeWait ? month.answeredWait.mean : month.allCallWaitMean}))} field="wait" kind="line" color="#c193ef" unit=" s" /> : <Empty missing={!ready} measurements={has} />}</Panel>
        <Panel title="Abandonment Rate by Month">{has && data.total.abandonmentPct !== null ? <Plot data={monthly} field="abandonmentPct" unit="%" color="#f3778e" /> : <p className="table-note">Abandoned-call counts are unavailable in this dataset.</p>}</Panel>
      </div>
    </div>
    <Panel title="Busiest-hour demand heatmap" subtitle="Monday–Sunday, all 24 hours · active dataset observations">
      {ready ? <DemandHeatmap cells={data.weekdayHeatmap ?? []} filters={{}} dateRange={info && {start:info.dateStart,end:info.dateEnd}} /> : <Empty />}
      <p className="table-note"><a href="#demand" onClick={onDemand}>Filter this heatmap in Demand Analysis <ArrowRight size={14} /></a></p>
    </Panel>
    <details className="approved-evidence"><summary>Dataset evidence &amp; source register</summary><div className="approved-detail-grid"><Panel title="Call distribution by shift" subtitle="Received calls · portfolio shift windows">{has ? <Plot data={data.shifts as unknown as Record<string, unknown>[]} field="calls" /> : <Empty missing={!ready} />}</Panel><div><p>Staffing results require separate validation with the relevant model.</p><a href="#demand" onClick={onDemand}>Explore demand analysis <ArrowRight size={14} /></a><Evidence data={data} /></div></div></details>
  </div>;
}

function Demand({
  data,
  has,
  ready,
}: {
  data: Analytics;
  has: boolean;
  ready: boolean;
}) {
  const stats = data.hourlyVolume;
  const scope = [data.filters.month, data.filters.dayType, data.filters.shift].filter(Boolean).join(" · ") || "All months · all day types · all shifts";
  const abandonmentRate = data.total.abandonmentPct;
  const rateLabel = data.filters.dayType === "Peak" ? "Peak abandonment rate" : "Weighted abandonment rate";
  return (
    <>
      <div className="kpi-grid">
        <Metric
          label="Calls in selection"
          value={ready ? num(data.total.calls) : "—"}
          note="All charts use the selected filters"
          icon={Phone}
        />
        <Metric
          label="Mean hourly volume"
          value={num(stats.mean, 1)}
          note="Calls per populated date-hour"
          icon={BarChart3}
        />
        <Metric
          label="Median hourly volume"
          value={num(stats.median, 1)}
          note="Calls per populated date-hour"
          icon={Activity}
        />
        <Metric
          label="Hourly standard deviation"
          value={num(stats.stdDev, 1)}
          note="Population σ · populated date-hours"
          icon={SlidersHorizontal}
        />
      </div>
      <section className="demand-insight-banner" role="note" aria-label="Demand analysis business insight" data-testid="demand-insight">
        <div className="demand-insight-copy">
          <span className="demand-insight-eyebrow">Current selection</span>
          <p>{`${scope}: ${num(data.total.calls)} calls received and ${data.total.abandoned === null ? "abandonment count unavailable" : `${num(data.total.abandoned)} abandoned`}. Figures reflect the active filters.`}</p>
        </div>
        <div className="demand-insight-rate" aria-label={`${rateLabel}: ${abandonmentRate === null ? "unavailable" : `${num(abandonmentRate, 2)} percent`}`}>
          <strong>{abandonmentRate === null ? "—" : `${num(abandonmentRate, 2)}%`}</strong>
          <span>{rateLabel}</span>
        </div>
      </section>
      <Panel title="Busiest-hour demand heatmap" subtitle="Monday–Sunday × 24 clock hours · matching month, day-type and shift filters">
        {ready ? <DemandHeatmap cells={data.weekdayHeatmap ?? []} filters={data.filters} dateRange={data.audit?.datasetInfo && {start:data.audit.datasetInfo.dateStart,end:data.audit.datasetInfo.dateEnd}} /> : <Empty />}
      </Panel>
      <div className="chart-grid">
        <Panel
          title="Call volume by month"
          subtitle="Total calls in the current selection"
        >
          {has ? (
            <Plot
              data={data.monthly as unknown as Record<string, unknown>[]}
              field="calls"
            />
          ) : (
            <Empty missing={!ready} />
          )}
        </Panel>
        <Panel
          title="Demand by day type"
          subtitle="Total received calls · not normalized by number of days"
        >
          {has ? (
            <Plot
              data={data.dayTypes as unknown as Record<string, unknown>[]}
              field="calls"
              color="#2563a6"
            />
          ) : (
            <Empty missing={!ready} />
          )}
        </Panel>
      </div>
      <Panel
        title="Hour-of-day demand"
        subtitle="Total calls across all selected dates · local source hour (00–23)"
      >
        {has ? (
          <Plot
            data={data.hourly.map((g) => ({
              ...g,
              label: g.label.padStart(2, "0"),
            }))}
            field="calls"
            kind="area"
          />
        ) : (
          <Empty missing={!ready} />
        )}
      </Panel>
      <div className="chart-grid">
        <Panel title="Mean clock-hour demand" subtitle="Received calls / observed dates at each clock hour">
          {has && data.meanClockHours ? <Plot data={data.meanClockHours.map(row => ({ ...row, label: row.label.padStart(2, "0") }))} field="mean" kind="line" /> : <Empty missing={!ready} />}
        </Panel>
        <Panel title="Shift demand intensity" subtitle="Mean received calls per observed date-hour">
          {has && data.demandIntensity ? <Plot data={data.demandIntensity.filter(row => row.dimension === "Shift")} field="mean" color="#2563a6" /> : <Empty missing={!ready} />}
        </Panel>
        <Panel title="Day-type demand intensity" subtitle="Mean received calls per observed date-hour · unequal day counts accounted for">
          {has && data.demandIntensity ? <Plot data={data.demandIntensity.filter(row => row.dimension === "Day type")} field="mean" /> : <Empty missing={!ready} />}
        </Panel>
        <Panel title="Busiest mean clock hours" subtitle="Earliest clock hour breaks ties · current selection">
          <div className="table-scroll"><table aria-label="Busiest mean clock hours"><thead><tr><th>Group</th><th>Hour</th><th>Mean calls</th><th>Observed dates</th></tr></thead><tbody>
            {(data.demandPeaks ?? []).map(row => <tr key={`${row.dimension}-${row.label}`}><th scope="row">{row.label}</th><td>{String(row.hour).padStart(2, "0")}:00</td><td>{num(row.mean, 2)}</td><td>{row.observations}</td></tr>)}
          </tbody></table></div>
        </Panel>
      </div>
      <CallReasons data={data} has={has} ready={ready} />
      <Panel
        title="Demand heatmap"
        subtitle="Month × local hour · total received calls"
      >
        <Heatmap data={data} has={has} ready={ready} />
      </Panel>
      <div className="method-note">
        <Info size={16} />
        <span>
          Hourly descriptive statistics use populated date-hour intervals only;
          absent hours are not assumed to be zero. Range: {num(stats.min)}–
          {num(stats.max)} calls; n = {num(stats.n)} intervals. Sample SD = {num(stats.n > 1 && stats.stdDev !== null ? stats.stdDev * Math.sqrt(stats.n / (stats.n - 1)) : null, 2)} calls.
        </span>
      </div>
      <PeriodTable data={data} ready={ready} />
    </>
  );
}
function CallReasons({ data, has, ready }: { data: Analytics; has: boolean; ready: boolean }) {
  const reasons = data.callReasons;
  const available = has && Boolean(reasons?.measuredCalls);
  const palette = ["#0f766e", "#2563a6", "#7554a3", "#a15b12", "#b4233d"];
  return <div className="chart-grid reason-analysis">
    <Panel title="Historical call reasons" subtitle="Observed categories · shares use calls with a recorded reason">
      {available ? <Plot data={reasons!.items as unknown as Record<string, unknown>[]} field="calls" color="#2563a6" /> : has ? <p className="table-note">Call reasons are unavailable for this selection.</p> : <Empty missing={!ready} />}
      <div className="table-scroll"><table aria-label="Historical call reason counts"><thead><tr><th>Reason</th><th>Calls</th><th>Share</th></tr></thead><tbody>
        {(reasons?.items ?? []).map(row => <tr key={row.label}><th scope="row">{row.label}</th><td>{num(row.calls)}</td><td>{row.sharePct === null ? "—" : `${num(row.sharePct, 2)}%`}</td></tr>)}
      </tbody></table></div>
      <p className="table-note">{data.audit?.datasetInfo?.capabilities.reasons ? `Reason coverage ${num(reasons?.measuredCalls ?? 0)} / ${num(data.total.calls)} calls. Recorded categories can guide a self-service review. Operational effects require separate evidence.` : "A recorded call-reason field is required for reason analysis."}</p>
    </Panel>
    <Panel title="Monthly reason distribution" subtitle="Within-month share of recorded reasons · selected filters">
      {available ? <div className="plot reason-plot"><ResponsiveContainer width="100%" height="100%"><BarChart data={reasons!.monthly.map(month => ({ label: month.label, ...Object.fromEntries(month.items.map((item, i) => [`reason${i}`, item.sharePct])) }))} margin={{ top: 15, left: 0, right: 12, bottom: 10 }}>
        <CartesianGrid stroke="#dbe3eb" vertical={false} /><XAxis dataKey="label" {...axes} /><YAxis {...axes} domain={[0, 100]} tickFormatter={value => `${value}%`} />
        <Tooltip contentStyle={tooltip} formatter={value => `${num(Number(value), 2)}%`} /><Legend wrapperStyle={{ fontSize: 11 }} />
        {reasons!.items.map((item, i) => <Bar key={item.label} name={item.label} dataKey={`reason${i}`} stackId="reasons" fill={palette[i % palette.length]} isAnimationActive={false} />)}
      </BarChart></ResponsiveContainer></div> : has ? <p className="table-note">Call reasons are unavailable for this selection.</p> : <Empty missing={!ready} />}
      <div className="table-scroll"><table aria-label="Monthly reason percentages"><thead><tr><th>Reason</th>{data.monthly.map(month => <th key={month.label}>{month.label}</th>)}</tr></thead><tbody>
        {(reasons?.items ?? []).map(reason => <tr key={reason.label}><th scope="row">{reason.label}</th>{reasons!.monthly.map(month => {
          const share = month.items.find(row => row.label === reason.label)?.sharePct;
          return <td key={month.label}>{share == null ? "—" : `${num(share, 2)}%`}</td>;
        })}</tr>)}
      </tbody></table></div>
      <p className="table-note">Use the Peak day-type filter to inspect peak-period reason mix.</p>
    </Panel>
  </div>;
}
function Heatmap({
  data,
  has,
  ready,
}: {
  data: Analytics;
  has: boolean;
  ready: boolean;
}) {
  if (!has) return <Empty missing={!ready} />;
  const max = Math.max(...data.heatmap.map((c) => c.calls));
  return (
    <div className="heatmap-scroll">
      <div
        className="heatmap"
        role="table"
        aria-label="Call volume by month and hour"
      >
        <div className="heatmap-row" role="row">
          <span>Hour</span>
          {Array.from({ length: 24 }, (_, h) => (
            <span key={h}>{String(h).padStart(2, "0")}</span>
          ))}
        </div>
        {data.monthly.map((m) => (
          <div className="heatmap-row" role="row" key={m.label}>
            <strong>{/^\d{4}-\d{2}$/.test(m.label) ? m.label : m.label.slice(0, 3)}</strong>
            {data.heatmap
              .filter((c) => c.month === m.label)
              .map((c) => (
                <div
                  role="cell"
                  tabIndex={0}
                  key={c.hour}
                  aria-label={`${c.month}, ${c.hour}:00: ${c.calls} calls`}
                  title={`${c.month} · ${String(c.hour).padStart(2, "0")}:00 · ${num(c.calls)} calls`}
                  style={{
                    background: `rgba(69,214,197,${0.06 + (0.8 * c.calls) / max})`,
                  }}
                >
                  <span className="heat-tooltip">{num(c.calls)} calls</span>
                </div>
              ))}
          </div>
        ))}
      </div>
      <div className="heatmap-legend">
        <span>0 calls</span>
        <i />
        <span>{num(max)} calls</span>
      </div>
    </div>
  );
}
function Service({
  data,
  has,
  ready,
}: {
  data: Analytics;
  has: boolean;
  ready: boolean;
}) {
  return (
    <>
      <div className="kpi-grid">
        <Metric
          label="Abandoned calls"
          value={ready ? num(data.total.abandoned) : "—"}
          note="Observed historical outcomes"
          icon={PhoneMissed}
          tone="rose"
        />
        <Metric
          label="Abandonment rate"
          value={has && data.total.abandonmentPct !== null ? `${num(data.total.abandonmentPct, 2)}%` : "—"}
          note="Total abandoned ÷ total received"
          icon={Activity}
          tone="rose"
        />
        <Metric
          label="Answered-call wait"
          value={
            data.total.answeredWait.mean === null
              ? "—"
              : `${num(data.total.answeredWait.mean, 1)} s`
          }
          note={
            ready
              ? `Mean · n = ${num(data.total.answeredWait.n)} measured calls`
              : "Measured answered calls"
          }
          icon={Clock3}
        />
        <Metric
          label="Wait before abandonment"
          value={
            data.total.abandonedWait.mean === null
              ? "—"
              : `${num(data.total.abandonedWait.mean, 1)} s`
          }
          note={
            ready
              ? `Mean · n = ${num(data.total.abandonedWait.n)} measured calls`
              : "Measured abandoned calls"
          }
          icon={Clock3}
          tone="amber"
        />
      </div>
      <div className="method-note">
        <ShieldAlert size={18} />
        <span>
          These are observed measurements for the active dataset. Staffing and service compliance require separate model validation.
        </span>
      </div>
      <div className="chart-grid">
        <Panel
          title="Wait-time distribution"
          subtitle="Counts by observed wait · missing measurements excluded"
        >
          {has && data.total.answeredWait.n + data.total.abandonedWait.n > 0 ? (
            <Plot
              data={data.waitDistribution}
              field="answered"
              second="abandoned"
              secondName="Abandoned calls"
            />
          ) : (
            <Empty missing={!ready} measurements={has} />
          )}
        </Panel>
        <Panel
          title="Monthly service trend"
          subtitle="Historical abandonment percentage · current selection"
        >
          {has && data.total.abandonmentPct !== null ? (
            <Plot
              data={data.monthly as unknown as Record<string, unknown>[]}
              field="abandonmentPct"
              kind="line"
              unit="%"
              color="#f3778e"
            />
          ) : (
            <Empty missing={!ready} />
          )}
        </Panel>
      </div>
      <Panel
        title="Observed waiting times"
        subtitle="Seconds · descriptive statistics for measured calls"
      >
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Call outcome</th>
                <th>Measured n</th>
                <th>Mean</th>
                <th>Median</th>
                <th>Min–max</th>
                <th>Population σ</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["Answered calls", data.total.answeredWait],
                ["Abandoned calls", data.total.abandonedWait],
              ].map(([label, s]) => {
                const stat = s as typeof data.total.answeredWait;
                return (
                  <tr key={String(label)}>
                    <td>{String(label)}</td>
                    <td>{ready ? num(stat.n) : "—"}</td>
                    <td>{num(stat.mean, 1)}</td>
                    <td>{num(stat.median, 1)}</td>
                    <td>
                      {num(stat.min, 1)}–{num(stat.max, 1)}
                    </td>
                    <td>{num(stat.stdDev, 1)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="table-note">
          Answered wait coverage:{" "}
          {num(ready ? data.total.answeredWait.n : null)} /{" "}
          {num(ready ? data.total.answered : null)}. Abandoned wait coverage:{" "}
          {num(ready ? data.total.abandonedWait.n : null)} /{" "}
          {num(ready ? data.total.abandoned : null)}. Empty measurements are
          excluded, never replaced with zero.
        </p>
      </Panel>
      <PeriodTable data={data} ready={ready} service />
      <Evidence data={data} />
    </>
  );
}
function PeriodTable({
  data,
  ready,
  service = false,
}: {
  data: Analytics;
  ready: boolean;
  service?: boolean;
}) {
  return (
    <Panel
      title={
        service ? "Periods with highest abandonment" : "Detailed period summary"
      }
      subtitle="Month × day type × shift · sorted by abandonment rate, then call volume"
    >
      {data.periods.length ? (
        <div className="table-scroll">
          <table aria-label="Month, day type and shift summary">
            <thead>
              <tr>
                <th>Month</th>
                <th>Day type</th>
                <th>Shift</th>
                <th>Received</th>
                <th>Abandoned</th>
                <th>Abandonment</th>
                <th>Mean answered wait</th>
                <th>Mean handle time</th>
              </tr>
            </thead>
            <tbody>
              {data.periods.map((p) => (
                <tr key={p.label}>
                  <td>{p.month}</td>
                  <td>{p.dayType}</td>
                  <td>
                    <span className="table-chip">{p.shift}</span>
                  </td>
                  <td>{num(p.calls)}</td>
                  <td>{num(p.abandoned)}</td>
                  <td className={p.abandoned ? "rose-text" : ""}>
                    {p.abandonmentPct === null ? "—" : `${num(p.abandonmentPct, 2)}%`}
                  </td>
                  <td>{num(p.answeredWait.mean, 1)} s</td>
                  <td>{num(p.handle.mean, 1)} s</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty missing={!ready} />
      )}
      <p className="table-note">
        A higher rate identifies a relative pressure point; small call counts
        should be interpreted cautiously.
      </p>
    </Panel>
  );
}
function Evidence({ data }: { data: Analytics }) {
  return <details className="evidence-details">
    <summary>Dataset source and calculation notes</summary>
    <div className="evidence-content">
      <p>{data.audit?.sourceFile} · {data.audit?.mappingEvidence}</p>
      <p>Abandonment is total abandoned divided by total received. Wait populations are measured separately, and missing values remain unavailable.</p>
    </div>
  </details>;
}
