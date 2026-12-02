/**
 * V16.1.1 Live Swarm telemetry. An Ethereum Intake request is resolved to its Swarm job through the public Intake API
 * (GET https://api.imd.fun/intake/1/<payment transaction>): the entry must be this site's Intake and this exact
 * requestId, and its admission must name a job id. Nothing is guessed. The job's public status
 * (GET https://api.imd.fun/jobs/<id>) gives state, times, stages (nodes) with their seats, and review submissions; only
 * fields the API exposes are shown. The hash-verified delivery manifest's jobId is the fallback once a report exists.
 */
import { useEffect, useState } from "react";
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

export type JobNode = { key: string; state: string; failureReason?: string; attempt?: number; seat?: string; agent?: string; model?: string; updatedAt?: string };
/** state is undefined when the job API names no state: that is "status unavailable", never "researching". */
export type JobInfo = { id: string; state?: string; /** V17: the job API's own reason when it is blocked. */ blockedReason?: string; createdAt?: string; updatedAt?: string; nodes: JobNode[]; reviews: number; reviewAgents: string[] };
const s = (x: unknown) => (typeof x === "string" && x.trim() ? x : typeof x === "number" ? String(x) : undefined);
/** The job's public status, reduced to the fields the API exposes. */
export async function jobInfo(jobId: string, fetcher: typeof fetch = fetch): Promise<JobInfo> {
  if (!UUID_RE.test(jobId)) throw new Error("not a job id");
  const r = await fetcher(`${IMD_API}/jobs/${jobId}`, { signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`Job API HTTP ${r.status}`);
  const j = (await r.json()) as Record<string, unknown>;
  const nodes = (Array.isArray(j.nodes) ? j.nodes : []).map((n: Record<string, unknown>): JobNode => {
    const seat = (n.seat ?? {}) as Record<string, unknown>;
    return { key: s(n.key) ?? "?", state: s(n.state) ?? "unknown", failureReason: s(n.failureReason), attempt: typeof n.attempt === "number" ? n.attempt : undefined, seat: s(seat.tokenId), agent: s(seat.agentId), model: s(n.model) ?? s(seat.model), updatedAt: s(n.updatedAt) };
  });
  const entries = (Array.isArray(j.reviews) ? j.reviews : []).flatMap((x: { entries?: { agentId?: unknown }[] }) => (Array.isArray(x?.entries) ? x.entries : []));
  return { id: jobId, state: s(j.state), blockedReason: s(j.blockedReason), createdAt: s(j.createdAt), updatedAt: s(j.updatedAt), nodes, reviews: entries.length, reviewAgents: [...new Set(entries.map((e) => s(e.agentId)).filter(Boolean) as string[])] };
}
export const terminal = (state?: string) => !!state && /^(completed|failed|cancelled|canceled|refused|blocked)$/i.test(state);
/**
 * The job states that mean the Swarm is working on it (the public job API reports "executing"). Only these read as
 * "researching"; any other non-terminal state (queued, planning, …) is shown as the state the API names.
 */
export const isRunning = (state?: string) => !!state && /^(executing|running|in[-_ ]?progress|processing|researching)$/i.test(state);

/**
 * V16.7.1: the Swarm's own answer for this exact paid request, shared by the checkout sheet and the reopened order page.
 * pending: the Intake API does not list it or names no admitted job yet. refused: it refused without admitting a job.
 * admitted: the Intake names the job; state is the job API's state (undefined when it supplies none or err when unreadable).
 */
export type SwarmStatus =
  | { st: "pending" }
  | { st: "intake-error" }
  | { st: "refused"; detail?: string }
  | { st: "admitted"; jobId: string; state?: string; err?: boolean };
export async function swarmStatus(tx: string, requestId: string, fetcher: typeof fetch = fetch, intake: string = INTAKE): Promise<SwarmStatus> {
  let st: IntakeStatus;
  try { st = await intakeStatus(tx, requestId, fetcher, intake); } catch { return { st: "intake-error" }; }
  if (st.state && /^(refused|rejected|failed|blocked)$/i.test(st.state) && !st.jobId) return { st: "refused", detail: st.detail ?? st.reason };
  if (!st.jobId) return { st: "pending" };
  try { return { st: "admitted", jobId: st.jobId, state: (await jobInfo(st.jobId, fetcher)).state }; }
  catch { return { st: "admitted", jobId: st.jobId, err: true }; }
}
/** A status that will not change any more (refused, or a job in a terminal state). */
export const settled = (x?: SwarmStatus | null) => !!x && (x.st === "refused" || (x.st === "admitted" && terminal(x.state)));
/** Polls swarmStatus for one paid request (every 20 s until settled). undefined while the first answer is pending or tx is unknown. */
export function useSwarmStatus(tx: string | null | undefined, requestId: string, enabled = true): SwarmStatus | undefined {
  const [x, setX] = useState<{ key: string; v: SwarmStatus } | undefined>(undefined);
  const key = `${tx ?? ""}:${requestId.toLowerCase()}`;
  useEffect(() => {
    if (!tx || !enabled) return;
    let stop = false, timer: ReturnType<typeof setTimeout> | undefined;
    const go = () => swarmStatus(tx, requestId).then((v) => { if (stop) return; setX({ key, v }); if (!settled(v)) timer = setTimeout(go, 20_000); });
    void go();
    return () => { stop = true; if (timer) clearTimeout(timer); };
  }, [key, enabled]); // eslint-disable-line
  return x && x.key === key ? x.v : undefined;
}
type T = (k: string, v?: Record<string, string | number>) => string;
/** The one line both the checkout sheet and the reopened order show for a SwarmStatus. "Researching" needs isRunning. */
export function swarmLine(t: T, sw: SwarmStatus | undefined): string {
  return !sw ? t("Checking the Swarm's answer for this payment…")
    : sw.st === "pending" ? t("Payment confirmed. Waiting for Swarm admission.")
    : sw.st === "intake-error" ? t("Payment confirmed. The IMD Intake API could not be read, so Swarm admission is not confirmed yet. Checking again in 20 seconds.")
    : sw.st === "refused" ? t("Payment confirmed. The Intake reports the Swarm did not admit this job: {x}. The final outcome is written on Ethereum shortly.", { x: sw.detail ?? "refused" })
    : sw.err ? t("The Swarm admitted job {id}. Its status could not be read right now.", { id: sw.jobId.slice(0, 8) })
    : isRunning(sw.state) ? t("The Swarm admitted job {id} and is researching…", { id: sw.jobId.slice(0, 8) })
    : !sw.state ? t("The Swarm admitted job {id}. Job status unavailable.", { id: sw.jobId.slice(0, 8) })
    : t("The Swarm admitted job {id}. Job status: {s}.", { id: sw.jobId.slice(0, 8), s: sw.state });
}
