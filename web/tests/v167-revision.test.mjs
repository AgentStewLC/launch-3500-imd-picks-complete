// V16.7 revision regressions. Run from web/: node --test tests/v167-revision.test.mjs
// - the atomic checkout gate never opens on a Worker answer in legacy escrow mode;
// - the Intake API lookup reports a paid request with no admitted job as pending / refused, never as research;
// - ReportView renders no predictions, follow-up answers or prediction exports from bytes whose hash did not verify;
// - ResearchView instances are keyed per request, so a retried download cannot appear under another request.
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v167-"));
const load = async (rel) => { const out = await build({ entryPoints: [join(here, rel)], bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic" }); const f = join(dir, rel.replace(/[^a-z0-9]/gi, "_") + ".mjs"); writeFileSync(f, out.outputFiles[0].text); return import(pathToFileURL(f).href); };
const { parseCapacity, capacityOpen } = await load("../src/capacity.ts");
const { intakeStatus } = await load("../src/explorer.ts");
const src = (f) => readFileSync(join(here, "../src", f), "utf8");

test("V16.7: an accepting answer in escrow mode never opens the atomic checkout", () => {
  const now = 1764619800000;
  const esc = parseCapacity({ mode: "escrow", accepting: true, reasons: [], queue: 0, maxOpen: 8, at: now }, now);
  assert.equal(capacityOpen(esc, now), false);
  assert.ok(esc.reasons.includes("worker-escrow-mode"));
  assert.equal(capacityOpen({ ...esc, reasons: [], accepting: true }, now), false, "mode itself is checked, not only reasons");
  const atomic = parseCapacity({ mode: "atomic", accepting: true, reasons: [], queue: 0, maxOpen: 8, at: now }, now);
  assert.equal(capacityOpen(atomic, now), true);
  assert.match(src("atomic.tsx"), /"worker-escrow-mode": "The settlement Worker is in legacy escrow mode\. New orders are paused"/);
});

const INTAKE = "0xa43e6f75ee006411f79ac1c84120606c2330de82";
const REQ = "0x2e341e897474621ea0d35169e4af117a7795c1d37765cc3d55ab5d3968d50c77";
const api = (entries, status = 200) => async () => new Response(JSON.stringify({ chainId: 1, entries }), { status });
test("V16.7: Intake status names admission only when the API names the job", async () => {
  // Shape of GET https://api.imd.fun/intake/1/0x55a96d…8152 (refused, admission null).
  const refused = await intakeStatus("0x55", REQ, api([{ kind: "request", intake: INTAKE, requestId: REQ, state: "refused", reason: "body_invalid", detail: "objective too big", admission: null }]), INTAKE);
  assert.deepEqual([refused.found, refused.state, refused.jobId], [true, "refused", null]);
  const pending = await intakeStatus("0x55", REQ, api([{ kind: "request", intake: INTAKE, requestId: REQ, state: "received", admission: null }]), INTAKE);
  assert.equal(pending.jobId, null);
  const other = await intakeStatus("0x55", REQ, api([{ kind: "request", intake: "0x" + "1".repeat(40), requestId: REQ, state: "admitted", admission: { result: { jobId: "77093dab-0000-4000-8000-000000000000" } } }]), INTAKE);
  assert.equal(other.found, false, "another Intake's entry is ignored");
  const ok = await intakeStatus("0x55", REQ, api([{ kind: "request", intake: INTAKE, requestId: REQ, state: "admitted", admission: { result: { jobId: "77093DAB-0000-4000-8000-000000000000" } } }]), INTAKE);
  assert.equal(ok.jobId, "77093dab-0000-4000-8000-000000000000");
  await assert.rejects(intakeStatus("0x55", REQ, api([], 503), INTAKE));
});

test("V16.7: checkout progress copy never claims research before the job API reports it", () => {
  const s = src("atomic.tsx");
  assert.ok(!s.includes('t("The Swarm is researching…")'), "the old unconditional research line is gone");
  assert.match(s, /Payment confirmed\. Waiting for Swarm admission\./);
  assert.match(s, /const running = p\?\.st === "admitted" && !p\.err && isRunning\(p\.state\)/, "V16.7.1: only a recognized running state reads as research");
  assert.match(s, /st: "chain-error"/); assert.match(src("explorer.ts"), /st: "intake-error"/, "V16.7.1: shared with the order page");
  assert.match(s, /!sheet && onClose\(\)/, "Escape closes checkout only when the wallet chooser is not on top");
  assert.match(s, /Request declined in the wallet\. Switch to Ethereum to continue\./);
});

test("V16.7: report data and retries are bound to verified bytes of the exact request", () => {
  const s = src("pages.tsx");
  const rv = s.slice(s.indexOf("export function ReportView("), s.indexOf("/** Labels a verified report"));
  assert.match(rv, /const json = f\.jsonOk \? f\.json : undefined;/);
  const after = rv.slice(rv.indexOf("const json = f.jsonOk"));
  const raw = after.match(/f\.json[?.!]/g) ?? [];
  assert.equal(raw.length, 0, `no raw f.json reads after the gate: ${raw.join(",")}`);
  assert.match(s, /key=\{`\$\{address\.toLowerCase\(\)\}:\$\{requestId\.toLowerCase\(\)\}:\$\{block\}`\}/);
  assert.match(s, /fixed && fixed\.key === repKey \? fixed\.f : rep0\.data/);
});

// Server-rendered ReportView with the reviewer's fixture: wrong-hash bytes must render no Swarm data.
const renderReport = async () => {
  const contents = `import { renderToStaticMarkup } from "react-dom/server.browser"; import { createElement as h } from "react"; import { ReportView } from "./src/pages.tsx";
export const render = (f) => renderToStaticMarkup(h(ReportView, { f, events: [], title: "T", requestId: "0x" + "1".repeat(64) }));`;
  const out = await build({ stdin: { contents, resolveDir: join(here, ".."), loader: "tsx" }, bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic" });
  const f = join(dir, "reportview.mjs"); writeFileSync(f, out.outputFiles[0].text);
  return (await import(pathToFileURL(f).href)).render;
};
const fixture = { games: [{ label: "Fixture Away at Fixture Home", league: "NBA", verdict: "pick", pick: { market: "Moneyline", selection: "Fixture Home" }, probability: 0.93 }], followUp: "Unverified fixture answer" };
test("V16.7: ReportView shows no predictions, answers or exports from unverified bytes", async () => {
  const render = await renderReport();
  const bad = render({ json: fixture, text: JSON.stringify(fixture), url: "https://example.invalid/report.json", hashOk: false, jsonOk: false, jsonSource: "hashed" });
  for (const k of ["93.0", "Unverified fixture answer", "Answer to the follow-up question", "Download predictions", "structured report", "Fixture Home", "Download original research"]) assert.ok(!bad.includes(k), `unverified render contains ${k}`);
  assert.match(bad, /does not match its on-chain hash/);
  const good = render({ json: fixture, url: "https://example.invalid/report.json", hashOk: true, jsonOk: true, jsonSource: "hashed" });
  for (const k of ["Fixture Home", "Unverified fixture answer", "Download predictions"]) assert.ok(good.includes(k), `verified render lacks ${k}`);
});
