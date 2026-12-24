/**
 * V17: the recovered-research page (#/recovered/<jobId>). Shows paid research a Swarm job produced before it stopped,
 * through the same report dashboard and PDF as a delivered report, under a clear "partial" status. The file is fetched
 * from this build, re-hashed and compared with its manifest; on a mismatch nothing is parsed or shown as a report.
 */
import { useEffect, useMemo, useState } from "react";
import { useT } from "./i18n";
import { PdfStatus, ReportDashboard, usePdfExport } from "./reportdash";
import { reportPicks } from "./toppicks";
import { downloadReportPdf, downloadTextPdf } from "./reportpdf";
import { FETCH_TIMEOUT_MS } from "./swarm";
import { recoveredDoc, RECOVERED, sha256Hex, type RecoveryManifest } from "./recovered";

type State = { st: "loading" } | { st: "missing" } | { st: "error"; why: string } | { st: "ok"; man: RecoveryManifest; md: string };

/**
 * V20.1: one recovered file under a deadline (headers and body) with its HTTP status checked, cancelled with the page.
 * A stalled request ends in "Recovered research unavailable" with Retry instead of loading forever.
 */
async function fetchText(url: string, stop: AbortSignal, ms = FETCH_TIMEOUT_MS) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(new Error(`timed out after ${ms / 1000}s`)), ms);
  const off = () => ctl.abort(stop.reason);
  stop.addEventListener("abort", off);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: "no-store" });
    if (!r.ok) throw new Error(`${url.split("/").pop()} HTTP ${r.status}`);
    return await r.text();
  } catch (e) { throw ctl.signal.aborted && ctl.signal.reason instanceof Error ? ctl.signal.reason : e; }
  finally { clearTimeout(timer); stop.removeEventListener("abort", off); }
}

const save = (name: string, text: string, type: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

export function RecoveredResearch({ jobId }: { jobId: string }) {
  const t = useT();
  const id = jobId.toLowerCase();
  const [s, set] = useState<State>({ st: "loading" });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    const entry = RECOVERED[id];
    if (!entry) { set({ st: "missing" }); return; }
    let stop = false;
    const ctl = new AbortController();
    set({ st: "loading" });
    (async () => {
      const base = `./recovered/${id}/`;
      const man = JSON.parse(await fetchText(`${base}manifest.json`, ctl.signal)) as RecoveryManifest;
      const md = await fetchText(`${base}${entry.file}`, ctl.signal);
      const want = man.files[entry.file]?.sha256;
      const got = await sha256Hex(md);
      if (stop) return;
      if (!want || got !== want) set({ st: "error", why: t("The recovered file does not match its recorded SHA-256, so it is not shown.") });
      else set({ st: "ok", man, md });
    })().catch((e) => { if (!stop) set({ st: "error", why: String((e as Error)?.message ?? e) }); });
    return () => { stop = true; ctl.abort(new Error("page closed")); };
  }, [id, tries]); // eslint-disable-line
  const doc = useMemo(() => (s.st === "ok" ? recoveredDoc(s.md, s.man) : null), [s]);
  // V19.2: the page shows a short display title; the file's own (long) title moves into Recovery details.
  const shown = useMemo(() => (doc ? { ...doc, title: undefined } : null), [doc]);
  const title = t("Recovered Swarm report");
  const verify = s.st === "ok" ? t("Partial: stage-1 research recovered from IMD job {x}; bundle SHA-256 {h}. Not verified by a second stage.", { x: id.slice(0, 8), h: s.man.bundle.sha256.slice(0, 16) }) : "";
  const full = usePdfExport(s.st === "ok" && doc ? () => downloadTextPdf(s.md, {
    fileName: `IMD-PICKS-recovered-${id.slice(0, 8)}-full-research.pdf`, requestId: `job ${id}`, title, verify, summary: reportPicks(doc), preliminary: true,
  }) : undefined);
  if (s.st === "loading") return <section className="card" aria-busy="true"><p>{t("Loading recovered research…")}</p></section>;
  if (s.st === "missing") return <section className="card"><h1>{t("No recovered research")}</h1><p>{t("This build holds no recovered research for job {x}.", { x: id.slice(0, 8) })}</p><a className="btn small" href="#/mine">{t("My Research")}</a></section>;
  if (s.st === "error") return <section className="card"><h1>{t("Recovered research unavailable")}</h1><p className="note err" role="alert">{s.why}</p><button type="button" className="btn primary small" onClick={() => setTries((n) => n + 1)}>{t("Retry")}</button></section>;
  const { man } = s;
  const leagues = [...new Set(doc!.events.map((e) => e.league).filter(Boolean))].join(", ");
  const source = doc!.title ?? (leagues ? t("Recovered research · {n} events · {l}", { n: doc!.events.length, l: leagues }) : t("Recovered research · {n} events", { n: doc!.events.length }));
  const onPdf = () => downloadReportPdf(doc!, { compact: true, dashboardId: `report-job-${id}`, fileName: `IMD-PICKS-recovered-${id.slice(0, 8)}.pdf`, requestId: `job ${id}`, title, verify,
    leagues: doc!.events.map((e) => e.league), starts: doc!.events.map((e) => e.start), preliminary: true });
  return (
    <>
      <ReportDashboard doc={shown!} title={title} reportId={`job-${id}`} onPdf={onPdf} printable={false} preliminary
        share={<div className="no-print"><button className="btn ghost small" disabled={full.state === "busy"} aria-busy={full.state === "busy"} onClick={() => full.run("full")}>{t(full.state === "busy" ? "Preparing PDF…" : "Full Research PDF")}</button><PdfStatus x={full} at="full" printable={false} /></div>}
        status={<span className="warn-t recovered-status">{t("Preliminary, unverified")}</span>} />
      {/* V19.1: job, integrity and original files sit under "Recovery details", after the picks, so the first phone
          screen holds the title, the preliminary status, Download PDF and BEST PICK #1. */}
      <details className="card rpanel recovered-details">
        <summary><span>{t("Recovery details")}</span></summary>
        <div className="rpanel-body">
        <p className="note warn recovered-status" role="status">{t("Preliminary research recovered. Verification did not run. No wager recommended.")}</p>
        <p>{t("The Swarm finished the research stage, then the job stopped before its verification stage. Nothing was lost and nothing is charged again. Forecasts below are the research stage's own preliminary estimates; no wager is recommended.")}</p>
        <dl className="facts">
            <div><dt>{t("Original title")}</dt><dd className="wrap">{source}</dd></div>
            <div><dt>{t("Job")}</dt><dd><a href={man.explorer} target="_blank" rel="noreferrer">{id}</a></dd></div>
            <div><dt>{t("Job status")}</dt><dd>{man.jobState} · {t("research stage accepted (attempt {n}); verification stage did not start", { n: man.stage.attempt })}</dd></div>
            <div><dt>{t("Why it stopped")}</dt><dd className="wrap">{man.blockedReason}</dd></div>
            <div><dt>{t("Integrity")}</dt><dd className="wrap">{t("Bundle SHA-256 {h} matches the IMD record; file hash re-checked in your browser.", { h: man.bundle.sha256.slice(0, 16) + "…" })}</dd></div>
          </dl>
          <div className="row-actions no-print">
            <button className="btn small" onClick={() => save(`IMD-PICKS-recovered-${id.slice(0, 8)}.json`, JSON.stringify({ manifest: man, events: doc!.events.map(({ md, ...e }) => e) }, null, 2), "application/json")}>{t("Download JSON")}</button>
            <button className="btn small" onClick={() => save(`IMD-PICKS-research-${id.slice(0, 8)}.md`, s.md, "text/markdown")}>{t("Original research file")}</button>
          </div>
        </div>
      </details>
    </>
  );
}
