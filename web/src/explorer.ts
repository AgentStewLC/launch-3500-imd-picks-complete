/**
 * V16.1.1 Live Swarm telemetry. An Ethereum Intake request is resolved to its Swarm job through the public Intake API
 * (GET https://api.imd.fun/intake/1/<payment transaction>): the entry must be this site's Intake and this exact
 * requestId, and its admission must name a job id. Nothing is guessed. The job's public status
 * (GET https://api.imd.fun/jobs/<id>) gives state, times, stages (nodes) with their seats, and review submissions; only
 * fields the API exposes are shown. The hash-verified delivery manifest's jobId is the fallback once a report exists.
 */
import { INTAKE } from "./config";
import { UUID_RE } from "./swarm";

export const IMD_API = "https://api.imd.fun";
export const explorerJobUrl = (jobId: string) => `https://explorer.imd.fun/jobs/${jobId}`;

type IntakeEntry = { kind?: string; intake?: string; requestId?: string; state?: string; reason?: string; detail?: string; admission?: { result?: { jobId?: string } } | null };
/** What the Intake API says about this exact request: found = it lists the request; jobId only when its admission names one. */
export type IntakeStatus = { found: boolean; state?: string; jobId: string | null; reason?: string; detail?: string };
/** The Intake API entry for this exact request (this site's Intake, this requestId). Throws when unreadable. */
export async function intakeStatus(tx: string, requestId: string, fetcher: typeof fetch = fetch, intake: string = INTAKE): Promise<IntakeStatus> {
  const r = await fetcher(`${IMD_API}/intake/1/${tx}`, { signal: AbortSignal.timeout(15_000) });
  if (r.status === 404) return { found: false, jobId: null };
  if (!r.ok) throw new Error(`Intake API HTTP ${r.status}`);
  const j = (await r.json()) as { entries?: IntakeEntry[] };
  const hit = (j.entries ?? []).find((e) => e.kind === "request" && e.intake?.toLowerCase() === intake.toLowerCase() && e.requestId?.toLowerCase() === requestId.toLowerCase());
  if (!hit) return { found: false, jobId: null };
  const id = hit.admission?.result?.jobId;
  return { found: true, state: typeof hit.state === "string" ? hit.state : undefined, jobId: typeof id === "string" && UUID_RE.test(id) ? id.toLowerCase() : null, reason: hit.reason, detail: hit.detail };
}
/** The job id the Intake API maps this exact request to, or null when it names none (yet). Throws when unreadable. */
export async function resolveJobId(tx: string, requestId: string, fetcher: typeof fetch = fetch, intake: string = INTAKE): Promise<string | null> {
  return (await intakeStatus(tx, requestId, fetcher, intake)).jobId;
}

export type JobNode = { key: string; state: string; attempt?: number; seat?: string; agent?: string; model?: string; updatedAt?: string };
export type JobInfo = { id: string; state: string; createdAt?: string; updatedAt?: string; nodes: JobNode[]; reviews: number; reviewAgents: string[] };
const s = (x: unknown) => (typeof x === "string" && x.trim() ? x : typeof x === "number" ? String(x) : undefined);
/** The job's public status, reduced to the fields the API exposes. */
export async function jobInfo(jobId: string, fetcher: typeof fetch = fetch): Promise<JobInfo> {
  if (!UUID_RE.test(jobId)) throw new Error("not a job id");
  const r = await fetcher(`${IMD_API}/jobs/${jobId}`, { signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`Job API HTTP ${r.status}`);
  const j = (await r.json()) as Record<string, unknown>;
  const nodes = (Array.isArray(j.nodes) ? j.nodes : []).map((n: Record<string, unknown>): JobNode => {
    const seat = (n.seat ?? {}) as Record<string, unknown>;
    return { key: s(n.key) ?? "?", state: s(n.state) ?? "unknown", attempt: typeof n.attempt === "number" ? n.attempt : undefined, seat: s(seat.tokenId), agent: s(seat.agentId), model: s(n.model) ?? s(seat.model), updatedAt: s(n.updatedAt) };
  });
  const entries = (Array.isArray(j.reviews) ? j.reviews : []).flatMap((x: { entries?: { agentId?: unknown }[] }) => (Array.isArray(x?.entries) ? x.entries : []));
  return { id: jobId, state: s(j.state) ?? "unknown", createdAt: s(j.createdAt), updatedAt: s(j.updatedAt), nodes, reviews: entries.length, reviewAgents: [...new Set(entries.map((e) => s(e.agentId)).filter(Boolean) as string[])] };
}
export const terminal = (state?: string) => !!state && /^(completed|failed|cancelled|canceled|refused|blocked)$/i.test(state);
