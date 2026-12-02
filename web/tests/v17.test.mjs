// V17 regressions: the single-stage native research brief (fixes the failed two-stage job 2ca87b37), schema 5 and the
// recovered stage-1 research of that job. Run from web/: node --test tests/v17.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v17-"));
const load = async (rel) => { const out = await build({ entryPoints: [join(here, rel)], bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, loader: { ".woff2": "empty", ".css": "empty" } }); const f = join(dir, rel.replace(/\W/g, "_") + ".mjs"); writeFileSync(f, out.outputFiles[0].text); return import(pathToFileURL(f).href); };
const O = await load("../src/orders.ts");
const R = await load("../src/engine/report.ts");
const RC = await load("../src/recovered.ts");
const { eventsOf } = await load("../src/swarm.ts");

const SPORTS = [["Hockey", "hockey/nhl", "NHL"], ["American football", "football/nfl", "NFL"], ["Football", "soccer/eng.1", "Premier League"], ["Tennis", "tennis/atp", "ATP"], ["MMA", "mma/ufc", "UFC"], ["Basketball", "basketball/nba", "NBA"], ["Baseball", "baseball/mlb", "MLB"]];
const slip = (n) => Array.from({ length: n }, (_, i) => { const [sport, path, name] = SPORTS[i % SPORTS.length]; return { key: `k${String(i).padStart(2, "0")}`, label: `Team Alpha ${i} at Team Bravo ${i}`, start: "2026-12-04T00:00:00Z", espnId: String(401892800 + i), league: { name, path, sport }, odds: { provider: "ESPN BET", home: -150, away: 130 } }; });
const FB = "value picks 2 won, 0 lost, 25 void or no pick; mean stated probability 73.2% vs hit rate 100.0%; Brier 0.180.";

test("V18.1 brief: three native research-report stages (two specialists, one reviewer), two named outputs, research.md not declared", () => {
  for (const n of [1, 4, 14]) {
    const j = O.jobBody(slip(n), "", FB, "hi");
    const b = JSON.parse(j.body);
    assert.equal(j.fits, true, `fits at ${n}`);
    assert.equal(b.shape, "chain"); assert.equal(b.steps.length, 3); assert.ok(b.steps.every((x) => x.skill === "research-report"));
    assert.match(b.steps[0].objective, /specialist-stats\.md/); assert.match(b.steps[1].objective, /specialist-markets\.md/); assert.match(b.steps[2].objective, /read both specialist files, challenge them/);
    assert.ok(!b.steps[0].objective.includes("report.json") && !b.steps[1].objective.includes("report.json"), "specialists never write the named outputs");
    assert.deepEqual(b.outputs.map((o) => o.path), ["artifacts/report.md", "artifacts/report.json"]);
    assert.ok(!j.body.includes("research.md"), "no stage writes or declares research.md");
    assert.equal(O.validatePayload(j.body, n), null);
    assert.equal(eventsOf(j.body).length, n);
    assert.ok(j.limits.chars <= O.PAYLOAD_MAX);
  }
});
test("new brief carries the owner's template, the force-add fix, time reservation and progressive saving", () => {
  const b = JSON.parse(O.jobBody(slip(3), "", FB, "en").body);
  const all = b.objective + "\n" + b.steps.map((x) => x.objective).join("\n");
  for (const s of ["Quality over quantity", "Never fabricate information", "BET or NO BET", "Always provide meaningful forecasts even when NO BET is recommended", "Explain parlay correlation and risk", "git add -f artifacts/report.md artifacts/report.json", "Research <=60% of your time", "Commit after each event", "never claim an agent that did not run", R.REPORT_SCHEMA])
    assert.ok(all.includes(s), s);
  for (const s of ["16-row factor table", "attempts table", "16 master factors"]) assert.ok(!all.includes(s), `dropped: ${s}`);
});
test("old versus new brief (same slips): fewer stages, outputs and required tables; both within the hard cap", () => {
  for (const n of [1, 4, 14]) {
    const a = O.jobBody(slip(n), "", FB, "hi"), b = O.legacyJobBody(slip(n), "", FB, "hi");
    const ja = JSON.parse(a.body), jb = JSON.parse(b.body);
    assert.equal(jb.steps.length, 2); assert.equal(ja.steps.length, 3);
    assert.equal(jb.outputs.length, 3); assert.equal(ja.outputs.length, 2);
    assert.ok(a.limits.chars <= O.PAYLOAD_MAX && b.limits.chars <= O.PAYLOAD_MAX);
    console.log(`brief n=${n}: old ${b.limits.chars} chars (level ${b.level}, 2 stages, 3 outputs, 16 factors + attempts per event); new ${a.limits.chars} chars (level ${a.level}, 3 stages, 2 outputs)`);
  }
});
test("schema 5: attempts and factors optional, still checked when delivered; schema 4 unchanged", () => {
  const base = { reportId: "r", modelVersion: "m", createdAt: "2026-12-02T00:00:00Z", deliveredAt: "2026-12-02T00:00:00Z", event: { id: "hockey:espn:1", sport: "hockey", name: "A at B", start: "2026-12-04T00:00:00Z", participants: [{ id: "a", name: "A" }, { id: "b", name: "B" }] },
    markets: [R.finishMarket ? R.finishMarket({ id: "ml", kind: "moneyline", label: "Moneyline", settlement: "full game", outcomes: [{ id: "a", label: "A", p: 0.56, interval: [0.48, 0.64] }, { id: "b", label: "B", p: 0.44, interval: [0.36, 0.52] }], confidence: "medium", evidenceQuality: "moderate", verdict: "probability-only", supporting: ["x"], opposing: ["y"], risks: ["z"] }) : null].filter(Boolean),
    primary: { marketId: "ml", outcomeId: "a", why: "form" }, sources: [{ url: "https://example.org/a", fetchedAt: "2026-12-02T00:00:00Z", kind: "stats" }], agents: [{ role: "r", model: "m", participated: true }], timing: "pre-event", disclaimer: "d" };
  if (!base.markets.length) return;
  const v5 = R.validate({ ...base, schema: R.REPORT_SCHEMA });
  assert.ok(!v5.some((e) => /^attempts|^factors/.test(e)), v5.join("; "));
  const v4 = R.validate({ ...base, schema: R.REPORT_SCHEMA_V4 });
  assert.ok(v4.some((e) => /^attempts/.test(e)) && v4.some((e) => /^factors/.test(e)));
  assert.ok(R.validate({ ...base, schema: R.REPORT_SCHEMA, factors: [{ id: "momentum", status: "checked" }] }).some((e) => /factors\/momentum/.test(e)));
  assert.ok(R.parseBundle({ schema: R.REPORT_SCHEMA, reports: [] }));
});
test("recovered job 2ca87b37: bytes match the manifest and become four cards with forecasts and NO BET verdicts", () => {
  const root = join(here, "../public/recovered/2ca87b37-1f36-4fad-a9c5-abc236b42cdf/");
  const md = readFileSync(root + "research.md", "utf8");
  const man = JSON.parse(readFileSync(root + "manifest.json", "utf8"));
  assert.equal(createHash("sha256").update(md).digest("hex"), man.files["research.md"].sha256);
  const doc = RC.recoveredDoc(md, man);
  assert.equal(doc.events.length, 4);
  for (const e of doc.events) {
    assert.ok(e.primary && typeof e.primary.probability === "number", `${e.label}: primary with probability`);
    assert.equal(e.verdict, "no-pick", `${e.label}: NO BET (stage 1 recommended zero legs)`);
    assert.ok(e.prices.some((p) => typeof p.probability === "number"), `${e.label}: estimates`);
    assert.ok(e.start && e.league === "NHL");
  }
  assert.equal(doc.events[0].primary.selection, "Florida Panthers");
  assert.equal(doc.events[0].primary.probability, 0.56);
});
