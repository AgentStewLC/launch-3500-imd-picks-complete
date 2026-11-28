import { useEffect, useMemo, useState } from "react";
import { formatUnits, type Address, type Hash } from "viem";
import { BURN, DEVELOPER, IMD, INTAKE, TOKENS, erc20Abi, etherscan, publicClient, short } from "./config";
import { deleteSaved, loadSaved, pct, useSaved, useSlip, timeFmt } from "./games";
import { ordersOf, reconcileOrder, saveOrder, type Order } from "./orders";
import { Bars, Calibration, Compare, Line } from "./charts";
import { Markdown } from "./markdown";
import { STATUS, rescan, analysisById, blockTime, eventsOf, fetchReport, normGame, parlay, scanAnalyses, scanLegs, settle, type Analysis, type Fetched, type LegTx, type ReportGame, type Settlement } from "./swarm";
import { fmt, useWallet } from "./wallet";

const useAsync = <T,>(fn: () => Promise<T>, deps: unknown[]) => {
  const [v, setV] = useState<{ data?: T; err?: string; loading: boolean }>({ loading: true });
  const [n, setN] = useState(0);
  useEffect(() => { let live = true; setV((p) => ({ data: p.data, loading: true })); fn().then((data) => live && setV({ data, loading: false })).catch((e) => live && setV({ err: String(e?.shortMessage ?? e?.message ?? e), loading: false })); return () => { live = false; }; }, [...deps, n]); // eslint-disable-line
  return { ...v, retry: () => setN((x) => x + 1) };
};
/** A chain read that failed: says so, offers Retry, and never stands in a zero. */
export const ReadFailed = ({ what, err, retry }: { what: string; err: string; retry: () => void }) => (
  <div className="note err" role="alert"><p>{what} could not be read from Ethereum, so totals are shown as unknown, not zero. {err}</p><button className="btn small ghost retry" onClick={() => { rescan(); resetRecord(); retry(); }}>Retry</button></div>
);
const imd = (v: bigint) => Number(formatUnits(v, 18)).toLocaleString(undefined, { maximumFractionDigits: 2 });
const Tx = ({ h, label }: { h?: string; label?: string }) => (h ? <a href={etherscan("tx", h)} target="_blank" rel="noreferrer">{label ?? short(h)}</a> : <span className="muted">not sent</span>);
export const shareHash = (a: { requestId: string; block: bigint }) => `#/r/${a.requestId}/${a.block}`;

/* ================= Swarm Research ================= */
export function ResearchIndex() {
  const { address } = useWallet();
  const mine = address ? ordersOf(address) : [];
  const all = useAsync(scanAnalyses, []);
  return (
    <>
      <h1 className="page-h">Swarm Research</h1>
      <p className="muted lede-s">Every analysis paid through the IdentityMD Intake since it was deployed, read from public Ethereum logs. Open one to follow its progress and results.</p>
      {mine.length > 0 && <section className="stack"><h2>Yours in this browser</h2><OrderList list={mine} /></section>}
      <section className="stack">
        <h2>All IMD PICKS analyses</h2>
        {all.loading && <p className="muted" role="status">Reading the Intake's logs on Ethereum…</p>}
        {all.err && <ReadFailed what="The analysis archive" err={all.err} retry={all.retry} />}
        {all.data && !all.err && all.data.length === 0 && <div className="card empty"><p>No paid analyses yet. The first one will appear here as soon as its payment confirms.</p><a className="btn primary" href="#/sports">Select events</a></div>}
        <ul className="history">{all.data?.map((a) => <AnalysisRow key={a.requestId} a={a} />)}</ul>
      </section>
    </>
  );
}
function AnalysisRow({ a }: { a: Analysis }) {
  const st = a.outcome ? (a.outcome.status === 0 ? ["s1", "Report delivered"] : ["s3", STATUS[a.outcome.status] ?? "Ended"]) : ["s2", "Researching"];
  return (
    <li className="hist-row card">
      <a className="hist-main" href={shareHash(a)}><span>{a.games} event{a.games === 1 ? "" : "s"} · block {a.block.toString()}</span><span className="fine">Paid by {short(a.payer)} · {eventsOf(a.body).slice(0, 3).map((e) => e.label).join(" · ")}</span></a>
      <span className={`badge ${st[0]}`}>{st[1]}</span>
    </li>
  );
}
function OrderList({ list }: { list: Order[] }) {
  return (
    <ul className="history">{list.map((o) => (
      <li key={o.slipId} className="hist-row card">
        <a className="hist-main" href={`#/research/${o.slipId}`}><span>{o.games.length} event{o.games.length > 1 ? "s" : ""} · {new Date(o.createdAt).toLocaleString()}</span><span className="fine">{o.games.map((g) => g.label).join(" · ")}</span></a>
        <span className={`badge ${o.requestOk && o.devOk && o.burnOk ? "s1" : "s4"}`}>{o.requestOk && o.devOk && o.burnOk ? "Paid 1 IMD" : o.requestTx || o.devTx || o.burnTx ? "Payment unfinished" : "Not paid"}</span>
      </li>))}
    </ul>
  );
}

/** A paid selection from this browser: resolves to the public on-chain view once the Swarm request exists. */
export function MyResearch({ slipId }: { slipId: string }) {
  const { address, openSheet } = useWallet();
  const o = address ? ordersOf(address).find((x) => x.slipId === slipId) : undefined;
  const block = useAsync(async () => (o?.requestTx ? (await publicClient.getTransactionReceipt({ hash: o.requestTx })).blockNumber : null), [o?.requestTx]);
  if (!address) return <div className="card empty"><p>Connect the wallet that paid for this analysis to open it.</p><button className="btn primary" onClick={() => openSheet(true)}>Connect wallet</button></div>;
  if (!o) return <p className="muted pad">This analysis is not saved in this browser for {short(address)}. Find it under Swarm Research.</p>;
  if (o.requestId && o.requestOk !== false && block.data) return <ResearchView requestId={o.requestId} block={block.data} order={o} />;
  return (
    <section className="stack">
      <h1 className="page-h">Your analysis</h1>
      <Receipt o={o} />
      {block.loading && o.requestTx && <p className="muted" role="status">Reading the Swarm request on Ethereum…</p>}
    </section>
  );
}

function Receipt({ o }: { o: Order }) {
  const legs: [string, string | undefined][] = [["Approval, exactly 0.50 IMD", o.approveTx], ["Swarm research, 0.50 IMD", o.requestTx], ["Developer, 0.25 IMD", o.devTx], ["Burn, 0.25 IMD", o.burnTx]];
  return (
    <div className="card">
      <h2>Payment receipt</h2>
      <ul className="ledger">{legs.map(([l, tx], i) => <li key={l}><span>{l}</span><span>{tx && i > 0 && !(i === 1 ? o.requestOk : i === 2 ? o.devOk : o.burnOk) && <span className="fine">unconfirmed · </span>}<Tx h={tx} /></span></li>)}</ul>
      <p className="fine">Started {new Date(o.createdAt).toLocaleString()} from {short(o.payer)}. Selection id {short(o.slipId)}: the same selection is never charged twice from this wallet.</p>
    </div>
  );
}

/** The public research page for one analysis, shareable by link. */
export function ResearchView({ requestId, block, order }: { requestId: Hash; block: bigint; order?: Order }) {
  const [tick, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 60_000); return () => clearInterval(t); }, []);
  const a = useAsync(() => analysisById(requestId, block), [requestId, block, tick]);
  const paidAt = useAsync(() => blockTime(block), [block]);
  const doneAt = useAsync(async () => (a.data?.outcome ? blockTime(a.data.outcome.block) : null), [a.data?.outcome?.block]);
  const rep = useAsync(async () => (a.data?.outcome?.status === 0 && a.data.outcome.uri ? fetchReport(a.data.outcome.uri, a.data.outcome.resultHash) : null), [a.data?.outcome?.uri]);
  const [copied, setCopied] = useState(false);
  if (a.loading && !a.data) return <p className="muted pad" role="status">Reading this analysis from Ethereum…</p>;
  if (a.err) return <ReadFailed what={`Request ${short(requestId)}`} err={a.err} retry={a.retry} />;
  if (!a.data) return <p className="note err">Request {short(requestId)} is not in block {block.toString()}.</p>;
  const x = a.data;
  const events = eventsOf(x.body);
  const steps = [
    { label: "Paid on Ethereum", done: true, at: paidAt.data, tx: x.tx },
    { label: "Swarm researching", done: !!x.outcome, at: undefined, tx: undefined },
    { label: x.outcome && x.outcome.status !== 0 ? STATUS[x.outcome.status] : "Report delivered", done: !!x.outcome, at: doneAt.data ?? undefined, tx: x.outcome?.tx },
    { label: "Report matches its on-chain hash", done: rep.data?.jsonOk === true || (rep.data?.hashOk === true && !rep.data.json), at: undefined, tx: undefined },
  ];
  const share = () => { navigator.clipboard?.writeText(location.href.replace(/#.*$/, "") + shareHash(x)).then(() => setCopied(true)).catch(() => setCopied(false)); };
  return (
    <section className="research stack" aria-labelledby="rs-h">
      <div className="rc-head"><h1 id="rs-h" className="page-h">Analysis of {x.games || events.length} event{(x.games || events.length) === 1 ? "" : "s"}</h1>
        <button className="btn ghost small" onClick={share}>{copied ? "Link copied" : "Copy share link"}</button></div>
      <ol className="stages progress">{steps.map((s) => (
        <li key={s.label} className={`stage${s.done ? " done" : ""}`}><span className="pip" aria-hidden="true" /><span>{s.label}{s.done ? "" : " (waiting)"}{s.at ? ` · ${new Date(s.at).toLocaleString()}` : ""}{s.tx && <> · <Tx h={s.tx} label="tx" /></>}</span></li>
      ))}</ol>
      {!x.outcome && <p className="note" role="status">The Swarm writes its answer on Ethereum when the work ends. This page checks every minute; you can close it and come back with the share link.</p>}
      {x.outcome && x.outcome.status !== 0 && (
        <div className="card callout"><h2>The Swarm did not deliver</h2>
          <p>{STATUS[x.outcome.status]}. The developer and burn transfers are only sent after the Swarm request succeeds, so a request that reverts costs nothing more. Once a job is open, the Intake has already forwarded 0.50 IMD to the Swarm treasury and burned IMD cannot return, so this site cannot refund automatically. The receipts on this page prove what was paid; keep the link.</p></div>
      )}
      {order && <Receipt o={order} />}
      {rep.loading && x.outcome?.status === 0 && <p className="muted" role="status">Downloading the Swarm report…</p>}
      {rep.err && <p className="note err">The report at {x.outcome?.uri} could not be downloaded: {rep.err}</p>}
      {rep.data && <ReportView f={rep.data} events={events} />}
      <details className="card"><summary>Events sent to the Swarm</summary>
        <ul className="slip-list">{events.map((e) => <li key={e.label + e.start} className="slip-game"><span><span className="league">{e.league}</span><span className="block">{e.label}</span><span className="fine">{timeFmt(e.start)}</span></span></li>)}</ul>
      </details>
      <p className="fine">Research, not advice. No result is guaranteed. 18+ only.</p>
    </section>
  );
}

const verifyNote = (f: Fetched) => {
  if (f.hashOk === false) return "Warning: the report does not match its on-chain hash. Its predictions are not verified and are left out of the Track Record.";
  if (f.hashOk === null) return "The Swarm wrote no hash for this report, so it could not be verified. Its predictions are left out of the Track Record.";
  if (f.artifacts) {
    if (f.jsonOk) return "Verified: the delivery manifest matches the hash the Swarm wrote on Ethereum, and the predictions below match the hash that manifest declares for their file.";
    if (f.textOk) return "Verified: the delivery manifest matches the hash the Swarm wrote on Ethereum, and the report below matches the SHA-256 that manifest declares for it.";
    return "The delivery manifest matches its on-chain hash, but none of the files it lists could be downloaded and verified. Nothing unverified is shown as the report.";
  }
  if (f.jsonOk) return f.jsonSource === "embedded" ? "Verified: the predictions below are inside the report whose bytes match the hash the Swarm wrote on Ethereum." : "Verified: the predictions below are the exact bytes that match the hash the Swarm wrote on Ethereum.";
  if (f.jsonSource === "sibling") return "The report text matches its on-chain hash, but the predictions below come from a separate report.json that the hash does not cover. They are unverified and left out of the Track Record.";
  return "Verified: the report's bytes match the hash the Swarm wrote on Ethereum.";
};

function ReportView({ f, events }: { f: Fetched; events: ReturnType<typeof eventsOf> }) {
  const games = (f.json?.games ?? []).map(normGame);
  const legs = games.filter((g) => g.verdict !== "no-pick" && g.pick && g.probability !== undefined).map((g) => ({
    p: g.probability!, event: g.espnId ?? g.label ?? "", league: g.league ?? "", day: (g.start ?? "").slice(0, 10), g,
  }));
  const pr = legs.length > 1 ? parlay(legs) : null;
  const weak = legs.filter((l) => l.p < 0.55 || (l.g.edge !== undefined && l.g.edge < 0)).map((l) => l.g.label);
  return (
    <>
      <div className="card">
        <h2>Swarm report</h2>
        <p className={f.json && !f.jsonOk ? "note err" : "fine"}>{verifyNote(f)} <a href={f.url} target="_blank" rel="noreferrer">Open the original</a>{f.siblingUrl && <> · <a href={f.siblingUrl} target="_blank" rel="noreferrer">report.json</a></>}</p>
        {f.json?.agents?.count !== undefined && <p>The Swarm reports {f.json.agents.count} agents took part{f.json.agents.roles?.length ? `: ${f.json.agents.roles.join(", ")}` : ""}.</p>}
        {f.json?.generatedAt && <p className="fine">Generated {new Date(f.json.generatedAt).toLocaleString()}</p>}
        {!!f.artifacts?.length && <ul className="ledger">{f.artifacts.map((x) => <li key={x.url}><a href={x.url} target="_blank" rel="noreferrer">{x.name}</a><span className="fine">{x.ok === true ? "hash verified" : x.ok === false ? "hash does not match, not shown" : x.err ? `not downloaded: ${x.err}` : "not checked"}{x.bytes ? ` · ${x.bytes.toLocaleString()} bytes` : ""}</span></li>)}</ul>}
      </div>
      {games.length > 0 && <ul className="pick-list">{games.map((g, i) => <PickCard key={i} g={g} sent={events.find((e) => e.espnId === g.espnId)} />)}</ul>}
      {pr && (
        <div className="card">
          <h2>Parlay of {legs.length} picks</h2>
          <dl className="facts">
            <div><dt>If the legs were independent</dt><dd className="num">{pct(pr.independent, 2)}</dd></div>
            <div><dt>Correlation-adjusted</dt><dd className="num">{pct(pr.adjusted, 2)}</dd></div>
            {f.json?.parlay?.probability !== undefined && <div><dt>The Swarm's own estimate</dt><dd className="num">{pct(normGame({ probability: f.json.parlay.probability }).probability, 2)}</dd></div>}
          </dl>
          {weak.length > 0 && <p className="note err">Weak selections (under 55% or negative edge): {weak.join(", ")}. Consider leaving them out.</p>}
          <p className="fine">Model: Gaussian copula, 40,000 fixed-seed draws. Assumed correlation 0.6 between picks on the same event, 0.1 within one league on the same day, 0 otherwise.</p>
        </div>
      )}
      {f.artifacts ? (f.textOk && f.text && <div className="card report-text"><h2>Report</h2><Markdown text={f.text.slice(0, 200_000)} /></div>)
        : f.text && (!f.json || !f.jsonOk) && <div className="card report-text"><h2>Report text</h2>{f.hashOk === true ? <Markdown text={f.text.slice(0, 200_000)} /> : <div className="pre">{f.text.slice(0, 60_000)}</div>}</div>}
    </>
  );
}

function PickCard({ g, sent }: { g: ReturnType<typeof normGame>; sent?: { path?: string; start: string } }) {
  const s = useAsync(() => settle(g, sent?.path, sent?.start), [g.espnId]);
  const nopick = g.verdict === "no-pick" || !g.pick;
  return (
    <li className="card pick">
      <div className="pick-head"><span><span className="league">{g.league}</span><span className="block strong">{g.label}</span></span>
        <span className={`badge ${nopick ? "s4" : "s1"}`}>{nopick ? "No pick" : `${g.pick?.selection ?? ""}${g.pick?.market ? ` · ${g.pick.market}` : ""}`}</span></div>
      {!nopick && <Compare swarm={g.probability} book={g.bookmakerProbability} />}
      <dl className="facts">
        <div><dt>Potential edge</dt><dd className="num">{g.edge !== undefined ? `${(g.edge * 100).toFixed(1)} pts` : "n/a"}</dd></div>
        <div><dt>Confidence</dt><dd>{String(g.confidence ?? "n/a")}</dd></div>
        <div><dt>Uncertainty</dt><dd>{String(g.uncertainty ?? "n/a")}</dd></div>
        <div><dt>Upset risk</dt><dd>{String(g.upsetRisk ?? "n/a")}</dd></div>
        <div><dt>Result</dt><dd>{s.loading ? "checking…" : RESULT[s.data?.result ?? "pending"]}{s.data?.final ? ` · ${s.data.final}` : ""}</dd></div>
      </dl>
      <div className="two">
        {!!g.supporting?.length && <div><h3>For</h3><ul className="dots">{g.supporting.map((t, i) => <li key={i}>{t}</li>)}</ul></div>}
        {!!g.opposing?.length && <div><h3>Against</h3><ul className="dots">{g.opposing.map((t, i) => <li key={i}>{t}</li>)}</ul></div>}
      </div>
      {!!g.sources?.length && <details><summary>{g.sources.length} sources</summary><ul className="dots">{g.sources.map((src, i) => {
        const o = typeof src === "string" ? { url: src } : src;
        return <li key={i}>{o.url ? <a href={o.url} target="_blank" rel="noreferrer">{o.title ?? o.url}</a> : o.title}{o.accessedAt ? <span className="fine"> · {o.accessedAt}</span> : null}</li>;
      })}</ul></details>}
    </li>
  );
}
const RESULT: Record<Settlement, string> = { won: "Won", lost: "Lost", void: "Void", pending: "Not settled yet", manual: "Needs manual settlement" };

/* ================= Track Record ================= */
type Settled = { g: ReportGame & { probability?: number; bookmakerProbability?: number }; result: Settlement; sport: string; before: boolean | null; requestId: Hash; block: bigint; at: number };
type Unverified = { a: Analysis; why: string };
/**
 * Delivered reports, settled against ESPN. Only predictions whose structured bytes match the on-chain hash enter
 * the record. A prediction counts toward performance only when its report was recorded on Ethereum before the
 * start of the event as it was sent in the paid job body; later or unknown timing stays listed as ineligible.
 */
async function loadRecord() {
  const rows = (await scanAnalyses()).filter((a) => a.outcome?.status === 0 && a.outcome.uri);
  const out: Settled[] = [];
  const unverified: Unverified[] = [];
  const parlays: { requestId: Hash; legs: Settlement[]; eligible: boolean }[] = [];
  for (const a of rows) {
    const f = await fetchReport(a.outcome!.uri, a.outcome!.resultHash).catch((e) => ({ err: String((e as Error)?.message ?? e) }));
    if ("err" in f || !f.jsonOk) {
      unverified.push({ a, why: "err" in f ? `report could not be downloaded (${f.err})` : f.hashOk === false ? "report does not match its on-chain hash" : f.hashOk === null ? "no hash was written on-chain" : f.jsonSource === "sibling" ? "predictions are in a report.json the hash does not cover" : "no structured predictions in the hashed report" });
      continue;
    }
    const games = (f.json?.games ?? []).map(normGame);
    const recordedAt = await blockTime(a.outcome!.block).catch(() => 0);
    const ev = eventsOf(a.body);
    const sent = (g: ReportGame) => ev.find((e) => (g.espnId && e.espnId === g.espnId) || (!e.espnId && e.label === g.label));
    const res = await Promise.all(games.map((g) => settle(g, sent(g)?.path, sent(g)?.start).catch(() => ({ result: "pending" as Settlement }))));
    games.forEach((g, i) => {
      const start = Date.parse(sent(g)?.start ?? "");
      out.push({ g, result: res[i].result, sport: g.league ?? "Other", before: Number.isFinite(start) && recordedAt ? recordedAt < start : null, requestId: a.requestId, block: a.block, at: recordedAt });
    });
    const idx = games.map((g, i) => i).filter((i) => games[i].pick && games[i].verdict !== "no-pick");
    if (idx.length > 1) parlays.push({ requestId: a.requestId, legs: idx.map((i) => res[i].result), eligible: idx.every((i) => out[out.length - games.length + i].before === true) });
  }
  return { analyses: rows.length, preds: out.sort((a, b) => a.at - b.at), parlays, unverified };
}

let recordP: ReturnType<typeof loadRecord> | null = null;
/** One Track Record read per session, shared by Home and the Track Record page. A failed read is not kept. */
export const recordOnce = () => (recordP ??= loadRecord().catch((e) => { recordP = null; throw e; }));
export const resetRecord = () => { recordP = null; };
/** The performance figures: only picks recorded on Ethereum before their event started, settled won or lost. */
export function summarize(preds: Settled[]) {
  const picks = preds.filter((p) => p.g.pick && p.g.verdict !== "no-pick");
  const eligible = picks.filter((p) => p.before === true);
  const late = picks.filter((p) => p.before !== true).length;
  const settled = eligible.filter((p) => p.result === "won" || p.result === "lost");
  const won = settled.filter((p) => p.result === "won").length;
  const voids = eligible.filter((p) => p.result === "void").length + preds.filter((p) => !p.g.pick || p.g.verdict === "no-pick").length;
  return { picks, eligible, late, settled, won, lost: settled.length - won, voids, accuracy: settled.length ? won / settled.length : null };
}

/** Home's Verified performance: the same eligible wins, losses and accuracy as the Track Record. */
export function HomePerformance() {
  const r = useAsync(recordOnce, []);
  const s = summarize(r.data?.preds ?? []);
  return (
    <div className="card">
      <div className="sec-head"><h2>Verified performance</h2><a href="#/record">Track Record</a></div>
      {r.loading && !r.data && <p className="muted" role="status">Settling delivered reports against ESPN…</p>}
      {r.err && <ReadFailed what="The Track Record" err={r.err} retry={r.retry} />}
      {r.data && (s.settled.length === 0 ? <p className="muted">No verified results yet. A pick counts once its report is verified on Ethereum before the event starts and ESPN posts the final.</p> : (
        <dl className="facts">
          <div><dt>Wins</dt><dd className="num">{s.won}</dd></div>
          <div><dt>Losses</dt><dd className="num">{s.lost}</dd></div>
          <div><dt>Single-pick accuracy</dt><dd className="num">{pct(s.accuracy!, 1)}</dd></div>
        </dl>
      ))}
      <p className="fine">Losses are never hidden. Picks recorded after the start, or with unknown timing, are listed on the Track Record and left out.</p>
    </div>
  );
}

export function Record() {
  const r = useAsync(recordOnce, []);
  const preds = r.data?.preds ?? [];
  const { late, settled, won, voids } = summarize(preds);
  const bySport = useMemo(() => {
    const m = new Map<string, { w: number; n: number }>();
    settled.forEach((p) => { const v = m.get(p.sport) ?? { w: 0, n: 0 }; v.n++; if (p.result === "won") v.w++; m.set(p.sport, v); });
    return [...m].map(([label, v]) => ({ label, value: v.w / v.n, note: `${v.w}/${v.n} · ${pct(v.w / v.n)}` }));
  }, [settled]);
  const roi = useMemo(() => { let s = 0; return settled.filter((p) => p.g.bookmakerProbability).map((p) => (s += p.result === "won" ? 1 / p.g.bookmakerProbability! - 1 : -1)); }, [settled]);
  const calib = useMemo(() => {
    const b = new Map<number, { s: number; w: number; n: number }>();
    settled.filter((p) => p.g.probability !== undefined).forEach((p) => { const k = Math.min(9, Math.floor(p.g.probability! * 10)); const v = b.get(k) ?? { s: 0, w: 0, n: 0 }; v.s += p.g.probability!; v.n++; if (p.result === "won") v.w++; b.set(k, v); });
    return [...b.values()].map((v) => ({ p: v.s / v.n, hit: v.w / v.n, n: v.n }));
  }, [settled]);
  const par = (r.data?.parlays ?? []).filter((p) => p.eligible);
  const parSettled = par.filter((p) => p.legs.every((l) => l === "won" || l === "lost" || l === "void"));
  const parWon = parSettled.filter((p) => p.legs.every((l) => l !== "lost")).length;
  const v = (x: string) => (r.data ? x : r.err ? "Unknown" : "…");
  return (
    <>
      <h1 className="page-h">Track Record</h1>
      <p className="muted lede-s">Every verified prediction the Swarm delivered for IMD PICKS since the Intake was deployed, settled automatically against ESPN final scores. Losses stay listed. Only picks recorded on Ethereum before their event started count toward performance; later ones are listed as ineligible.</p>
      {r.loading && <p className="muted" role="status">Reading reports from Ethereum and settling them against ESPN…</p>}
      {r.err && <ReadFailed what="The Track Record" err={r.err} retry={r.retry} />}
      <div className="stats">
        <Stat k="Analyses delivered" v={v(String(r.data?.analyses))} />
        <Stat k="Wins" v={v(String(won))} />
        <Stat k="Losses" v={v(String(settled.length - won))} />
        <Stat k="Voids and no-picks" v={v(String(voids))} />
        <Stat k="Single-pick accuracy" v={r.data ? (settled.length ? pct(won / settled.length, 1) : "n/a") : v("")} />
        <Stat k="Parlays won" v={r.data ? (parSettled.length ? `${parWon}/${parSettled.length}` : "n/a") : v("")} />
        <Stat k="Hypothetical ROI, 1 unit per pick" v={r.data ? (roi.length ? `${roi[roi.length - 1].toFixed(2)} u` : "n/a") : v("")} />
        <Stat k="Ineligible: recorded after start or timing unknown" v={v(String(late))} />
      </div>
      <div className="chart-grid">
        <div className="card"><h2>Accuracy by sport</h2><Bars data={bySport} max={1} empty="No settled picks yet." label="Accuracy by sport" /></div>
        <div className="card"><h2>Probability calibration</h2><Calibration points={calib} empty="Calibration appears after the first settled picks." /></div>
        <div className="card"><h2>Hypothetical ROI over time</h2><Line values={roi} empty="Needs at least two settled picks with a bookmaker price." label="Cumulative units" /></div>
      </div>
      <section className="stack">
        <h2>Every prediction</h2>
        {r.data && preds.length === 0 && <p className="muted">No verified reports delivered yet. Nothing is shown until the Swarm has actually delivered.</p>}
        <ul className="history">{preds.map((p, i) => (
          <li key={i} className="hist-row card">
            <a className="hist-main" href={shareHash(p)}><span>{p.g.label} · {p.g.pick?.selection ?? "No pick"}</span><span className="fine">{p.sport} · Swarm {pct(p.g.probability)} · book {pct(p.g.bookmakerProbability)} · {p.before === null ? "timing unknown, not counted" : p.before ? "recorded before start" : "recorded after start, not counted"}</span></a>
            <span className={`badge ${p.result === "won" ? "s1" : p.result === "lost" ? "s3" : "s4"}`}>{RESULT[p.result]}</span>
          </li>))}
        </ul>
      </section>
      {!!r.data?.unverified.length && (
        <section className="stack">
          <h2>Delivered but not verified</h2>
          <p className="muted">These reports are listed with their receipts and left out of every number above.</p>
          <ul className="history">{r.data.unverified.map(({ a, why }) => (
            <li key={a.requestId} className="hist-row card">
              <a className="hist-main" href={shareHash(a)}><span>{a.games} event{a.games === 1 ? "" : "s"} · block {a.block.toString()}</span><span className="fine">{why}</span></a>
              <Tx h={a.outcome?.tx} label="receipt" />
            </li>))}
          </ul>
        </section>
      )}
    </>
  );
}
const Stat = ({ k, v }: { k: string; v: string }) => <div className="stat card"><span className="stat-v num">{v}</span><span className="fine">{k}</span></div>;

/* ================= Token Economy ================= */
export function Economy() {
  const d = useAsync(async () => {
    const rows = await scanAnalyses();
    const legs = await scanLegs(rows);
    const dead = await publicClient.readContract({ address: IMD, abi: erc20Abi, functionName: "balanceOf", args: [BURN] });
    return { rows, legs, dead };
  }, []);
  const v = (x: string) => (d.data ? x : d.err ? "Unknown" : "…");
  const rows = d.data?.rows ?? [];
  const legs: LegTx[] = d.data?.legs.attributed ?? [];
  const loose: LegTx[] = d.data?.legs.unattributed ?? [];
  const swarm = rows.reduce((s, r) => s + r.amount, 0n);
  const dev = legs.filter((l) => l.to === "developer").reduce((s, l) => s + l.value, 0n);
  const burn = legs.filter((l) => l.to === "burn").reduce((s, l) => s + l.value, 0n);
  return (
    <>
      <h1 className="page-h">Token Economy</h1>
      <p className="muted lede-s">Each analysis costs 1 IMD: 0.50 funds Swarm research, 0.25 goes to the developer and 0.25 is burned. These totals are read from Ethereum, for every IMD PICKS payment since the Intake was deployed.</p>
      {d.loading && <p className="muted" role="status">Reading IMD transfers on Ethereum…</p>}
      {d.err && <ReadFailed what="The IMD PICKS payment ledger" err={d.err} retry={d.retry} />}
      <div className="stats">
        <Stat k="Analyses paid" v={v(String(rows.length))} />
        <Stat k="Completed by the Swarm" v={v(String(rows.filter((r) => r.outcome?.status === 0).length))} />
        <Stat k="IMD to Swarm research" v={v(imd(swarm))} />
        <Stat k="IMD to the developer, bound to a request" v={v(imd(dev))} />
        <Stat k="IMD burned by IMD PICKS, bound to a request" v={v(imd(burn))} />
        <Stat k="All IMD ever at the burn address" v={d.data ? imd(d.data.dead) : v("")} />
      </div>
      <div className="card"><h2>Where 1 IMD goes</h2><Bars data={[{ label: "Swarm research", value: 50, note: "0.50 IMD" }, { label: "Developer", value: 25, note: "0.25 IMD" }, { label: "Burned", value: 25, note: "0.25 IMD" }]} max={50} empty="" label="Split of one payment" /></div>
      <section className="stack">
        <h2>Transfers</h2>
        {d.data && rows.length === 0 && <p className="muted">No IMD PICKS payments yet.</p>}
        <ul className="history">
          {rows.map((r) => <li key={r.tx} className="hist-row card"><span className="hist-main"><span>Swarm research · {imd(r.amount)} IMD</span><span className="fine">block {r.block.toString()} · from {short(r.payer)}</span></span><Tx h={r.tx} /></li>)}
          {legs.map((l) => <li key={l.tx + l.to} className="hist-row card"><span className="hist-main"><span>{l.to === "burn" ? "Burned" : "Developer"} · {imd(l.value)} IMD</span><span className="fine">block {l.block.toString()} · from {short(l.from)} · for request {short(l.requestId!)}</span></span><Tx h={l.tx} /></li>)}
        </ul>
        <p className="fine">Swarm payments are the Intake's own Requested events. A developer or burn transfer is counted only when its transaction names the request it pays for: checkout appends the request id to the transfer's calldata.</p>
      </section>
      {loose.length > 0 && (
        <section className="stack">
          <h2>Unattributed transfers</h2>
          <p className="muted">IMD sent by IMD PICKS payers to the developer or burn address that the chain does not bind to an IMD PICKS request, including legs paid before checkout added the request id. They are left out of every total above.</p>
          <ul className="history">{loose.map((l) => <li key={l.tx + l.to} className="hist-row card"><span className="hist-main"><span>{l.to === "burn" ? "To the burn address" : "To the developer"} · {imd(l.value)} IMD</span><span className="fine">block {l.block.toString()} · from {short(l.from)} · {l.why}</span></span><Tx h={l.tx} /></li>)}</ul>
        </section>
      )}
      <div className="card">
        <h2>Contracts and addresses</h2>
        <dl className="facts">
          <div><dt>IMD token, 18 decimals</dt><dd><a href={etherscan("token", IMD)} target="_blank" rel="noreferrer">{IMD}</a></dd></div>
          <div><dt>IdentityMD Intake v2</dt><dd><a href={etherscan("address", INTAKE)} target="_blank" rel="noreferrer">{INTAKE}</a></dd></div>
          <div><dt>Developer wallet</dt><dd><a href={etherscan("address", DEVELOPER)} target="_blank" rel="noreferrer">{DEVELOPER}</a></dd></div>
          <div><dt>Burn address</dt><dd><a href={etherscan("address", BURN)} target="_blank" rel="noreferrer">{BURN}</a></dd></div>
        </dl>
        <p className="fine">The IMD token has no burn function, and a transfer to the zero address reverts. Sending to the dead address, which no key controls, is the only permanent burn open to a holder.</p>
      </div>
    </>
  );
}

/* ================= My Dashboard ================= */
export function Dashboard() {
  const { address, openSheet, ethBalance, balance } = useWallet();
  const saved = useSaved();
  const slip = useSlip();
  const bals = useAsync(async () => (address ? Promise.all(TOKENS.filter((t) => t.symbol === "USDC" || t.symbol === "USDT").map(async (t) => ({ t, v: await publicClient.readContract({ address: t.address, abi: erc20Abi, functionName: "balanceOf", args: [address as Address] }) }))) : []), [address]);
  const [ver, setVer] = useState(0);
  useEffect(() => {
    if (!address) return;
    const open = ordersOf(address).filter((o) => (o.requestTx && !o.requestOk) || (o.devTx && !o.devOk) || (o.burnTx && !o.burnOk));
    Promise.all(open.map((o) => reconcileOrder(o).then(({ order }) => saveOrder(order)).catch(() => {}))).then(() => open.length && setVer((x) => x + 1));
  }, [address]);
  const orders = address ? ordersOf(address) : [];
  void ver;
  const spent = orders.reduce((s, o) => s + (o.requestOk ? 50n : 0n) + (o.devOk ? 25n : 0n) + (o.burnOk ? 25n : 0n), 0n);
  const txs = orders.flatMap((o) => ([["Approve 0.50 IMD", o.approveTx], ["Swarm 0.50 IMD", o.requestTx], ["Developer 0.25 IMD", o.devTx], ["Burn 0.25 IMD", o.burnTx]] as const).filter(([, h]) => h).map(([l, h]) => ({ l, h: h!, at: o.createdAt })));
  return (
    <>
      <h1 className="page-h">My Dashboard</h1>
      {!address ? <div className="card empty"><p>Connect MetaMask or Rabby to see balances, research and transactions. Saved selections below work without a wallet.</p><button className="btn primary" onClick={() => openSheet(true)}>Connect wallet</button></div> : (
        <div className="stats">
          <Stat k="ETH" v={fmt(ethBalance, 18, 4)} />
          <Stat k="IMD" v={fmt(balance, 18, 3)} />
          {bals.data?.map(({ t, v }) => <Stat key={t.symbol} k={t.symbol} v={fmt(v, t.decimals, 2)} />)}
          <Stat k="Total IMD spent here, confirmed" v={(Number(spent) / 100).toFixed(2)} />
        </div>
      )}
      <section className="stack">
        <h2>Saved selections</h2>
        {saved.length === 0 && <p className="muted">Nothing saved yet. Save a selection from the panel on Sports or My Picks. {slip.length ? `You have ${slip.length} selected now.` : ""}</p>}
        <ul className="history">{saved.map((s) => (
          <li key={s.id} className="hist-row card">
            <span className="hist-main"><span>{s.name}</span><span className="fine">{s.games.length} events · saved {new Date(s.savedAt).toLocaleDateString()}</span></span>
            <span className="row-actions"><button className="btn ghost small" onClick={() => { loadSaved(s); location.hash = "#/picks"; }}>Load</button><button className="btn ghost small" onClick={() => deleteSaved(s.id)} aria-label={`Delete ${s.name}`}>Delete</button></span>
          </li>))}
        </ul>
      </section>
      {address && (
        <>
          <section className="stack"><h2>Research</h2>{orders.length ? <OrderList list={orders} /> : <p className="muted">No analyses paid from {short(address)} in this browser.</p>}</section>
          <section className="stack"><h2>Transactions</h2>
            {txs.length === 0 ? <p className="muted">No IMD PICKS transactions from this browser yet.</p> :
              <ul className="ledger card">{txs.map((t) => <li key={t.h}><span>{t.l} · {new Date(t.at).toLocaleDateString()}</span><Tx h={t.h} /></li>)}</ul>}
            <p className="fine">Swaps are listed on <a href={etherscan("address", address)} target="_blank" rel="noreferrer">Etherscan for {short(address)}</a>.</p>
          </section>
        </>
      )}
    </>
  );
}

/* ================= How It Works ================= */
export function How() {
  return (
    <>
      <h1 className="page-h">How It Works</h1>
      <div className="steps">
        <div className="card step"><span className="step-n num">1</span><h2>Get a wallet</h2><p>Install <a href="https://metamask.io/download/" target="_blank" rel="noreferrer">MetaMask</a> or <a href="https://rabby.io/" target="_blank" rel="noreferrer">Rabby</a>. Write the recovery phrase on paper. Nobody from IMD PICKS will ever ask for it.</p></div>
        <div className="card step"><span className="step-n num">2</span><h2>Add some ETH</h2><p>Buy ETH on an exchange and send it to your wallet on Ethereum Mainnet. ETH pays network fees, usually a few dollars per transaction.</p></div>
        <div className="card step"><span className="step-n num">3</span><h2>Swap for IMD</h2><p>Open <a href="#/swap">Swap</a>, connect, pick ETH to IMD, check the minimum received and confirm. 1 IMD buys one analysis.</p></div>
        <div className="card step"><span className="step-n num">4</span><h2>Select events</h2><p>On <a href="#/sports">Sports</a>, add 1 to 14 events from any sports. Filter by sport and date or search a name.</p></div>
        <div className="card step"><span className="step-n num">5</span><h2>Pay and wait</h2><p>Confirm four wallet prompts: approve 0.50 IMD, open the Swarm job, pay the developer, burn. Research usually takes minutes to hours.</p></div>
        <div className="card step"><span className="step-n num">6</span><h2>Read the results</h2><p>Each event gets the Swarm's own probability next to the bookmaker's, the edge, confidence, arguments for and against, and sources. Sometimes the answer is no pick.</p></div>
      </div>
      <div className="card"><h2>What the Swarm does</h2><p>The IMD Swarm is a network of AI agents run by IdentityMD. Your 0.50 IMD buys one job through the IdentityMD Intake contract. The brief asks for sport specialists, a statistical model, an advocate for each side and a critical reviewer, and it covers injuries, form, opponent quality, fatigue, travel, weather, tactics, coaching, motivation, news and expert opinion. How many agents take part is decided by the Swarm and the budget; the page shows the count only when the report states it.</p></div>
      <div className="card"><h2>Not available</h2><ul className="dots">
        <li>Automatic refunds once a Swarm job is open. No escrow contract is deployed, so a failed job is flagged with its receipts instead.</li>
        <li>WalletConnect and Coinbase Smart Wallet. MetaMask and Rabby connect directly; on a phone, open the site in the MetaMask or Coinbase Wallet browser.</li>
        <li>Bookmaker odds beyond what ESPN publishes, usually one DraftKings line. Events without a line show none.</li>
        <li>Settlement of markets other than winner picks (moneyline, match winner, match result). Handicaps, spreads, totals and props are marked for manual settlement, never guessed.</li>
        <li>Lifetime history beyond what public RPCs serve. The archive is read from the Intake's deployment block; if a range cannot be read, the page says so and offers Retry instead of showing zero.</li>
      </ul></div>
      <Safe />
    </>
  );
}

export function Safe() {
  return (
    <section className="stack" aria-labelledby="safe-h">
      <h2 id="safe-h">Play responsibly</h2>
      <div className="card"><p>IMD PICKS is research, not betting advice, and it takes no bets. Probabilities are estimates and upsets happen. There is no guarantee of profit, and past results do not predict future ones. You must be 18 or older, or the legal age for sports betting where you live, and follow your local laws. Never stake money you need.</p>
        <p>Need help? Call or text 1-800-GAMBLER (US), or visit <a href="https://www.ncpgambling.org/help-treatment/" target="_blank" rel="noreferrer">NCPG</a>, <a href="https://www.begambleaware.org/" target="_blank" rel="noreferrer">BeGambleAware</a> or <a href="https://www.gamblingtherapy.org/" target="_blank" rel="noreferrer">Gambling Therapy</a>.</p></div>
      <div className="card"><p>Your wallet stays yours. The site never asks for a recovery phrase or private key. Approvals are for the exact amount of one payment or one swap. Revoke any approval at <a href="https://revoke.cash" target="_blank" rel="noreferrer">revoke.cash</a>.</p>
        <p className="fine">Schedules, records, logos and odds come from ESPN's public site API and stay the property of their owners. Photos from Unsplash under the Unsplash License.</p></div>
    </section>
  );
}
