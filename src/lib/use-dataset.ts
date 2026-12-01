"use client";

import { useEffect, useRef, useState } from "react";
import { analyze } from "./analytics";
import { dashboardData } from "./dashboard-data";
import type { DashboardAnalytics, Filter } from "./types";
import type { ImportCommand } from "../workers/import.worker";
import type { ImportMapping, Inspection, ValidationReport } from "./browser-import";

type Command = ImportCommand extends infer T ? T extends { id: number } ? Omit<T, "id"> : never : never;
interface WorkerClient {
  request: <T>(command: Command) => Promise<T>;
  terminate: () => void;
}
function startWorker(progress: (stage: string, percent: number | null) => void): WorkerClient {
  const worker = new Worker(new URL("../workers/import.worker.ts", import.meta.url), { type: "module" });
  let sequence = 0;
  const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  worker.onmessage = ({ data }) => {
    const request = pending.get(data.id);
    if (!request) return;
    if (data.type === "progress") { progress(data.stage, data.percent); return; }
    pending.delete(data.id);
    if (data.type === "error") request.reject(new Error(data.message));
    else request.resolve(data.value);
  };
  worker.onerror = event => {
    for (const request of pending.values()) request.reject(new Error(event.message || "The import worker stopped. Try a smaller source sheet."));
    pending.clear();
  };
  return {
    request: <T,>(command: Command) => new Promise<T>((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, { resolve: value => resolve(value as T), reject });
      worker.postMessage({ ...command, id });
    }),
    terminate: () => {
      worker.terminate();
      for (const request of pending.values()) request.reject(new Error("Import cancelled."));
      pending.clear();
    },
  };
}

export function useDataset(filters: Filter, filtered: boolean, activated: () => void) {
  const [data, setData] = useState<DashboardAnalytics>(() => dashboardData(analyze(null)));
  const [active, setActive] = useState(false);
  const [importOpen, setImportOpen] = useState(true);
  const [phase, setPhase] = useState<"idle" | "inspecting" | "selected" | "validating" | "failed">("idle");
  const [progress, setProgress] = useState<{stage: string; percent: number | null}>({ stage: "", percent: null });
  const [analysisModal, setAnalysisModal] = useState<"processing" | "complete" | "failed" | null>(null);
  const [inspection, setInspection] = useState<Inspection>();
  const [report, setReport] = useState<ValidationReport>();
  const [activeReport, setActiveReport] = useState<ValidationReport>();
  const [importError, setImportError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [generation, setGeneration] = useState(0);
  const activeWorker = useRef<WorkerClient | null>(null);
  const candidate = useRef<WorkerClient | null>(null);
  const importSequence = useRef(0), selectionSequence = useRef(0);
  const validating = useRef(false);
  const activateCallback = useRef(activated);
  activateCallback.current = activated;
  const stopped = useRef(false);
  useEffect(() => {
    stopped.current = false;
    return () => { stopped.current = true; activeWorker.current?.terminate(); candidate.current?.terminate(); };
  }, []);

  useEffect(() => {
    if (!active) return;
    const sequence = ++selectionSequence.current;
    const selection = filtered ? filters : {};
    setBusy(true); setError("");
    activeWorker.current!.request<DashboardAnalytics>({ type: "analyze", filters: selection }).then(value => {
      if (sequence === selectionSequence.current && !stopped.current) setData(value);
    }).catch(reason => {
      if (sequence === selectionSequence.current && !stopped.current) setError(reason.message || "Unable to apply filters.");
    }).finally(() => {
      if (sequence === selectionSequence.current && !stopped.current) setBusy(false);
    });
    return () => { selectionSequence.current++; };
  }, [active, filters, filtered, generation, refresh]);

  function activate(analytics: DashboardAnalytics, worker: WorkerClient, validation?: ValidationReport) {
    selectionSequence.current++;
    activeWorker.current?.terminate();
    activeWorker.current = worker;
    if (candidate.current !== worker) candidate.current?.terminate();
    candidate.current = null;
    setActiveReport(validation);
    setReport(undefined);
    setData(analytics); setActive(true); setImportOpen(false); setPhase("idle"); setInspection(undefined); setAnalysisModal(null);
    setBusy(false); setError(""); setGeneration(value => value+1);
    activateCallback.current();
  }
  async function selectFile(file: File) {
    const sequence = ++importSequence.current;
    candidate.current?.terminate();
    setPhase("inspecting"); setImportError(""); setInspection(undefined); setReport(undefined); setAnalysisModal(null); setProgress({ stage: "Starting file inspection", percent: null });
    try {
      const worker = startWorker((stage, percent) => { if (sequence === importSequence.current) setProgress({ stage, percent }); });
      candidate.current = worker;
      const value = await worker.request<Inspection>({ type: "inspect", file });
      if (sequence !== importSequence.current || stopped.current) return;
      setInspection(value); setPhase("selected");
    } catch (reason) {
      if (sequence === importSequence.current && !stopped.current) { setImportError((reason as Error).message); setPhase("failed"); }
    }
  }
  async function preview(sheet: string, headerRow: number) {
    if (!candidate.current) return;
    const sequence = importSequence.current;
    setPhase("inspecting"); setImportError(""); setReport(undefined);
    try {
      const value = await candidate.current.request<Inspection>({ type: "preview", sheet, headerRow });
      if (sequence === importSequence.current) { setInspection(value); setPhase("selected"); }
    } catch (reason) { if (sequence === importSequence.current) { setImportError((reason as Error).message); setPhase("failed"); } }
  }
  async function validate(mapping: ImportMapping) {
    if (!candidate.current || validating.current) return;
    validating.current=true;
    const sequence = importSequence.current;
    const worker = candidate.current;
    const started = performance.now();
    setPhase("validating"); setImportError(""); setReport(undefined); setAnalysisModal("processing");
    setProgress({stage:"Checking reviewed source mappings",percent:null});
    try {
      const value = await worker.request<{ report: ValidationReport; analytics?: DashboardAnalytics }>({ type: "validate", mapping });
      if (sequence !== importSequence.current || stopped.current) return;
      setReport(value.report);
      if (!value.report.passed || !value.analytics) { setPhase("failed"); setAnalysisModal("failed"); return; }
      setProgress({stage:"Validation and calculations complete",percent:100});
      setAnalysisModal("complete");
      await new Promise(resolve => setTimeout(resolve, Math.max(350, 2300-(performance.now()-started))));
      if (sequence !== importSequence.current || stopped.current) return;
      activate(value.analytics, worker, value.report);
    } catch (reason) { if (sequence === importSequence.current && !stopped.current) { setPhase("failed"); setImportError((reason as Error).message); setAnalysisModal("failed"); } }
    finally { if(sequence===importSequence.current) validating.current=false; }
  }
  async function loadSynthetic() {
    if (validating.current) return;
    validating.current = true;
    const sequence = ++importSequence.current;
    candidate.current?.terminate();
    candidate.current = null;
    setPhase("validating"); setImportError(""); setInspection(undefined); setReport(undefined);
    setAnalysisModal("processing");
    setProgress({ stage: "Generating fictional demo records", percent: null });
    try {
      const worker = startWorker((stage, percent) => {
        if (sequence === importSequence.current) setProgress({ stage, percent });
      });
      candidate.current = worker;
      const value = await worker.request<{ report: ValidationReport; analytics: DashboardAnalytics }>({ type: "synthetic" });
      if (sequence !== importSequence.current || stopped.current) return;
      if (!value.report.passed || value.analytics.audit?.datasetInfo?.origin !== "synthetic")
        throw new Error("Synthetic demo failed validation.");
      activate(value.analytics, worker, value.report);
    } catch (reason) {
      if (sequence === importSequence.current && !stopped.current) {
        candidate.current?.terminate(); candidate.current = null;
        setPhase("failed"); setImportError((reason as Error).message); setAnalysisModal("failed");
      }
    } finally { if (sequence === importSequence.current) validating.current = false; }
  }
  function clear() {
    importSequence.current++; selectionSequence.current++;
    validating.current=false;
    activeWorker.current?.terminate(); candidate.current?.terminate();
    activeWorker.current=null; candidate.current=null;
    setData(dashboardData(analyze(null))); setActive(false); setImportOpen(true); setPhase("idle"); setAnalysisModal(null);
    setInspection(undefined); setReport(undefined); setActiveReport(undefined); setImportError(""); setError(""); setBusy(false);
    activateCallback.current();
  }
  function cancelImport() {
    importSequence.current++;
    validating.current=false;
    candidate.current?.terminate(); candidate.current=null;
    setPhase("idle"); setInspection(undefined); setReport(undefined); setImportError(""); setImportOpen(!active); setAnalysisModal(null);
  }
  return { data, active, importOpen, phase, progress, inspection, report, activeReport, importError, busy, error, analysisModal,
    dismissAnalysis: () => setAnalysisModal(null),
    selectFile, preview, validate, loadSynthetic, clear, cancelImport,
    openImport: () => setImportOpen(true), refresh: () => setRefresh(value => value+1) };
}
