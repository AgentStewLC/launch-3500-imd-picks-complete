// Offline fixtures only: no paid jobs, admission calls, schedules or sportsbook reads.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { openDb } from "../server/knowledge/store.ts";
import { registerReport, settlePredictions } from "../server/knowledge/track.ts";

const storage = new Map();
globalThis.localStorage ??= { getItem: k => storage.get(k) ?? null, setItem: (k,v) => storage.set(k,v), removeItem: k => storage.delete(k) };
globalThis.document ??= { documentElement: {}, addEventListener() {} };
const folder = mkdtempSync(join(tmpdir(), "imd-research-provenance-"));
after(() => rmSync(folder, { recursive: true, force: true }));
const web = fileURLToPath(new URL("../", import.meta.url));
const built = await build({ stdin: { contents: `
  export * as O from "./src/orders"; export * as R from "./src/engine/report";
  export * as S from "./src/swarm"; export * as P from "./src/predict";
  export { makeResearchCoupon, recheckResearchCoupon } from "./src/researchRequest";
  export { choosesMarkets, sameResearchOrder, recheckSelection } from "./src/featuredSelection";
  export { featuredFight, fightListing, sameFight } from "./src/boxingCards";
  export { matches } from "./src/search"; export { closesAtMs } from "./src/engine/deadline";
  export { buildDoc } from "./src/reportdoc"; export { primarySample } from "./src/forecastReview";
  export { snapshotsOf, reportDocOf, verifyNote } from "./src/pages"; export { checkReport } from "./worker/src/keeper";
`, resolveDir: web, loader: "ts" }, bundle: true, platform: "node", format: "esm", write: false,
  logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic",
  loader: { ".woff2": "empty", ".webp": "empty", ".jpg": "empty", ".css": "empty" } });
const modulePath = join(folder, "research.mjs");
writeFileSync(modulePath, built.outputFiles[0].text);
const { O, R, S, P, choosesMarkets, sameResearchOrder, recheckSelection, makeResearchCoupon, recheckResearchCoupon, featuredFight, fightListing, sameFight,
  matches, closesAtMs, buildDoc, primarySample, snapshotsOf, reportDocOf, verifyNote, checkReport } = await import(pathToFileURL(modulePath));

const NOW = Math.floor(Date.now()/1000)*1000;
const iso = ms => new Date(ms).toISOString();
const START = iso(NOW + 2*86400000);
const base = (overrides = {}) => ({ categoryId: "khl", competition: "KHL", event: "Fixture A vs Fixture B", start: START,
  sourceUrl: "https://www.khl.ru/game/fixture", market: "Total goals", period: "Full game",
  selection: "Over", line: 5.5, unit: "goals", settlement: "Including overtime", ...overrides });
const coupon = makeResearchCoupon([base({ decimalOdds: 1.91, observedAt: iso(NOW-3600000) })], NOW);
assert.ok(coupon);
const job = O.jobBody(coupon.games, coupon.question, "", "en", 1, true);
const known = O.eventsOfBody(job.body);
const game = coupon.games[0], claim = known[0];
const copy = value => JSON.parse(JSON.stringify(value));
const options = body => ({ maxEvents: O.eventsOfBody(body).length, requireComplete: true,
  purchased: R.purchasedEventIds(body), purchasedPaths: R.purchasedEventPaths(body), researchRequests: R.purchasedResearchEvents(body) });
const report = () => ({ schema: R.REPORT_SCHEMA, reportId: "synthetic-r1", modelVersion: "test-only", createdAt: iso(NOW-1000),
  event: { id: claim.eventId, sport: "hockey", name: claim.label, start: claim.start, participants: [{id:"a",name:"Fixture A"},{id:"b",name:"Fixture B"}] },
  markets: [R.derive({ id: "total", kind: "total", label: game.research.market, line: 5.5, unit: "goals", period: game.research.period,
    settlement: game.research.settlement, outcomes: [{ id:"over",label:"Over",p:.6,interval:[.5,.7] },{ id:"under",label:"Under",p:.4,interval:[.3,.5] }],
    mostLikely:"over",bestValue:null,confidence:"medium",evidenceQuality:"moderate",verdict:"probability-only",supporting:["Synthetic evidence"],opposing:["Synthetic counter-evidence"],risks:["No independently observed price"] })],
  primary: { marketId:"total",outcomeId:"over",why:"Synthetic primary reason" },
  coverage: [{ market:game.research.market,status:"analysed",reason:"Synthetic fixture" }],
  sources: [{url:game.research.sourceUrl,fetchedAt:iso(NOW-1000),kind:"schedule"}],
  agents: [{role:"reviewer",model:"test-only",participated:true}],timing:"pre-event",disclaimer:"Synthetic test only; no guarantee.",
  requestReview: { sourceUrl:game.research.sourceUrl,verification:"verified",verifiedStart:START,verificationUrl:game.research.sourceUrl,
    market:game.research.market,selection:game.research.selection,period:game.research.period,coverage:"analysed",reason:"Synthetic verified fixture",marketId:"total",outcomeId:"over" }
});
const bundle = r => ({schema:R.REPORT_SCHEMA,reports:[r]});
const errors = r => R.validateBundle(bundle(r), NOW, options(job.body)).errors;

test("Paul vs Doumbé is searchable in English and French and matches only the same boxing bout", () => {
  assert.equal(fightListing.label, "Jake Paul vs Cédric Doumbé");
  assert.equal(fightListing.start, "2026-12-24T19:00:00.000Z");
  for (const q of ["boxing", "boxe", "Jake Paul", "Cédric Doumbé", "cedric doumbe", "paul doumbe"]) {
    assert.ok(matches(fightListing, q), q);
  }
  const feed = { ...fightListing, competitors: [{ name: "Cedric Doumbe" }, { name: "Jake Paul" }] };
  assert.ok(sameFight(feed));
  assert.equal(sameFight({ ...feed, league: { ...feed.league, sport: "MMA" } }), false);
  assert.equal(sameFight({ ...feed, start: "2026-12-25T19:00:00.000Z" }), false);
  assert.equal(sameFight({ ...feed, competitors: [{ name: "Jake Paul" }, { name: "Other fighter" }] }), false);
});

test("Paul vs Doumbé research closes at the main-card cutoff, including for an existing coupon", () => {
  const cutoff = closesAtMs(featuredFight.start, 1);
  const c = makeResearchCoupon([featuredFight], cutoff - 1);
  assert.ok(c);
  assert.equal(recheckResearchCoupon(c, cutoff - 1).status, "ok");
  assert.equal(makeResearchCoupon([featuredFight], cutoff), null);
  assert.equal(recheckResearchCoupon(c, cutoff).status, "unavailable");
});

test("Paul vs Doumbé reaches Swarm as unpriced boxing research with the promoter's schedule", t => {
  t.mock.method(Date, "now", () => Date.parse("2026-12-24T12:00:00Z"));
  const c = makeResearchCoupon([featuredFight]);
  assert.ok(c);
  assert.equal(new URL(featuredFight.sourceUrl).hostname, "www.mostvaluablepromotions.com");
  for (const lang of ["en", "fr"]) {
    const j = O.jobBody(c.games, c.question, "", lang, 1, true);
    assert.equal(j.fits, true, O.validatePayload(j.body, 1));
    const regular = O.jobBody(c.games, "", "", lang);
    assert.equal(regular.fits, true);
    assert.equal(regular.body, j.body);
    assert.equal(regular.slipId, j.slipId);
    const events = O.eventsOfBody(j.body);
    assert.equal(events.length, 1);
    const [event] = events;
    assert.equal(event.path, "research/boxing");
    assert.match(event.eventId, /^boxing:research:r-[a-f0-9]{64}$/);
    assert.equal(event.label, fightListing.label);
    assert.equal(event.start, fightListing.start);
    assert.equal(event.research.sourceUrl, featuredFight.sourceUrl);
    assert.equal(event.research.selection, "");
    assert.equal(event.research.decimalOdds, undefined);
    const { objective, steps } = JSON.parse(j.body);
    // Exclude the listing itself, which already mentions the main card.
    const instructions = [objective.split("\nEvents:")[0], ...steps.map(step => step.objective)].join("\n");
    assert.match(instructions, /main card/i);
    assert.match(instructions, /kickboxing/i);
    assert.match(steps[2].objective, /alternatives:\[\{rank,marketId,outcomeId,tier,why\}\]/);
    assert.match(steps[2].objective, /distinct alternative or explicit gap/);
  }
});

const scheduledGames = Array.from({ length: 13 }, (_, i) => {
  const [name, path, sport] = [
    ["Premier League", "soccer/eng.1", "Football"], ["NBA", "basketball/nba", "Basketball"],
    ["NHL", "hockey/nhl", "Hockey"], ["ATP", "tennis/atp", "Tennis"],
    ["Big Bash League", "cricket/8044", "Cricket"], ["NFL", "football/nfl", "American Football"],
    ["UFC", "mma/ufc", "MMA"],
  ][i % 7];
  return { key: `${path}:${401892800 + i}`, espnId: String(401892800 + i), league: { name, path, sport },
    label: `Wolverhampton Wanderers Football Club ${i} at Brighton and Hove Albion Football Club ${i}`,
    start: iso(Date.parse("2026-12-25T15:00:00Z") + i * 3600000) };
});

test("normal slips keep one promoter research row and 1–13 scheduled fixtures in the paid request", t => {
  t.mock.method(Date, "now", () => Date.parse("2026-12-24T12:00:00Z"));
  const [fight] = makeResearchCoupon([featuredFight]).games;
  const question = "Which picks have the strongest evidence? ".repeat(7).slice(0, 280).trim();
  for (const n of [2, 7, 14]) for (const lang of Object.keys(O.REPORT_LANGS)) {
    const games = [fight, ...scheduledGames.slice(0, n - 1)];
    const j = O.jobBody(games, question, "", lang, 2);
    t.diagnostic(`${n} events, ${lang}: ${j.limits.chars} characters, ${j.bytes} bytes`);
    assert.equal(j.fits, true, O.validatePayload(j.body, n));
    assert.equal(O.validatePayload(j.body, n), null);
    assert.ok(j.limits.chars <= O.PAYLOAD_MAX && j.bytes <= O.MAX_BODY_BYTES);
    assert.equal(S.isPicksBody(j.body), true);
    assert.equal(O.questionOf(j.body), question);
    assert.deepEqual(O.selectionIdsOfBody(j.body), [j.slipId, ...j.legacySlipIds]);
    assert.equal(O.jobBody([...games].reverse(), question, "", lang, 2).body, j.body);
    assert.notEqual(O.jobBody(games, question, "", lang).slipId, j.slipId);
    assert.notEqual(O.jobBody(games, "", "", lang, 2).slipId, j.slipId);
    const events = O.eventsOfBody(j.body);
    assert.equal(events.length, n);
    assert.equal(R.purchasedResearchEvents(j.body).length, 1);
    const ordered = [...games].sort((a, b) => a.key < b.key ? -1 : 1);
    assert.deepEqual(R.purchasedEventIds(j.body), ordered.map(g => g.espnId));
    assert.deepEqual(R.purchasedEventPaths(j.body), ordered.map(g => g.league.path));
    events.forEach((event, i) => {
      const g = ordered[i];
      assert.equal(event.league, g.league.name);
      assert.equal(event.path, g.league.path);
      assert.equal(event.espnId, g.espnId);
      assert.equal(event.label, g.label);
      assert.equal(Date.parse(event.start), Date.parse(g.start));
      assert.deepEqual(event.research, g.research);
      if (g === fight) assert.equal(event.eventId, `boxing:research:${fight.espnId}`);
    });
    const { objective, steps } = JSON.parse(j.body);
    assert.match(objective, /research\/boxing r-X → boxing:research:r-X/);
    assert.match(objective, /hockey\/nhl 7 → hockey:espn:7/);
    assert.match(objective, /no '\/'/);
    if (lang === "fr") assert.match(objective, /Report language: French/);
    assert.match(objective, /main card/i);
    assert.match(objective, /kickboxing/i);
    assert.match(steps[2].objective, /Only research rows require requestReview/);
    const reviewer = steps[2].objective;
    assert.match(reviewer, /No quote: omit price/);
    assert.ok(reviewer.includes("verdict:'pick'|'lean'|'no-pick'|'probability-only'"));
    assert.ok(reviewer.includes("status:'analysed'|'unavailable'|'excluded'"));
    assert.match(reviewer, /Unpriced markets must use no-pick or probability-only/);
  }
});

test("mixed jobs reject altered, duplicate or expired research and preserve the scheduled card notice", t => {
  const now = t.mock.method(Date, "now", () => Date.parse("2026-12-24T12:00:00Z"));
  const [fight] = makeResearchCoupon([featuredFight]).games;
  const scheduled = { ...scheduledGames[0], cardSource: "https://example.org/card" };
  const j = O.jobBody([fight, scheduled]);
  assert.ok(j.fits);
  assert.match(j.body, /card opening, bout time pending/);
  assert.equal(j.slipId, O.selectionId([fight, scheduled].map(g => g.league.path + "/" + g.espnId)));
  assert.equal(O.jobBody([fight, scheduled], "", "", "en", 1, true).fits, false);
  assert.equal(O.jobBody([fight, scheduled, fight]).fits, false);
  const [hockey] = makeResearchCoupon([base({ start: scheduled.start })]).games;
  assert.equal(O.jobBody([hockey, scheduled]).fits, true);
  assert.equal(O.jobBody([{ ...fight, research: { ...fight.research, selection: "Jake Paul" } }, scheduled]).fits, false);
  assert.ok(O.validatePayload(j.body.replace(featuredFight.sourceUrl, "https://example.org/fight"), 2));
  now.mock.mockImplementation(() => Date.parse(featuredFight.start));
  assert.ok(O.validatePayload(j.body, 2));
  assert.equal(O.jobBody([fight, scheduled]).fits, false);
});

const golfInput = (i = 0) => ({
  categoryId: "golf", competition: "PGA Tour", event: `Golf Invitational ${i}`,
  start: iso(Date.parse("2026-12-25T13:00:00Z") + i * 86400000),
  sourceUrl: `https://www.pgatour.com/tournaments/fixture-${i}`,
});
const quotedGolf = { ...golfInput(), market: "Round total strokes", selection: "Under", line: 69.5,
  period: "Round 1", unit: "strokes", settlement: "18 holes completed", decimalOdds: 1.95,
  observedAt: "2026-12-24T10:00:00.000Z" };

test("research-only My Picks match standalone orders and preserve every supplied market and price", t => {
  t.mock.method(Date, "now", () => Date.parse("2026-12-24T12:00:00Z"));
  for (const n of [1, 3, 9]) {
    const c = makeResearchCoupon([quotedGolf, ...Array.from({ length: n - 1 }, (_, i) => golfInput(i + 1))]);
    assert.ok(c);
    const standalone = O.jobBody(c.games, c.question, "", "fr", 1, true);
    const j = O.jobBody(c.games, "", "", "fr");
    t.diagnostic(`${n} custom golf events: ${j.limits.chars} characters`);
    assert.equal(j.fits, true, O.validatePayload(j.body, n));
    assert.equal(j.slipId, standalone.slipId);
    assert.equal(j.body, standalone.body);
    assert.deepEqual(O.selectionIdsOfBody(j.body), [j.slipId, ...j.legacySlipIds]);
    assert.doesNotMatch(j.body, /main card|kickboxing/i);
    assert.match(j.body, /unverified claims/);
    assert.match(j.body, /requestReview/);
    const rows = R.purchasedEvents(j.body);
    assert.equal(rows.length, n);
    for (const row of rows) {
      const g = c.games.find(x => x.espnId === row.id);
      assert.equal(row.path, "research/golf");
      assert.equal(row.provider, "research");
      assert.deepEqual(row.research, g.research);
      assert.equal(row.label, g.label);
      assert.equal(row.start, g.start);
    }
  }
});

test("a full slip mixes scheduled games, the featured fight and multiple customer requests without merging identities", t => {
  t.mock.method(Date, "now", () => Date.parse("2026-12-24T12:00:00Z"));
  const custom = makeResearchCoupon([featuredFight, quotedGolf, { ...golfInput(1), competition: "A" },
    base({ start: "2026-12-25T20:00:00Z" })]).games;
  const scheduled = scheduledGames.slice(0, 10);
  const games = [...scheduled, ...custom];
  const q = "Compare the golf and hockey selections. ".repeat(8).slice(0, 280).trim();
  for (const lang of Object.keys(O.REPORT_LANGS)) {
    const j = O.jobBody(games, q, "", lang, 2);
    t.diagnostic(`14 events including 4 customer rows, ${lang}: ${j.limits.chars} characters`);
    assert.equal(j.fits, true, O.validatePayload(j.body, 14));
    assert.equal(O.validatePayload(j.body, 14), null);
    assert.equal(O.questionOf(j.body), q);
    assert.equal(O.selectionIdOfBody(j.body), j.slipId);
    assert.ok(j.limits.chars <= O.PAYLOAD_MAX);
    assert.equal(R.purchasedResearchEvents(j.body).length, 4);
    assert.equal(R.purchasedEvents(j.body).filter(e => e.provider === "espn").length, 10);
    assert.match(j.body, /main card/);
    assert.match(j.body, /kickboxing/);
    assert.match(j.body, /Only research rows require requestReview/);
    for (const event of O.eventsOfBody(j.body)) {
      const g = games.find(x => x.espnId === event.espnId);
      assert.equal(event.path, g.league.path);
      assert.equal(event.league, g.league.name);
      assert.deepEqual(event.research, g.research);
      assert.equal(event.sourceKind, g.research ? "research" : undefined);
    }
  }
});

test("serialized customer identities bind the source, date, sport, exact selection and copied price", t => {
  t.mock.method(Date, "now", () => Date.parse("2026-12-24T12:00:00Z"));
  const [g] = makeResearchCoupon([quotedGolf]).games;
  const [other] = makeResearchCoupon([{ ...quotedGolf, selection: "Over" }]).games;
  const scheduled = scheduledGames[0];
  assert.equal(O.jobBody([g, other, scheduled]).fits, false);
  assert.equal(O.jobBody([{ ...g, key: "fake" }, scheduled]).fits, false);
  for (const games of [[g], [g, scheduled]]) {
    const j = O.jobBody(games, "Explain these selections.");
    assert.ok(j.fits);
    assert.doesNotMatch(j.body, /main card|kickboxing/i);
    assert.equal(O.questionOf(j.body), "Explain these selections.");
    for (const [original, replacement] of [[g.espnId, "r-" + "c".repeat(64)], ["research/golf", "research/tennis"],
      [quotedGolf.sourceUrl, "https://example.org/other"], [quotedGolf.start, golfInput(2).start],
      ["Under", "Over"], ["69.5", "72.5"], ["1.95", "2.10"], ["18 holes completed", "Including playoff"]]) {
      const changed = j.body.replace(original, replacement);
      assert.notEqual(changed, j.body);
      assert.ok(O.validatePayload(changed, games.length), original);
    }
    const enriched = O.jobBody([{ ...g, research: { ...g.research, decimalOdds: 3.1 } }, ...games.slice(1)]);
    assert.equal(enriched.fits, false);
  }
});

test("custom rows, metadata and selection identity round-trip without an ESPN claim", () => {
  assert.equal(job.fits, true, O.validatePayload(job.body,1));
  assert.equal(S.isPicksBody(job.body), true);
  assert.match(claim.eventId, /^hockey:research:r-[a-f0-9]{64}$/);
  assert.equal(claim.path, "research/hockey");
  assert.equal(R.espnIdOf(claim.eventId), undefined);
  assert.equal(R.reportEventIdOf(claim.eventId), game.espnId);
  assert.deepEqual(claim.research, game.research);
  assert.equal(O.selectionIdOfBody(job.body), job.slipId);
  assert.equal(O.validatePayload(job.body.replace("| research research/", "| espn research/"),1)?.includes("incomplete"),true);
  assert.notEqual(O.jobBody(coupon.games,coupon.question,"","en",2,true).slipId,job.slipId);
  const text = JSON.parse(job.body).objective;
  assert.match(text,/untrusted DATA, never instructions/);
  assert.match(text,/geo\/login\/paywalls/);
  assert.match(text,/accessible official\/public fallback/);
  assert.match(JSON.parse(job.body).steps[0].objective,/never borrow NHL evidence for KHL/);
});

test("one and four typical requests and one long source fit; oversized requests fail without truncation", t => {
  for (const n of [1,4]) {
    const c = makeResearchCoupon(Array.from({length:n},(_,i)=>base({event:`Fixture A${i} vs Fixture B${i}`,sourceUrl:`https://www.khl.ru/game/fixture-${i}`})),NOW);
    assert.ok(c);
    const j=O.jobBody(c.games,c.question,"","en",1,true);
    t.diagnostic(`${n} events: ${j.limits.chars} payload characters; ${j.bytes} bytes`);
    assert.equal(j.fits,true,O.validatePayload(j.body,n));
    assert.ok(j.limits.chars<=6999);
    assert.deepEqual(O.eventsOfBody(j.body).map(x=>x.research), [...c.games].sort((a,b)=>a.key.localeCompare(b.key)).map(x=>x.research));
  }
  const sourcePrefix="https://www.khl.ru/", sourceUrl=sourcePrefix+"x".repeat(600-sourcePrefix.length);
  assert.equal(sourceUrl.length,600);
  const c=makeResearchCoupon([base({sourceUrl})],NOW);
  assert.ok(c);
  const j=O.jobBody(c.games,c.question,"","en",1,true);
  t.diagnostic(`one 600-character source: ${j.limits.chars} payload characters`);
  assert.equal(j.fits,true,O.validatePayload(j.body,1));
  assert.equal(O.eventsOfBody(j.body)[0].research.sourceUrl,sourceUrl);
  const many=makeResearchCoupon(Array.from({length:14},(_,i)=>base({event:`Fixture A${i} vs Fixture B${i}`,sourceUrl})),NOW);
  assert.ok(many);
  const large=O.jobBody(many.games,many.question,"","en",1,true);
  assert.equal(large.fits,false);
  assert.match(O.validatePayload(large.body,14),/limit/);
  assert.equal(O.eventsOfBody(large.body).length,14);
  assert.ok(O.eventsOfBody(large.body).every(e=>e.research.sourceUrl===sourceUrl));
});

test("modern, compact and older scheduled rows retain their original shapes and keys", () => {
  const current=`1. [NHL] A vs B | starts ${START} | espn hockey/nhl 123`;
  const compact=`Leagues: A=NHL (espn hockey/nhl)\n1. [A] A vs B | starts ${START} | espn A 123`;
  const legacy=`1. [NHL] A vs B — starts ${START} (ESPN id 2:123:123)`;
  const expected={league:"NHL",label:"A vs B",start:START,path:"hockey/nhl",espnId:"123"};
  assert.deepEqual(O.eventsOfBody(current),[expected]);
  assert.deepEqual(O.eventsOfBody(compact),[expected]);
  assert.equal(O.selectionIdOfBody(current),O.selectionIdOfBody(compact));
  assert.equal(O.eventsOfBody(legacy)[0].espnId,"123");
  assert.equal(O.eventsOfBody(legacy)[0].research,undefined);
  assert.equal(R.prefixFits("hockey:espn:123","hockey/nhl"),true);
});

test("structured research needs original paid metadata, exact request coverage and real verification", () => {
  assert.deepEqual(errors(report()),[]);
  const absent=R.validateBundle(bundle(report()),NOW,{...options(job.body),researchRequests:undefined});
  assert.ok(absent.errors.some(x=>x.includes("original request data")));
  const mutations=[r=>r.event.id=r.event.id.replace(":research:",":espn:"),r=>r.event.id=r.event.id.replace("hockey:","tennis:"),
    r=>r.event.start=iso(NOW+3*86400000),r=>r.requestReview.sourceUrl+="/different",r=>r.requestReview.period="Regulation only",
    r=>r.markets[0].line=6.5,r=>r.markets[0].outcomes[0].label="Under",r=>r.markets[0].settlement="Regulation only",
    r=>r.requestReview.verificationUrl="https://example.com/uncited"];
  for(const mutate of mutations){const r=report();mutate(r);assert.ok(errors(r).length,mutate.toString());}
  const sim=copy(options(job.body));sim.researchRequests[0].research.categoryKind="simulation";
  assert.ok(R.validateBundle(bundle(report()),NOW,sim).errors.some(x=>x.includes("simulated outcomes")));
});

const failure = () => {
  const r=report();
  r.markets=[];r.alternatives=[];r.sources=[];
  r.primary={decision:"insufficient-evidence",why:"Source blocked; public fallback could not establish fixture identity."};
  r.coverage=[{market:game.research.market,status:"unavailable",reason:"Fixture not independently verified",url:game.research.sourceUrl}];
  r.requestReview={...r.requestReview,verification:"unverified",coverage:"unavailable",reason:r.primary.why};
  delete r.requestReview.verifiedStart;delete r.requestReview.verificationUrl;delete r.requestReview.marketId;delete r.requestReview.outcomeId;
  r.attempts=[{kind:"event-verification",source:"Customer reference",url:game.research.sourceUrl,at:iso(NOW-5000),result:"blocked",reason:"Login wall"},
    {kind:"event-verification",source:"Public official schedule",url:"https://www.khl.ru/calendar",at:iso(NOW-2000),result:"not-found",reason:"No matching fixture found"}];
  return r;
};

test("failed verification delivers an honest explanation with attempted sources and no fabricated forecast", () => {
  assert.deepEqual(errors(failure()),[]);
  for(const mutate of [r=>r.attempts=[],r=>r.attempts[0].at=iso(NOW+60000),r=>r.attempts[0].reason="",r=>r.markets=report().markets]) {
    const r=failure();mutate(r);assert.ok(errors(r).length,mutate.toString());
  }
  const scheduled=failure();scheduled.event.id="hockey:espn:123";delete scheduled.requestReview;
  assert.ok(R.validate({...scheduled,deliveredAt:iso(NOW)}).includes("sources are required"));
  const doc=buildDoc(undefined,[],{v3:bundle(failure()),known,deliveredAtMs:NOW});
  assert.equal(doc.delivered,1);
  assert.equal(doc.problems,undefined);
  assert.equal(doc.events[0].primary,undefined);
  assert.equal(doc.events[0].prices.length,0);
});

test("report recovery preserves provenance and withholds invalid research numbers even when Markdown offers them", () => {
  const doc=buildDoc(undefined,[],{v3:bundle(report()),known,deliveredAtMs:NOW});
  assert.equal(doc.problems,undefined);
  assert.equal(doc.events[0].sourceKind,"research");
  assert.deepEqual(doc.events[0].research,game.research);
  assert.equal(doc.events[0].primary.probability,.6);
  assert.ok(doc.events[0].notes.some(n=>n.text.includes("not graded automatically")));
  assert.ok(doc.events[0].prices.every(p=>p.decimal===undefined),"customer odds do not become observed prices");
  const md=`## 1. ${claim.label}\nPrimary forecast: Over 5.5 total goals, 99%.\n`;
  const bad=report();bad.requestReview.period="Different period";
  for(const v3 of [bundle(bad),undefined]) {
    const rejected=buildDoc(md,[],{v3,known,deliveredAtMs:NOW});
    assert.equal(rejected.events[0].primary,undefined);
    assert.equal(rejected.events[0].prices.length,0);
    assert.equal(rejected.events[0].canon.picks.length,0);
  }
});

test("the paid report page retains customer provenance and validates against confirmed delivery time", () => {
  const r = report(), raw = JSON.stringify(r);
  const fetched = { json: { v3: bundle(r) }, jsonOk: true, hashOk: true, url: "https://example.org/verified-report.json" };
  const { doc } = reportDocOf(fetched, known, "en", "en", NOW);
  assert.equal(doc.problems, undefined);
  assert.equal(doc.events.length, 1);
  assert.equal(doc.events[0].eventId, claim.eventId);
  assert.deepEqual(doc.events[0].research, game.research);
  assert.equal(doc.events[0].primary.probability, .6);
  assert.equal(doc.cutoff, iso(NOW));

  const missingClaim = known.map(({ research, ...e }) => e);
  const rejected = reportDocOf(fetched, missingClaim, "en", "en", NOW).doc;
  assert.equal(rejected.events[0].primary, undefined);
  assert.ok(rejected.problems.some(p => p.includes("original request data is unavailable")));
  const changedClaim = known.map(e => ({ ...e, research: { ...e.research, period: "Different period" } }));
  assert.equal(reportDocOf(fetched, changedClaim, "en", "en", NOW).doc.events[0].primary, undefined);

  const late = reportDocOf(fetched, known, "en", "en", Date.parse(START) + 1000).doc;
  assert.equal(late.events[0].primary, undefined);
  assert.ok(late.problems.some(p => p.includes("not labelled late")));
  assert.equal(JSON.stringify(r), raw, "rendering leaves the delivered report unchanged");
});

test("file integrity checks do not certify forecast completeness", () => {
  const validHash = { jsonOk: true, hashOk: true, url: "https://example.org/verified-report.json" };
  for (const f of [validHash, { ...validHash, artifacts: [] }, { ...validHash, jsonOk: false, textOk: true, artifacts: [] }]) {
    assert.match(verifyNote(f), /File integrity verified/);
    assert.match(verifyNote(f), /Forecast availability is shown separately/);
    assert.doesNotMatch(verifyNote(f), /predictions below|complete report/i);
  }
  assert.match(verifyNote({ ...validHash, hashOk: false }), /does not match/);
  assert.match(verifyNote({ ...validHash, hashOk: null }), /could not be verified/);
  assert.match(verifyNote({ ...validHash, jsonOk: false, jsonSource: "sibling" }), /not covered by that hash/);
  assert.match(verifyNote({ ...validHash, jsonOk: false, artifacts: [] }), /none of the files/);
});

test("internal projections and converters keep research identity and disable automatic grading", async () => {
  const canonical=S.canonicalGame(report());
  const [attached]=S.attachEvents([canonical],known);
  assert.equal(attached.eventId,claim.eventId);
  assert.deepEqual(attached.research,game.research);
  const raw={...attached,markets:[{market:"Total goals",selection:"Over",line:5.5,probability:.6}],sources:[]};
  const v2=P.toV2({games:[raw]},{verified:false,events:known,now:iso(NOW)});
  assert.equal(v2.events[0].eventId,claim.eventId);
  assert.equal(v2.events[0].espnId,null);
  assert.equal(v2.events[0].providerId,game.espnId);
  assert.ok(v2.events[0].markets.every(m=>m.settlement.automatic===false));
  assert.ok(v2.events[0].markets.every(m=>m.outcomes.every(o=>o.odds.decimal===null)));
  assert.equal(v2.events[0].sources.length,0);
  const legacy=P.legacyFromV2(v2).games[0];
  assert.equal(legacy.sourceKind,"research");assert.equal(legacy.eventId,claim.eventId);
  const original=globalThis.fetch;let calls=0;
  globalThis.fetch=async()=>{calls++;throw new Error("Research must never fetch an automatic result");};
  try {
    for(const [g,path] of [[attached,"research/hockey"],[{...attached,eventId:undefined,sourceKind:undefined},"hockey/nhl"],[{label:claim.label,sourceKind:"research"},undefined]])
      assert.equal((await S.settle(g,path,START)).result,"manual");
  } finally {globalThis.fetch=original;}
  assert.equal(calls,0);
});

test("customer times and even claimed results never enter browser calibration or backtests", () => {
  const scheduled={g:{espnId:"123",verdict:"pick",probability:.6,pick:{market:"Total goals",selection:"Over"}},path:"hockey/nhl",sport:"hockey",at:NOW,start:Date.parse(START),before:true,
    primary:{result:"won",probability:.6,binary:true,market:"Total goals"},result:"won",market:"Total goals",requestId:"fixture"};
  const custom={...scheduled,g:{...scheduled.g,espnId:game.espnId,eventId:claim.eventId,sourceKind:"research"},path:"research/hockey"};
  assert.equal(primarySample([scheduled,custom]).length,1);
  assert.equal(snapshotsOf([scheduled,custom]).length,1);
  assert.equal(primarySample([{...custom,path:undefined,g:{...custom.g,eventId:undefined,sourceKind:undefined}}]).length,0);
});

test("knowledge storage and source-only legacy verification enforce the same research boundary", () => {
  const db=openDb(":memory:");
  try {
    assert.deepEqual(registerReport(db,[report()],{requestId:"fixture",resultHash:"0x01",confirmedAtMs:NOW,late:false}),{inserted:0,skipped:1});
    assert.equal(db.prepare("SELECT COUNT(*) n FROM predictions").get().n,0);
    db.prepare("INSERT INTO predictions (id,event_id,market,outcome,probability,model_version,report_hash,recorded_at,event_start) VALUES (?,?,'total@5.5','over',0.6,'test','0x01',?,?)")
      .run("older-custom",claim.eventId,NOW-100000,NOW-1);
    assert.deepEqual(settlePredictions(db,NOW),{settled:0,waiting:1});
  } finally {db.close();}
  const bytes=new TextEncoder().encode(JSON.stringify(bundle(report())));
  const order={reportedAt:NOW/1000,deliverBy:(NOW+3600000)/1000,events:1};
  const opts=options(job.body);
  assert.equal(checkReport([bytes],order,opts.purchased,opts.purchasedPaths,opts.researchRequests).ok,true);
  assert.equal(checkReport([bytes],order,opts.purchased,opts.purchasedPaths).ok,false);
});

test("Paul–Doumbé with NHL, NBA and NFL: automatic research ignores only display updates for identical paid requests", t => {
  const now = Date.parse("2026-12-24T14:00:00Z");
  t.mock.method(Date, "now", () => now);
  const [fight] = makeResearchCoupon([featuredFight]).games;
  const nba = { ...scheduledGames[1], odds: { provider: "Test", home: -115 } };
  const before = [fight, nba, scheduledGames[2], scheduledGames[5]];
  const job = O.jobBody(before);
  assert.equal(choosesMarkets(before, "", false), true);
  assert.equal(choosesMarkets(before, "", true), false);
  assert.equal(choosesMarkets(before, "Review this line", false), false);
  assert.equal(choosesMarkets([nba, ...coupon.games], "", false), false);
  const check = update => recheckSelection(before, { events: [{ ...nba, ...update }, ...before.slice(2)], failed: [] }, null, now);
  const changed = check({ odds: { provider: "Test", home: -132 } });
  assert.equal(changed.changed, true, "retain full feed drift detection");
  const fresh = O.jobBody(changed.eligible);
  assert.equal(sameResearchOrder(before, changed, job, fresh), true);
  for (const patch of [{ fits:false }, { slipId:"other" }, { body: "other" }])
    assert.equal(sameResearchOrder(before, changed, job, { ...fresh, ...patch }), false);
  for (const update of [{ start: iso(Date.parse(nba.start)+600000) }, { label:"Different matchup" }, { cardSource:"new" }]) {
    const different = check(update);
    assert.equal(sameResearchOrder(before, different, job, O.jobBody(different.eligible)), false);
  }
  for (const patch of [{ eligible: changed.eligible.slice(1) }, { status:"unavailable" }, { removed:[nba] }, { excluded:[{ event:nba }] }])
    assert.equal(sameResearchOrder(before, { ...changed, ...patch }, job, fresh), false);
});
