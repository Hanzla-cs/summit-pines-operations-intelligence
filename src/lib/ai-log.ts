import type { AIEntry } from "./types";

export interface WorkShare {
  humanPercent: number;
  aiPercent: number;
  method: string;
  evidence: string;
  reviewer: string;
  date: string;
}
export interface AILogRecord { version: 2; entries: AIEntry[]; workShare?: WorkShare }
export const emptyLog = (): AILogRecord => ({ version: 2, entries: [] });
const required = ["id", "date", "tool", "purpose", "generated", "disposition", "humanVerification"] as const;
const optional = ["kept", "changed", "evidence"] as const;

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected an AI log object.");
  return value as Record<string, unknown>;
}
function text(value: unknown): string {
  if (typeof value !== "string" || value.length > 12000) throw new Error("Log fields must contain text of at most 12,000 characters.");
  return value;
}
export function validateLog(value: unknown): AILogRecord {
  const record = Array.isArray(value) ? { version: 2, entries: value } : object(value);
  if (record.version !== 2 || !Array.isArray(record.entries) || record.entries.length > 1000) throw new Error("Expected a version 2 log or legacy interaction array, with at most 1,000 entries.");
  const ids = new Set<string>();
  const entries = record.entries.map(value => {
    const source = object(value);
    const entry = Object.fromEntries(required.map(key => [key, text(source[key])])) as unknown as AIEntry;
    for (const key of optional) if (source[key] !== undefined) entry[key] = text(source[key]);
    if (!entry.id || ids.has(entry.id)) throw new Error("Every interaction must have a unique nonempty ID.");
    ids.add(entry.id);
    return entry;
  });
  const result: AILogRecord = { version: 2, entries };
  if (record.workShare !== undefined) {
    const source = object(record.workShare);
    const { humanPercent, aiPercent } = source;
    if (typeof humanPercent !== "number" || typeof aiPercent !== "number" || !Number.isFinite(humanPercent) || !Number.isFinite(aiPercent) || humanPercent < 0 || aiPercent < 0 || humanPercent > 100 || aiPercent > 100 || Math.abs(humanPercent + aiPercent - 100) > 0.001) throw new Error("Declared human and AI shares must be between 0 and 100 and sum to 100%.");
    const share = { humanPercent, aiPercent, method:text(source.method), evidence:text(source.evidence), reviewer:text(source.reviewer), date:text(source.date) };
    if (![share.method, share.evidence, share.reviewer, share.date].every(value => value.trim())) throw new Error("Work-share declarations require a method, evidence, reviewer and date.");
    result.workShare = share;
  }
  return result;
}
export function mergeLog(current: AILogRecord, imported: AILogRecord): AILogRecord {
  const entries = new Map(current.entries.map(entry => [entry.id, entry]));
  for (const entry of imported.entries) {
    const existing = entries.get(entry.id);
    if (existing && JSON.stringify(existing) !== JSON.stringify(entry)) throw new Error("An imported interaction conflicts with an existing ID. Export both versions and reconcile the records first.");
    entries.set(entry.id, entry);
  }
  if (current.workShare && imported.workShare && JSON.stringify(current.workShare) !== JSON.stringify(imported.workShare)) throw new Error("Work-share declarations conflict. Reconcile the declarations before importing.");
  return validateLog({ version: 2, entries: [...entries.values()], workShare: current.workShare ?? imported.workShare });
}
export const escapeHTML = (value: string) => value.replace(/[&<>"']/g, character => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[character]!);
export function judgeReport(log: AILogRecord): string {
  const share = log.workShare;
  const tools = [...new Set(log.entries.map(entry => entry.tool))].join(", ") || "No tools recorded";
  const detail = (label: string, value: string | undefined) => value ? `<dt>${label}</dt><dd>${escapeHTML(value)}</dd>` : "";
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Summit Pines AI Use Log</title><style>body{font:16px/1.6 system-ui,sans-serif;max-width:900px;margin:40px auto;padding:0 24px;color:#142e43}h1,h2{line-height:1.2}article{border-top:1px solid #b5c7cf;margin-top:24px;padding-top:20px}dt{font-weight:700}dd{margin:0 0 12px;white-space:pre-wrap;overflow-wrap:anywhere}@media print{article{break-inside:avoid}}</style><h1>Summit Pines AI Use Log</h1><p>Actual team-entered interactions and reviews. ${log.entries.length} documented interactions. Tools recorded — ${escapeHTML(tools)}.</p><p>Self-reported work share requires supporting team evidence.</p><h2>Team work-share declaration</h2>${share ? `<dl>${detail("Self-reported human share",`${share.humanPercent}%`)}${detail("Self-reported AI share",`${share.aiPercent}%`)}${detail("Method",share.method)}${detail("Evidence",share.evidence)}${detail("Reviewer",share.reviewer)}${detail("Date",share.date)}</dl>` : "<p>Unrecorded. No percentage inferred.</p>"}<h2>Interaction record</h2>${log.entries.map(entry => `<article><h3>${escapeHTML(entry.date)} · ${escapeHTML(entry.tool)}</h3><dl>${detail("What we asked",entry.purpose)}${detail("What AI produced",entry.generated)}${detail("What the team kept",entry.kept)}${detail("What the team changed or rejected",entry.changed)}${detail("Legacy team decision",entry.disposition)}${detail("Human verification",entry.humanVerification)}${detail("Evidence reference",entry.evidence)}</dl></article>`).join("")}</html>`;
}
