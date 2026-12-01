"use client";

import { useEffect, useRef } from "react";
import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import type { ValidationReport } from "@/lib/browser-import";

interface Props {
  state: "processing" | "complete" | "failed" | null;
  progress: { stage: string; percent: number | null };
  report?: ValidationReport;
  error: string;
  cancel: () => void;
  dismiss: () => void;
}

export function AnalysisProgress({ state, progress, report, error, cancel, dismiss }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (state && !element?.open) element?.showModal();
    if (!state && element?.open) element.close();
  }, [state]);
  const failed = state === "failed";
  const complete = state === "complete";
  return <dialog ref={dialog} className="analysis-modal" aria-labelledby="analysis-title"
    aria-describedby="analysis-status" aria-busy={state === "processing"} data-status={state ?? "closed"}
    onCancel={event => { event.preventDefault(); if (failed) dismiss(); else cancel(); }}
    onKeyDown={event => {
      if (event.key === "Tab") {
        event.preventDefault();
        dialog.current?.querySelector("button")?.focus();
      }
    }}>
    {state && <>
      <div className={`analysis-symbol ${failed ? "failed" : complete ? "complete" : ""}`}>
        {failed ? <CircleAlert size={34} /> : complete ? <CircleCheck size={34} /> : <LoaderCircle size={34} className="analysis-spinner" />}
      </div>
      <h2 id="analysis-title">{failed ? "Analysis needs your attention" : complete ? "Analysis complete" : "Analyzing Your Call Center Data"}</h2>
      <p id="analysis-status" role="status" aria-live="polite">{failed ? "Review the source issue before running analysis again." : progress.stage}</p>
      {!failed && <div className="analysis-meter">
        <progress aria-label="Analysis progress" max={100} value={progress.percent ?? undefined} />
        <span>{progress.percent === null ? "Processing" : `${Math.floor(progress.percent)}%`}</span>
      </div>}
      {complete && report && <p>{report.acceptedRecords.toLocaleString("en-US")} source records validated. Opening Overview.</p>}
      {failed && <div className="analysis-error" role="alert">
        {error || report?.errors.slice(0,3).map(issue => `${issue.row ? `Record ${issue.row} · ` : ""}${issue.message}`).join(" ") || "The dataset could not be activated. Review the validation summary."}
      </div>}
      <p className="analysis-privacy">Your files stay in this browser. A validated replacement activates after processing completes.</p>
      <button autoFocus onClick={failed ? dismiss : cancel}>{failed ? "Close and review mapping" : "Cancel import"}</button>
    </>}
  </dialog>;
}
