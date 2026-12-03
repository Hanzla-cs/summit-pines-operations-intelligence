"use client";

import { useEffect, useRef, useState } from "react";
import { Database, Download, FileSpreadsheet, Play, UploadCloud } from "lucide-react";
import type { Field, ImportMapping, Inspection, ValidationReport } from "@/lib/browser-import";
import type { DatasetInfo } from "@/lib/types";

interface Props {
  active: boolean;
  inspection?: Inspection;
  report?: ValidationReport;
  phase: "idle" | "inspecting" | "selected" | "validating" | "failed";
  progress: { stage: string; percent: number | null };
  error: string;
  selectFile: (file: File) => void;
  preview: (sheet: string, headerRow: number) => void;
  validate: (mapping: ImportMapping) => void;
  loadSynthetic: () => void;
  cancel: () => void;
}
const count = (value: number) => value.toLocaleString("en-US");
const labels: Record<Field, string> = {
  id: "Call identifier", date: "Date", timestamp: "Full timestamp", hour: "Clock hour", status: "Answered / abandoned status",
  wait: "Wait duration", handle: "Handle duration", reason: "Call reason", dayType: "Day type", shift: "Shift",
  month: "Month check", weekday: "Weekday check", calls: "Received-call count", abandonedCount: "Abandoned-call count",
};
export function ValidationSummary({ report }: { report: ValidationReport }) {
  return <section className={`import-validation ${report.passed ? "passed" : "failed"}`} aria-label="Import validation summary">
    <h2>{report.passed ? "Dataset validation passed" : "Dataset validation failed"}</h2>
    <dl className="validation-counts">
      {[ ["Records scanned",report.totalRecords], ["Accepted records",report.acceptedRecords], ["Rejected records",report.rejectedRecords],
        ["Valid records",report.validRecords], ["Duplicates detected",report.duplicates], ["Blank rows skipped",report.blankRows] ].map(([label,value]) => <div key={String(label)}><dt>{label}</dt><dd>{count(Number(value))}</dd></div>)}
    </dl>
    {report.dateStart && <p>Valid-record date range {report.dateStart} – {report.dateEnd}</p>}
    <p>Available dimensions {report.dimensions.join(", ")}</p>
    {Object.keys(report.missingFields).length > 0 && <p>Missing values detected {Object.entries(report.missingFields).map(([field,n]) => `${field} (${count(n)})`).join(", ")}</p>}
    {report.errors.length > 0 && <div className="table-scroll"><table aria-label="Import validation errors"><thead><tr><th>Source row</th><th>Field</th><th>Issue</th></tr></thead><tbody>
      {report.errors.map((error,index) => <tr key={index}><td>{error.row || "Mapping"}</td><td>{error.field}</td><td>{error.message}</td></tr>)}
    </tbody></table><p>Up to 50 issues are shown. The first critical issue is reported for each rejected row.</p></div>}
    {report.warnings.length > 0 && <ul>{report.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
    {!report.passed && <p>Correct the reported issues and validate again to activate this dataset.</p>}
  </section>;
}

export function DatasetDetails({ info, report }: { info: DatasetInfo; report?: ValidationReport }) {
  return <details className="dataset-details"><summary>Dataset validation and analytical coverage</summary>
    <p>{info.grain === "calls" ? "Call-level records" : "Preaggregated hourly records"} · {count(info.records)} accepted source records · {count(info.observedHours)} observed date-hours</p>
    <p>{info.dateStart} – {info.dateEnd} · Loaded {new Date(info.loadedAt).toLocaleString("en-US")} · {info.origin === "synthetic" ? "Fictional synthetic demonstration" : "Local file import"}</p>
    <p>Abandonment {info.capabilities.abandonment ? "available" : "unavailable"}. Outcome-specific waits {info.capabilities.answeredWait ? "available when measured" : "unavailable"}. Handle mean {info.capabilities.handle}. Call reasons {info.capabilities.reasons ? "available when recorded" : "unavailable"}.</p>
    {info.capabilities.handle === "rounded-hourly" && <p>Handle means weight the rounded hourly answered-call averages. Call-level handle distributions are unavailable.</p>}
    {info.capabilities.allWait === "rounded-hourly" && <p>All-call wait means weight the rounded hourly source averages. Outcome-specific waits and call-level time distributions are unavailable.</p>}
    {info.warnings.length > 0 && <ul>{info.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
    {report && <ValidationSummary report={report} />}
    <p>The active dataset stays in browser session memory. Page refresh clears it.</p>
  </details>;
}

export function SampleDatasetDownload() {
  return <a className="sample-dataset-download" href="/datasets/SYNTHETIC-DEMO-2024.csv" download
    title="Fictional CSV generated for demonstration">
    <Download size={15} aria-hidden="true" />
    Download Sample Dataset
  </a>;
}

export function DataImport(props: Props) {
  const input = useRef<HTMLInputElement>(null);
  const mappingCard = useRef<HTMLElement>(null);
  const [dragging, setDragging] = useState(false);
  const [mapping, setMapping] = useState<ImportMapping>();
  const [headerRow, setHeaderRow] = useState(1);
  useEffect(() => {
    setMapping(props.inspection?.mapping);
    setHeaderRow(props.inspection?.headerRow ?? 1);
  }, [props.inspection]);
  const hasMapping = Boolean(mapping);
  useEffect(() => {
    if (props.inspection && hasMapping) mappingCard.current?.scrollIntoView({ block: "start" });
  }, [props.inspection, hasMapping]);
  const busy = props.phase === "inspecting" || props.phase === "validating";
  const identity: Field[] = mapping?.grain === "hourly"
    ? ["date", "hour", "calls", "abandonedCount", "timestamp"]
    : ["date", "hour", "status", "id", "timestamp"];
  const measurements: Field[] = mapping?.grain === "hourly" ? ["wait", "handle"] : ["wait", "handle", "reason"];
  const checks: Field[] = ["dayType", "shift", "month", "weekday"];
  function choose(file?: File) { if (file && !busy) props.selectFile(file); }
  function fieldControl(field: Field) {
    if (!mapping || !props.inspection) return null;
    return <label key={field}>{labels[field]}<select aria-label={`Map ${labels[field]}`} value={mapping.columns[field] ?? ""} disabled={busy} onChange={event => {
      const value = event.target.value;
      const statuses = field === "status" ? (/abandoned/i.test(value) ? { answeredValues: "No", abandonedValues: "Yes" } : { answeredValues: "Answered", abandonedValues: "Abandoned" }) : {};
      setMapping({ ...mapping, ...statuses, columns: { ...mapping.columns, [field]: value || undefined } });
    }}><option value="">Not mapped</option>{props.inspection.headers.filter(Boolean).map(header => <option key={header}>{header}</option>)}</select></label>;
  }
  return <div className={`import-workspace ${props.inspection ? "has-source" : ""}`}>
    <div className="import-heading"><h1>Import Your Call Center Data</h1><p>Analyze call volume, wait times, abandonment and demand patterns from your CSV or Excel file.</p></div>
    <div className="import-upload-options">
      <section className={`import-dropzone ${dragging ? "dragging" : ""}`} aria-label="Dataset file import"
        onDragOver={event => { event.preventDefault(); if (!busy) setDragging(true); }} onDragLeave={() => setDragging(false)}
        onDrop={event => { event.preventDefault(); setDragging(false); choose(event.dataTransfer.files[0]); }}>
        <UploadCloud size={34} aria-hidden="true" /><h2>Choose a file or drop it here</h2>
        <button className="primary-button" disabled={busy} onClick={() => input.current?.click()}>Choose CSV or Excel</button>
        <input ref={input} hidden type="file" accept=".csv,.xlsx" aria-label="Call center dataset file" onChange={event => { choose(event.target.files?.[0]); event.target.value = ""; }} />
        <p>UTF-8 .csv or .xlsx · up to 80 MiB · call records or hourly summaries</p>
      </section>
      <section className="verified-import" aria-label="Synthetic public demo">
        <Database size={27} aria-hidden="true" />
        <h2>Explore a fictional holiday season</h2>
        <p>Don&apos;t have a dataset? Load the interactive demo or download our free synthetic dataset to test the CSV import functionality.</p>
        <div className="demo-actions">
          <button className="primary-button" onClick={props.loadSynthetic} disabled={busy}>Load Synthetic Demo</button>
          {!props.active && <SampleDatasetDownload />}
        </div>
      </section>
    </div>
    <p className="import-privacy">Files are processed in a browser worker and stay on this device. Refresh clears the active dataset.</p>
    {props.phase === "inspecting" && <section className="import-progress" role="status"><strong>{props.progress.stage}</strong><progress value={props.progress.percent ?? undefined} max={100} aria-label="Import progress" /><button onClick={props.cancel}>Cancel import</button></section>}
    {props.error && <div className="error-banner" role="alert">{props.error}</div>}
    {props.inspection && mapping && <section className="import-mapping" ref={mappingCard} aria-label="Source mapping">
      <div className="mapping-header">
        <div><h2><FileSpreadsheet size={21} /> Review Source and Mapping</h2><p>{props.inspection.name} · {(props.inspection.bytes / 1024 / 1024).toFixed(2)} MiB · approximately {count(props.inspection.estimatedRecords)} source rows</p></div>
        <button className="primary-button analysis-action" disabled={busy || Boolean(props.error)} onClick={() => props.validate(mapping)}><Play size={16} aria-hidden="true" />Validate &amp; Run Analysis</button>
      </div>
      <div className="mapping-content">
        <div className="import-source-controls">
          <label>Worksheet<select aria-label="Worksheet" disabled={busy} value={props.inspection.sheet} onChange={event => props.preview(event.target.value, 1)}>{props.inspection.sheets.map(sheet => <option key={sheet}>{sheet}</option>)}</select></label>
          <label>Header row<input type="number" aria-label="Header row" min={1} max={100} value={headerRow} disabled={busy} onChange={event => setHeaderRow(Number(event.target.value))} /></label>
          <button disabled={busy} onClick={() => props.preview(props.inspection!.sheet, headerRow)}>Update preview</button>
          <label>Record type<select aria-label="Record type" disabled={busy} value={mapping.grain} onChange={event => setMapping({ ...mapping, grain: event.target.value as ImportMapping["grain"] })}><option value="calls">One row per call</option><option value="hourly">One row per observed date-hour</option></select></label>
        </div>
        <div className="source-preview-heading"><h3>Source preview</h3><span>{Object.values(mapping.columns).filter(Boolean).length} detected mappings · review before analysis</span></div>
        <div className="table-scroll import-preview"><table aria-label="Imported file preview"><thead><tr>{props.inspection.headers.map((header, i) => <th key={i}>{header || `Unnamed ${i + 1}`}</th>)}</tr></thead><tbody>{props.inspection.preview.map((row, i) => <tr key={i}>{props.inspection!.headers.map((_, column) => <td key={column}>{row[column] ?? ""}</td>)}</tr>)}</tbody></table></div>
        <fieldset className="mapping-group"><legend>Record identity and outcomes</legend><p>{mapping.grain === "calls" ? "Supply a date and hour, or a full timestamp, plus the call outcome. IDs enable uniqueness checks." : "Supply one observed date-hour and received count per row. Abandoned counts enable outcome statistics."}</p><div className="mapping-fields">{identity.map(fieldControl)}</div></fieldset>
        <fieldset className="mapping-group"><legend>Measurements and reasons</legend><p>{mapping.grain === "calls" ? "Optional measured durations and call reasons. Missing measurements remain unavailable." : "Wait averages cover all calls. Handle averages cover answered calls. Individual-call distributions require raw records."}</p><div className="mapping-fields">{measurements.map(fieldControl)}</div></fieldset>
        <details className="mapping-checks"><summary>Classification checks <span>{checks.filter(field => mapping.columns[field]).length} mapped</span></summary><div className="mapping-fields">{checks.map(fieldControl)}</div><p>Unmapped classifications use the documented calendar and shift-hour rules.</p></details>
        <fieldset className="mapping-group"><legend>Formats and value definitions</legend><div className="mapping-fields import-value-settings">
          <label>Date format<select aria-label="Date format" disabled={busy} value={mapping.dateFormat} onChange={event => setMapping({ ...mapping, dateFormat: event.target.value as ImportMapping["dateFormat"] })}><option value="YYYY-MM-DD">YYYY-MM-DD</option><option value="MM/DD/YYYY">MM/DD/YYYY</option></select></label>
          <label>Wait unit<select aria-label="Wait unit" disabled={busy} value={mapping.waitUnit} onChange={event => setMapping({ ...mapping, waitUnit: event.target.value as "seconds" | "minutes" })}><option>seconds</option><option>minutes</option></select></label>
          <label>Handle unit<select aria-label="Handle unit" disabled={busy} value={mapping.handleUnit} onChange={event => setMapping({ ...mapping, handleUnit: event.target.value as "seconds" | "minutes" })}><option>seconds</option><option>minutes</option></select></label>
          {mapping.grain === "calls" && <><label>Answered values<input aria-label="Answered values" value={mapping.answeredValues} disabled={busy} onChange={event => setMapping({ ...mapping, answeredValues: event.target.value })} /></label><label>Abandoned values<input aria-label="Abandoned values" value={mapping.abandonedValues} disabled={busy} onChange={event => setMapping({ ...mapping, abandonedValues: event.target.value })} /></label></>}
        </div></fieldset>
        <p className="mapping-validation-note">Every source row must pass critical validation before the active dataset is replaced.</p>
      </div>
    </section>}
    {props.report && <ValidationSummary report={props.report} />}
    {props.active && <button onClick={props.cancel}>Return to current analysis</button>}
  </div>;
}
