"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { AIEntry } from "@/lib/types";
import { emptyLog, judgeReport, mergeLog, validateLog, type AILogRecord } from "@/lib/ai-log";
import { Panel } from "./panel";

const storageKey = "summit-pines-ai-log-v2";
function download(content: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = filename; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AILog() {
  const [log, setLog] = useState<AILogRecord>(emptyLog);
  const [ready, setReady] = useState(false);
  const [safeStorage, setSafeStorage] = useState(true);
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState<AIEntry | "new" | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey) ?? localStorage.getItem("summit-pines-ai-log-v1");
      if (saved) setLog(validateLog(JSON.parse(saved)));
    } catch {
      setSafeStorage(false);
      setMessage("Saved browser records could not be read. Existing storage is preserved. Export new work before closing and reconcile the original records.");
    }
    setReady(true);
  }, []);
  function persist(next: AILogRecord) {
    const checked = validateLog(next);
    setLog(checked);
    if (!safeStorage) { setMessage("Changes are held in memory. Export a backup before closing. Existing unreadable storage is preserved."); return; }
    try { localStorage.setItem(storageKey, JSON.stringify(checked)); setMessage("Saved in this browser. Export a backup for the team."); }
    catch { setMessage("Browser storage is unavailable. Export the log before closing this page."); }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = (key: string) => String(fields.get(key) ?? "").trim();
    const previous = editing && editing !== "new" ? editing : undefined;
    const entry: AIEntry = { id:previous?.id ?? crypto.randomUUID(), date:value("date"), tool:value("tool"), purpose:value("purpose"), generated:value("generated"), kept:value("kept"), changed:value("changed"), humanVerification:value("humanVerification"), evidence:value("evidence"), disposition:previous?.disposition ?? "" };
    if (![entry.date,entry.tool,entry.purpose,entry.generated,entry.kept,entry.changed,entry.humanVerification,entry.evidence].every(Boolean)) { setMessage("Complete each field. Record unavailable verification honestly."); return; }
    persist({ ...log, entries:previous ? log.entries.map(row => row.id === previous.id ? entry : row) : [...log.entries,entry] });
    setEditing(null);
  }
  function saveShare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    try {
      persist({ ...log, workShare: { humanPercent:Number(fields.get("humanPercent")), aiPercent:Number(fields.get("aiPercent")), method:String(fields.get("method")).trim(), evidence:String(fields.get("shareEvidence")).trim(), reviewer:String(fields.get("reviewer")).trim(), date:String(fields.get("shareDate")) } });
    } catch (error) { setMessage(error instanceof Error ? error.message : "Declaration could not be saved."); }
  }
  const current = editing && editing !== "new" ? editing : undefined;
  const tools = [...new Set(log.entries.map(entry => entry.tool))];
  return <div className="ai-log-page">
    <Panel title="AI assistance and human review" subtitle="Judge summary · actual team-entered records">
      <p>This record documents what the team asked AI to do, what it retained or corrected, and how people verified the results. Browser-local records belong to this website and device. Exported backups support team review across devices.</p>
      <div className="case-metrics"><article className="metric"><span>Documented interactions</span><strong>{log.entries.length}</strong></article><article className="metric"><span>Tools actually recorded</span><strong>{tools.length}</strong><p>{tools.join(", ") || "No tools recorded"}</p></article><article className="metric"><span>Human / AI work share</span><strong>{log.workShare ? `${log.workShare.humanPercent}% / ${log.workShare.aiPercent}%` : "Unrecorded"}</strong><p>{log.workShare ? "Team self-report with evidence below" : "No work-share percentage inferred"}</p></article></div>
      <div className="log-toolbar"><button onClick={() => {setEditing("new");setDeleting(null);}} disabled={!ready}>Add interaction</button><button disabled={!ready} onClick={() => download(judgeReport(log),"summit-pines-ai-use-log.html","text/html;charset=utf-8")}>Export judge report</button><button disabled={!ready} onClick={() => download(JSON.stringify(log,null,2),"summit-pines-ai-use-log.json","application/json")}>Export JSON</button><label className="log-import">Import log<input type="file" accept=".json,application/json" disabled={!ready} onChange={async event => {
        const file = event.target.files?.[0]; event.target.value = ""; if (!file) return;
        try { if (file.size>2_000_000) throw new Error("Log import is limited to 2 MB."); persist(mergeLog(log,validateLog(JSON.parse(await file.text())))); }
        catch (error) { setMessage(error instanceof Error ? error.message : "Log import failed validation."); }
      }} /></label></div>
      <p role="status" className="log-message">{message}</p>
      {log.entries.length ? <div className="table-scroll" tabIndex={0} role="region" aria-label="Scrollable analytical table"><table aria-label="AI interaction summary"><thead><tr><th>Date / tool</th><th>Major task assisted</th><th>Human review and correction</th><th>Evidence</th><th>Actions</th></tr></thead><tbody>{log.entries.map(entry => <tr key={entry.id}><th scope="row">{entry.date}<br />{entry.tool}</th><td>{entry.purpose}</td><td>{entry.humanVerification}<br />{entry.changed ?? entry.disposition}</td><td>{entry.evidence || "Unrecorded in legacy entry"}</td><td><button onClick={() => {setEditing(entry);setDeleting(null);}}>Edit interaction</button><button onClick={() => setDeleting(entry.id)}>Delete interaction</button>{deleting === entry.id && <div role="group" aria-label="Confirm deletion"><p>Delete this interaction from the current log?</p><button onClick={() => {persist({...log,entries:log.entries.filter(row => row.id !== entry.id)});setDeleting(null);if(current?.id === entry.id)setEditing(null);}}>Confirm delete</button><button onClick={() => setDeleting(null)}>Keep interaction</button></div>}</td></tr>)}</tbody></table></div> : <p className="empty-log">No interactions recorded. Add actual team interactions and reviews.</p>}
    </Panel>
    {editing && <Panel title={current ? "Edit AI interaction" : "Record an AI interaction"} subtitle="Preserve the actual prompt, results and human decisions"><form className="log-form" onSubmit={save} key={current?.id ?? "new"}>
      <div className="form-pair"><label>Date<input name="date" type="date" defaultValue={current?.date} required /></label><label>AI tool<input name="tool" defaultValue={current?.tool} required maxLength={150} /></label></div>
      {([ ["purpose","What we asked"],["generated","What AI produced"],["kept","What the team kept"],["changed","What the team changed or rejected"],["humanVerification","Human verification"],["evidence","Relevant evidence reference"] ] as const).map(([name,label]) => <label key={name} htmlFor={`ai-${name}`}>{label}<textarea id={`ai-${name}`} aria-label={label} name={name} defaultValue={current?.[name]} required maxLength={12000} rows={2} /></label>)}
      {current?.disposition && <p className="legacy-decision">Preserved legacy team decision — {current.disposition}</p>}
      <div className="log-toolbar"><button className="primary-button" type="submit">{current ? "Save changes" : "Save log entry"}</button><button type="button" onClick={() => setEditing(null)}>Cancel editing</button></div>
    </form></Panel>}
    <Panel title="Recorded interaction details"><div className="log-details">{log.entries.map(entry => <details key={entry.id}><summary>{entry.date} · {entry.tool} · {entry.purpose}</summary><dl>{([ ["generated","AI output"],["kept","Team kept"],["changed","Team changed or rejected"],["disposition","Legacy team decision"],["humanVerification","Human verification"],["evidence","Evidence reference"] ] as const).map(([key,label]) => entry[key] ? <div key={key}><dt>{label}</dt><dd>{entry[key]}</dd></div> : null)}</dl></details>)}</div></Panel>
    <details className="case-method"><summary>Team work-share declaration and supporting evidence</summary><p>Optional self-report. Use actual team records and a documented estimation method. Leaving the declaration unrecorded preserves uncertainty.</p><form className="log-form" onSubmit={saveShare} key={JSON.stringify(log.workShare)}><div className="form-pair"><label>Human work share (%)<input type="number" name="humanPercent" min={0} max={100} step="0.1" required defaultValue={log.workShare?.humanPercent} /></label><label>AI work share (%)<input type="number" name="aiPercent" min={0} max={100} step="0.1" required defaultValue={log.workShare?.aiPercent} /></label></div>{[["method","Estimation method",log.workShare?.method],["shareEvidence","Work-share evidence",log.workShare?.evidence],["reviewer","Team reviewer",log.workShare?.reviewer]].map(([name,label,value]) => <label key={name}>{label}<textarea name={name} required defaultValue={value} maxLength={12000} /></label>)}<label>Declaration date<input type="date" name="shareDate" required defaultValue={log.workShare?.date} /></label><button type="submit" disabled={!ready}>Save team declaration</button>{log.workShare && <button type="button" onClick={() => persist({version:2,entries:log.entries})}>Clear declaration</button>}</form></details>
    <p className="table-note">Record actual accepted changes and independent review. Existing version 1 browser entries are preserved during migration.</p>
  </div>;
}
