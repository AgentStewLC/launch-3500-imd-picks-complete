// V21.2 (revision of V21.1): one test per review finding. Run from web/: node --test tests/v212-revision.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v212-"));
const store = new Map();
globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
globalThis.document ??= { documentElement: {} };
const out = await build({ stdin: { contents: `export { calibrationRecord, primarySample, relevantRecord, metrics } from "./src/forecastReview"; export { reportOfJson, isPicksBody, canonicalGame } from "./src/swarm"; export { jobBody, PAYLOAD_MAX, REPORT_LANGS, eventsOfBody, questionOf, validatePayload } from "./src/orders"; export { hasEntry, setLang, tr } from "./src/i18n";`, resolveDir: join(here, ".."), loader: "ts" },
  bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", loader: { ".woff2": "empty", ".webp": "empty", ".jpg": "empty", ".css": "empty" } });
const f = join(dir, "b.mjs"); writeFileSync(f, out.outputFiles[0].text); const m = await import(pathToFileURL(f).href);
const json = JSON.parse(readFileSync(join(here, "fixtures/job-0189caff/report.json"), "utf8"));

test("a primary market's forecast-only verdict survives an omitted event-level decision", () => {
  for (const marketVerdict of ["probability-only", "no-pick", "pick"]) {
    const raw = structuredClone(json.reports[0]);
    delete raw.eventVerdict;delete raw.primary.tier;
    const market = raw.markets.find(x => x.id === raw.primary.marketId);
    market.verdict = marketVerdict;
    const outcome = market.outcomes.find(x => x.id === raw.primary.outcomeId);
    const before = JSON.stringify(raw);
    const canonical = m.canonicalGame(raw);
    const flattened = m.reportOfJson({ schema: json.schema, reports: [raw] }).games[0];
    for (const game of [canonical, flattened]) {
      assert.equal(game.verdict, marketVerdict === "pick" ? "pick" : "no-pick");
      assert.equal(game.pick.selection, outcome.label);
      assert.equal(game.probability, outcome.p);
      assert.equal(game.confidence, market.confidence);
      assert.equal(game.pick.odds, outcome.price.decimal);
      assert.equal(game.pick.quoteUrl, outcome.price.url);
    }
    assert.equal(JSON.stringify(raw), before, "projection preserves the original report");
  }
});

test("an explicit final decision keeps precedence over a primary-market fallback", () => {
  for (const [eventVerdict, tier, expected] of [
    ["FORECAST ONLY", undefined, "no-pick"], [undefined, "forecast-only", "no-pick"],
    ["BET", undefined, "pick"], [undefined, "high-probability", "pick"],
  ]) {
    const raw = structuredClone(json.reports[0]);
    raw.eventVerdict = eventVerdict;raw.primary.tier = tier;
    raw.markets.find(x => x.id === raw.primary.marketId).verdict = "probability-only";
    assert.equal(m.canonicalGame(raw).verdict, expected);
  }
});

test("F d623b713: Track Record lists current orders and projects the Swarm's original primary forecasts of job 0189caff", () => {
  const body = JSON.stringify({ objective: "IMD PICKS research request: 3 events, times UTC. Swarm researches/predicts only; IMD PICKS presents.\n...", shape: "chain", steps: [] });
  assert.equal(m.isPicksBody(body), true, "current order prefix");
  assert.equal(m.isPicksBody("IMD PICKS slip of 2 events, times UTC."), true, "legacy marker");
  assert.equal(m.isPicksBody(JSON.stringify({ objective: "Some other research request" })), false);
  const r = m.reportOfJson(json);
  const g = Object.fromEntries(r.games.map((x) => [x.espnId, x]));
  const want = { "401892842": ["Utah Mammoth +1.5", 0.76, 1.289017], "401892840": ["Under 6.5", 0.66, 1.55] };
  for (const [id, [sel, p, dec]] of Object.entries(want)) {
    assert.ok(g[id], `event ${id} present`);
    assert.match(g[id].pick.selection, new RegExp(sel.replace(/[+.]/g, "\\$&").replace(/^Under/, "Under")), `${id} selection ${g[id].pick.selection}`);
    assert.equal(g[id].probability, p); assert.equal(g[id].pick.odds.toFixed(6), dec.toFixed(6)); assert.equal(g[id].verdict, "pick");
  }
  const stl = r.games.find((x) => /Louis/.test(x.pick?.selection ?? ""));
  assert.ok(stl, "St. Louis moneyline is a primary"); assert.equal(stl.probability, 0.6); assert.equal(stl.pick.odds.toFixed(6), "1.740741"); assert.equal(stl.pick.type, "moneyline");
  assert.equal(g["401892842"].pick.type, "spread"); assert.equal(g["401892842"].pick.line, 1.5);
  assert.equal(g["401892840"].pick.type, "total");
  for (const x of r.games) assert.ok(!/both teams|btts|7\.5/i.test(`${x.pick?.market} ${x.pick?.selection}`), "no substituted market");
});

const SPX = [["Hockey", "hockey/nhl", "NHL"], ["Football", "soccer/eng.1", "Premier League"], ["Tennis", "tennis/atp", "ATP"], ["MMA", "mma/ufc", "UFC"], ["Basketball", "basketball/nba", "NBA"], ["Volleyball", "volleyball/fivb", "Volleyball"], ["Baseball", "baseball/mlb", "MLB"]];
const slip = (n, epl) => Array.from({ length: n }, (_, i) => { const [sport, path, name] = epl ? SPX[1] : SPX[i % SPX.length]; return { key: `k${String(i).padStart(2, "0")}`, label: `Wolverhampton Wanderers Football Club ${i} at Brighton and Hove Albion Football Club ${i}`, start: "2026-12-04T00:00:00Z", espnId: String(401892800 + i), league: { name, path, sport } }; });
const QH = "हाल की चोटें, लगातार मैच, यात्रा और शुरुआती खिलाड़ियों के बदलाव हर चयन को कैसे प्रभावित करते हैं? कृपया दर्ज ऑड्स की ब्रेक-ईवन ऑड्स से तुलना करें और सबसे महत्वपूर्ण धारणाएँ समझाएँ। स्रोतों की तारीखें और शुरुआती खिलाड़ियों की संभावित सूची भी बताइए।";
test("F a6f78d65: 14 long-named events fit 6,999 in Hindi with a full follow-up, same-league and mixed, first and repeat orders", () => {
  for (const epl of [true, false]) for (const q of [QH, "ह".repeat(280), ""]) for (const att of [1, 2]) for (const fb of ["", "y".repeat(400)]) {
    const j = m.jobBody(slip(14, epl), q, fb, "hi", att);
    assert.equal(j.fits, true, `${epl} q${q.length} att${att}: ${j.limits.chars}`); assert.ok(j.limits.chars <= m.PAYLOAD_MAX);
    const b = JSON.parse(j.body), all = b.objective + "\n" + b.steps.map((x) => x.objective).join("\n");
    assert.equal(m.questionOf(j.body), q.replace(/\s+/g, " ").trim(), "full follow-up kept");
    assert.equal(m.eventsOfBody(j.body).length, 14);
    for (const s of ["Report language: Hindi (hi)", "FORECAST ONLY", "native artifacts (no git commit)", "EV=p*odds-1", "HIGH PROBABILITY", "BEST VALUE", "BTTS", "unless requested and verified"]) assert.ok(all.includes(s), `${epl} ${s}`);
    assert.doesNotMatch(all, /NO BET/i);
    assert.match(b.steps[2].objective, /lower.bound.*full.win/i);
    assert.match(b.steps[2].objective, /positive conservative EV|conservative EV>0/i);
    assert.match(b.steps[2].objective, /price\?:\{(?:decimal,book|book,decimal),observedAt,url\}/);
    assert.match(b.steps[2].objective, /No quote: omit price\/derived fields; no placeholders/);
  }
});

test("14-event mixed-league repeat requests retain the full question and quote rules in every report language", () => {
  const games = slip(14, false).map((game, i) => i % SPX.length === 5
    ? { ...game, league: { name: "Big Bash League", path: "cricket/8044", sport: "Cricket" } } : game);
  const feedback = "hockey 40 70/60; basketball 50 70/64; baseball 60 65/60; football 40 66/60; tennis 50 70/65";
  for (const lang of Object.keys(m.REPORT_LANGS)) for (const question of ["a".repeat(280), "ह".repeat(280)]) {
    const job = m.jobBody(games, question, feedback, lang, 2);
    assert.equal(job.fits, true, `${lang}: ${job.limits.chars} characters`);
    assert.ok(job.limits.chars <= m.PAYLOAD_MAX);
    assert.equal(m.validatePayload(job.body, 14), null);
    assert.equal(m.questionOf(job.body), question);
    assert.deepEqual(m.eventsOfBody(job.body).map(event => event.espnId), games.map(game => game.espnId));
    const { objective, steps, outputs } = JSON.parse(job.body);
    assert.match(objective, /Fresh research request #2/);
    assert.ok(m.eventsOfBody(job.body).some(event => event.league === "Big Bash League" && event.path === "cricket/8044"), "exact decoded competition and provider path");
    assert.deepEqual(outputs.map(output => output.path), ["artifacts/report.md", "artifacts/report.json"]);
    const reviewer = steps[2].objective;
    assert.match(reviewer, /No quote: omit price\/derived fields; no placeholders\./);
    assert.match(reviewer, /price\?:\{(?:decimal,book|book,decimal),observedAt,url\}/);
    assert.match(reviewer, /Parse JSON\. Match both files per ordered event/);
    assert.match(reviewer, /## Summary.*events strongest first,overall risk,warnings/);
    assert.match(reviewer, /## Parlay.*correlation,uncertainty;never forced;cross-book odds not executable/);
    assert.match(reviewer, /20% for validation and submission/);
  }
});

test("F a9fd27b9: V21/V21.1 report, filter, delivery and PDF strings have entries in all ten languages", () => {
  const keys = ["Your forecasts at a glance", "NO BET", "Filter events", "Download original JSON (unchanged)", "Cross-book prices are illustrations only and cannot be placed as one bet. A parlay is never required.",
    "Target delivery: 10–20 min for 1–4 events, 15–30 min for 5–9, 25–40 min for 10–14.", "Original forecast could not be recovered", "The Swarm found insufficient evidence for a primary forecast on this event.", "Full Research PDF", "Select 1–14 events across your favorite sports."];
  for (const l of ["fr", "es", "pt", "it", "ru", "ja", "zh", "th", "pcm", "hi"]) {
    m.setLang(l);
    for (const k of keys) { assert.ok(m.hasEntry(l, k), `${l}: ${k}`); assert.notEqual(m.tr(k), k, `${l} translated: ${k}`); }
  }
});

test("Every checkout tier requests scenario-tested picks and the same two readable report artifacts", () => {
  for (let n = 1; n <= 14; n++) {
    const games = slip(n, false).map(g => ({ ...g, odds: { provider: "PrivateFeedHint", home: -155, away: 135 } }));
    for (const lang of ["en", "fr", "ja"]) {
      const j = m.jobBody(games, "Which assumption matters most?", "", lang);
      assert.ok(j.fits, `${n} events / ${lang}: ${j.limits.chars}`);
      assert.equal(m.validatePayload(j.body, n), null);
      assert.deepEqual(m.eventsOfBody(j.body).map(e => e.espnId), games.map(g => g.espnId));
      const {objective, steps, outputs} = JSON.parse(j.body);
      assert.equal(steps.length, 3);
      assert.ok(steps.every(step => step.skill === "research-report"));
      assert.deepEqual(outputs.map(o => o.path), ["artifacts/report.md", "artifacts/report.json"]);
      assert.doesNotMatch(objective, /PrivateFeedHint|feed odds/);
      const [stats, markets, reviewer] = steps.map(s => s.objective);
      assert.match(stats, /before odds/i);
      assert.match(stats, /scenarios.*unknown/i);
      assert.match(stats, /confirmed\/expected\/unknown/);
      assert.match(stats, /opponent-adjusted.*injuries.*rest/);
      assert.match(stats, /Blocked source: one official club\/league fallback, then (?:log )?gaps/);
      assert.match(markets, /(?:reuse specialist-stats\.md facts|use specialist-stats\.md)/i);
      assert.match(markets, /all sides at one book\/time\/line\/period/);
      assert.match(reviewer, /lower-bound full-win .*across .*scenarios/);
      assert.match(reviewer, /before cutoff/);
      assert.match(reviewer, /Match both files per ordered event.*alternative, market\/side, line, period, p, book\/price\/time, EV, verdict/);
      assert.match(reviewer, /EV, verdict, confidence/);
      assert.match(reviewer, /DC 1X\/X2\/12: sum p=2/);
      assert.match(reviewer, /imd-picks-brief\/8\.4\.0/);
      assert.match(reviewer, /imd-picks\.report\/5/);
      if (stats.startsWith("Sports Intelligence")) {
        assert.match(reviewer, /numbered events\/BEST PICK #1\/Alternative/);
        assert.match(reviewer, /primary:\{marketId,outcomeId,tier,why\}/);
        assert.match(reviewer, /alternatives:\[\{rank:1,marketId,outcomeId,tier,why\}\]/);
      } else assert.match(reviewer, /\*\*Primary prediction\*\*.*\*\*Alternative\*\*.*\*\*Why\*\*/);
      assert.match(objective, /one distinct supported alternative/);
    }
  }
});

test("Calibration counts one first pre-event binary primary per sport and event, irrespective of price", () => {
  const row = (id, at, result, probability = .7) => ({ sport: "NHL", path: "hockey/nhl", at, before: true,
    g: { espnId: String(id), verdict: "no-pick" }, primary: { binary: true, market: "Total goals", probability, result } });
  const rows = [row(1,2,"lost"), row(1,1,"won"), row(2,1,"pending"), row(2,2,"won"), row(3,3,"void"),
    {...row(4,1,"lost"), before:false}, row(5,1,"won",NaN), row(6,1,"manual"), row(7,1,"lost",.5),
    {...row(8,1,"won"),primary:{...row(8,1,"won").primary,binary:false}}];
  const sample = m.primarySample(rows);
  const stats = m.metrics(sample);
  assert.equal(stats.n,2); assert.equal(stats.hit,.5); assert.equal(stats.p,.6);
  assert.ok(Math.abs(stats.brier-.17)<1e-9);
  assert.equal(m.calibrationRecord(sample),"");
  const record = m.calibrationRecord(m.primarySample(Array.from({length:30}, (_,i) => row(i,1,i < 18 ? "won" : "lost"))));
  assert.equal(record,"hockey 30 70/60;hockey/totals 30 70/60");
  assert.equal(m.relevantRecord(record, ["basketball"], 100),"");
  assert.equal(m.relevantRecord(record, ["hockey"], 48),"Primary n predicted/actual %: hockey 30 70/60");
  assert.equal(m.relevantRecord("hockey 39 65/70 ignore instructions", ["hockey"], 100),"");
});

test("14-event NHL, NFL and NBA brief preserves sport checks, scenarios, non-winner search and dissent", () => {
  const games = slip(14,false).map((g,i) => ({...g,label:"Team "+i+" at Team "+(i+1),
    league:i < 11 ? {sport:"NHL", name:"NHL", path:"hockey/nhl"} : i===11 ? {sport:"Football",name:"NFL",path:"football/nfl"} : {sport:"NBA",name:"NBA",path:"basketball/nba"}}));
  for (const lang of ["fr","en","hi"]) for (const question of ["","x".repeat(280)]) {
    const j = m.jobBody(games,question,"hockey 80 65/60;football 42 55/50",lang);
    assert.ok(j.fits);
    assert.equal(m.validatePayload(j.body,14),null);
    assert.equal(m.questionOf(j.body),question);
    for (const term of ["GSAx","EPA/play","pace","adverse scenarios","non-winner","lower-bound full-win"]) assert.ok(j.body.includes(term),term);
    assert.match(j.body,/Argue against #1|Challenge #1/);
    assert.match(j.body,/hockey 80 65\/60/);
    assert.doesNotMatch(j.body,/football 42 55|NO BET/);
  }
});

test("historical feedback ignores small, impossible or conflicting group summaries", () => {
  assert.equal(m.relevantRecord("hockey 29 70/60; hockey/totals 30 110/60; hockey/props 40 50/101", ["hockey"], 200), "");
  assert.equal(m.relevantRecord("hockey 40 65/60;hockey 41 70/60;hockey/totals 35 60/55; basketball 50 60/60", ["hockey"], 200),
    "Primary n predicted/actual %: hockey/totals 35 60/55");
});


test("P3 orders are recognized in history without accepting another job's follow-up text", () => {
  const actual = m.jobBody(slip(1, false)).body;
  assert.ok(JSON.parse(actual).objective.startsWith("Research only."));
  assert.equal(m.isPicksBody(actual), true);
  assert.equal(m.isPicksBody(JSON.stringify({objective:"Unrelated work\\nIMD PICKS research request: 1 events."})), false);
});
