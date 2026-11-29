// Health monitor. Polls each CHECKS entry ("name=url,name=url") every MONITOR_INTERVAL_MS (default 60 s), writes the
// combined result to STATUS_FILE atomically, and POSTs {text} to ALERT_WEBHOOK_URL (Slack/Discord/ntfy-compatible
// JSON) when a check changes between ok and failing. `--once` runs one round and exits 1 if any check fails.
import fs from "node:fs";
import path from "node:path";

const checks = (process.env.CHECKS ?? "").split(",").filter(Boolean).map((c) => { const i = c.indexOf("="); return { name: c.slice(0, i), url: c.slice(i + 1) }; });
const file = process.env.STATUS_FILE ?? "status.json";
const hook = process.env.ALERT_WEBHOOK_URL || "";
const every = Number(process.env.MONITOR_INTERVAL_MS ?? 60_000);
const last = new Map();

async function probe(c) {
  const t0 = Date.now();
  try {
    const r = await fetch(c.url, { signal: AbortSignal.timeout(10_000) });
    let body = null; try { body = await r.json(); } catch {}
    return { name: c.name, ok: r.ok, status: r.status, ms: Date.now() - t0, body };
  } catch (e) { return { name: c.name, ok: false, status: 0, ms: Date.now() - t0, error: String(e?.message ?? e) }; }
}
async function alert(text) {
  if (!hook) return;
  try { await fetch(hook, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, content: text }), signal: AbortSignal.timeout(10_000) }); } catch (e) { console.error("alert failed:", e?.message ?? e); }
}
export async function round() {
  const results = await Promise.all(checks.map(probe));
  for (const r of results) {
    const prev = last.get(r.name);
    if (prev !== undefined && prev !== r.ok) await alert(`IMD PICKS backend: ${r.name} is ${r.ok ? "healthy again" : `FAILING (HTTP ${r.status}${r.error ? `, ${r.error}` : ""})`}`);
    last.set(r.name, r.ok);
  }
  const status = { at: new Date().toISOString(), ok: results.every((r) => r.ok), checks: results };
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file + ".tmp", JSON.stringify(status, null, 1)); fs.renameSync(file + ".tmp", file);
  console.log(status.at, status.ok ? "all checks ok" : "FAILING: " + results.filter((r) => !r.ok).map((r) => r.name).join(", "));
  return status;
}
if (process.argv.includes("--once")) { const s = await round(); process.exit(s.ok ? 0 : 1); }
else { await round(); setInterval(() => void round(), every); }
