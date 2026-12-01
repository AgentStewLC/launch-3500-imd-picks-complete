// V16.7.1 revision regressions. Run from web/: node --test tests/v1671-revision.test.mjs
// - a paid request whose Intake entry names no job reads "Waiting for Swarm admission", never "researching";
// - a job API answer with no state reads "Job status unavailable", never "researching";
// - the checkout sheet and the reopened order share one status function and one copy function;
// - a refused order without an admitted job shows no completed research step;
// - the selection dock stays mounted (hidden) while checkout is open, and its opener gets focus back.
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v1671-"));
const load = async (rel) => { const out = await build({ entryPoints: [join(here, rel)], bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic" }); const f = join(dir, rel.replace(/[^a-z0-9]/gi, "_") + ".mjs"); writeFileSync(f, out.outputFiles[0].text); return import(pathToFileURL(f).href); };
const { swarmStatus, swarmLine, jobInfo, isRunning, settled } = await load("../src/explorer.ts");
const src = (f) => readFileSync(join(here, "../src", f), "utf8");

const INTAKE = "0xa43e6f75ee006411f79ac1c84120606c2330de82";
const REQ = "0x2e341e897474621ea0d35169e4af117a7795c1d37765cc3d55ab5d3968d50c77";
const JOB = "c1696dd8-32fb-4ed8-8153-3234d190c61c";
// A fetcher answering the Intake API with `entries` and the job API with `job` (HTTP 200).
const api = (entries, job) => async (url) => new Response(JSON.stringify(String(url).includes("/jobs/") ? job : { chainId: 1, entries }), { status: 200 });
const t = (k, v = {}) => k.replace(/\{(\w+)\}/g, (_, n) => String(v[n]));
const admitted = { kind: "request", intake: INTAKE, requestId: REQ, state: "admitted", admission: { result: { jobId: JOB } } };

test("V16.7.1: Intake 'received' with admission null is waiting for admission, not research", async () => {
  const sw = await swarmStatus("0x55", REQ, api([{ kind: "request", intake: INTAKE, requestId: REQ, state: "received", admission: null }]), INTAKE);
  assert.deepEqual(sw, { st: "pending" });
  assert.equal(swarmLine(t, sw), "Payment confirmed. Waiting for Swarm admission.");
  assert.doesNotMatch(swarmLine(t, sw), /research/i);
  assert.equal(settled(sw), false, "keeps polling");
});

test("V16.7.1: Intake 'refused' with admission null is a refusal, and settled", async () => {
  const sw = await swarmStatus("0x55", REQ, api([{ kind: "request", intake: INTAKE, requestId: REQ, state: "refused", reason: "body_invalid", detail: "objective too big", admission: null }]), INTAKE);
  assert.deepEqual(sw, { st: "refused", detail: "objective too big" });
  assert.match(swarmLine(t, sw), /did not admit this job: objective too big/);
  assert.equal(settled(sw), true);
});

test("V16.7.1: job API HTTP 200 {} reads 'Job status unavailable', never researching", async () => {
  assert.equal((await jobInfo(JOB, api([], {}))).state, undefined);
  const sw = await swarmStatus("0x55", REQ, api([admitted], {}), INTAKE);
  assert.deepEqual(sw, { st: "admitted", jobId: JOB, state: undefined });
  assert.equal(swarmLine(t, sw), "The Swarm admitted job c1696dd8. Job status unavailable.");
  assert.equal(settled(sw), false);
});

test("V16.7.1: only a recognized running state reads as research", async () => {
  const run = await swarmStatus("0x55", REQ, api([admitted], { state: "executing" }), INTAKE);
  assert.equal(swarmLine(t, run), "The Swarm admitted job c1696dd8 and is researching…");
  for (const s of ["queued", "planning", "unknown", "blocked", "completed"]) {
    const sw = await swarmStatus("0x55", REQ, api([admitted], { state: s }), INTAKE);
    assert.equal(swarmLine(t, sw), `The Swarm admitted job c1696dd8. Job status: ${s}.`);
  }
  assert.equal(isRunning(undefined), false); assert.equal(isRunning("unknown"), false); assert.equal(isRunning("EXECUTING"), true);
  const bad = await swarmStatus("0x55", REQ, async (u) => (String(u).includes("/jobs/") ? new Response("", { status: 500 }) : api([admitted], {})(u)), INTAKE);
  assert.equal(swarmLine(t, bad), "The Swarm admitted job c1696dd8. Its status could not be read right now.");
  const down = await swarmStatus("0x55", REQ, async () => new Response("", { status: 503 }), INTAKE);
  assert.deepEqual(down, { st: "intake-error" });
});

test("V16.7.1: the checkout sheet and the reopened order share the status and its copy", () => {
  const a = src("atomic.tsx"), p = src("pages.tsx");
  assert.match(a, /await swarmStatus\(tx, requestId\)/); assert.match(a, /swarmLine\(t, p\)/);
  assert.match(p, /useSwarmStatus\(a\.data\?\.tx, requestId,/); assert.match(p, /const line = swarmLine\(t, sw\);/);
  assert.match(p, /<Waiting paidAt=\{paidAt\.data\} sw=\{sw\} \/>/);
  assert.ok(!p.includes('t("Researching for {x}.'), "time since payment is no longer worded as research time");
  assert.match(p, /Paid \{x\} ago\./);
});

test("V16.7.1: a refused order without an admitted job has no completed research step", () => {
  const p = src("pages.tsx");
  const steps = p.slice(p.indexOf("const steps: { label: string;"), p.indexOf("void copied; void setCopied;"));
  assert.ok(!/label: "Swarm researching", done: !!x\.outcome/.test(steps), "the old 'done when any outcome exists' step is gone");
  assert.match(steps, /x\.outcome\?\.status === 0 \? \[\{ label: "Swarm researching", done: true \}\]/);
  assert.match(steps, /sw\?\.st === "admitted" \? \[\{ label: "Admitted by the Swarm as job \{id\}"/);
  assert.match(steps, /: x\.outcome \? \[\] : \[\{ label: "Admitted by the Swarm", done: false \}\]/);
});

test("V16.7.1: the dock stays mounted while checkout is open and its opener gets focus back", () => {
  const m = src("main.tsx");
  assert.ok(!m.includes("slip.length > 0 && !pay &&"), "the dock is no longer unmounted by checkout");
  assert.match(m, /className="dock" role="region" aria-label=\{t\("Selection"\)\} hidden=\{pay\}/);
  assert.match(m, /if \(el\.isConnected && !el\.closest\("\[inert\],\[hidden\]"\)\) el\.focus\(\)/);
  assert.match(src("styles.css"), /\.dock\[hidden\]\{display:none\}/);
});
