import test, { after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const folder = mkdtempSync(join(tmpdir(), "imd-research-request-"));
after(() => rmSync(folder, { recursive: true, force: true }));
const out = await build({ stdin: { contents: 'export * from "./researchRequest"; export * from "./featuredSelection";',
  resolveDir: fileURLToPath(new URL("../src/", import.meta.url)), loader: "ts" }, bundle: true,
  platform: "node", format: "esm", write: false, logLevel: "silent" });
const modulePath = join(folder, "research.mjs");
writeFileSync(modulePath, out.outputFiles[0].text);
const { canonicalFightCoupon, isCanonicalFight, selectionErrors, recheckSelection, validateResearchRequest, makeResearchCoupon, validateResearchCoupon, recheckResearchCoupon, isResearchGame, researchEventIdentity } = await import(pathToFileURL(modulePath));

const now = Date.parse("2027-01-12T12:00:00Z");
const base = (overrides = {}) => ({ categoryId: "KHL", competition: "KHL", event: "Динамо vs Спартак",
  start: "2027-01-15T12:00:00Z", sourceUrl: "https://www.khl.ru/game/123",
  market: "Team total", selection: "Динамо over", line: 2.5, unit: "goals", period: "Regulation 60 minutes",
  settlement: "Overtime and shootout excluded", ...overrides });
const copy = value => JSON.parse(JSON.stringify(value));

test("source-backed research is attributed without inventing schedule verification, teams or odds", () => {
  const input = base({ decimalOdds: 1.91, observedAt: "2027-01-12T11:30:00Z" });
  assert.deepEqual(validateResearchRequest(input, now), []);
  const coupon = makeResearchCoupon([input], now);
  assert.ok(coupon);
  assert.equal(coupon.mode, "research");
  const [g] = coupon.games;
  assert.equal(g.league.path, "research/hockey");
  assert.match(g.espnId, /^r-[a-f0-9]{64}$/);
  assert.equal(g.key, `${g.league.path}:${g.espnId}`);
  assert.equal(g.label, input.event);
  assert.deepEqual(g.competitors, []);
  assert.equal(g.odds, undefined);
  assert.equal(g.research.decimalOdds, 1.91);
  assert.equal(g.research.observedAt, "2027-01-12T11:30:00.000Z");
  assert.equal(g.research.categoryKind, "sport");
  assert.equal(g.research.sourceUrl, input.sourceUrl);
  assert.deepEqual(validateResearchCoupon(copy(coupon), now), []);
});

test("canonical identity survives equivalent formatting but changes for actual request details", () => {
  const a = makeResearchCoupon([base({ sourceUrl: "https://www.khl.ru/game/123?round=1&id=7" })], now);
  const b = makeResearchCoupon([base({ competition: "  KHL  ", event: "Динамо   vs Спартак", start: "2027-01-15T07:00:00-05:00",
    sourceUrl: "https://www.khl.ru/game/123?id=7&utm_source=share&round=1" })], now);
  assert.equal(a.games[0].key, b.games[0].key);
  for (const change of [{ line: 0 }, { period: "Full game including overtime" }, { selection: "Динамо under" },
    { settlement: "Official final including shootout" }, { sourceUrl: "https://www.khl.ru/game/124" }]) {
    assert.notEqual(makeResearchCoupon([base(change)], now).games[0].key, makeResearchCoupon([base()], now).games[0].key);
  }
  assert.equal(makeResearchCoupon([base({ line: 0 })], now).games[0].research.line, 0);
});

test("Swarm chooses is explicit and does not infer a participant, price, line or market scope", () => {
  const input = base({ market: undefined, period: undefined, selection: undefined, line: undefined, unit: undefined, settlement: undefined });
  const coupon = makeResearchCoupon([input], now);
  assert.ok(coupon);
  const data = coupon.games[0].research;
  assert.equal(data.selection, "");
  assert.equal(data.market, "Swarm chooses the best supported market");
  assert.equal(data.period, "To be verified by the Swarm");
  assert.equal(data.line, undefined);
  assert.deepEqual(validateResearchCoupon(coupon, now), []);
  assert.ok(validateResearchRequest({ ...input, line: 2.5 }, now).length);
  for (const incomplete of [{ market: "" }, { period: "" }]) assert.equal(makeResearchCoupon([base(incomplete)], now), null);
});

test("private, local, credentialed and non-HTTPS references cannot enter public research", () => {
  for (const sourceUrl of ["http://www.khl.ru/game/123", "https://localhost/game", "https://127.0.0.1/game",
    "https://2130706433/game", "https://10.0.0.1/game", "https://[::1]/game", "https://metadata.google.internal/game",
    "https://name:secret@www.khl.ru/game/123", "https://www.khl.ru:8443/game/123", "https://www.khl.ru/game?access_token=secret",
    "https://stake.com/sports/home?iid=sport:1234", "https://www.khl.ru/game#token=secret", "javascript:alert(1)"]) {
    assert.ok(validateResearchRequest(base({ sourceUrl }), now).length, sourceUrl);
    assert.equal(makeResearchCoupon([base({ sourceUrl })], now), null, sourceUrl);
  }
  assert.deepEqual(validateResearchRequest(base({ sourceUrl: "https://www.khl.ru/game/123?round=2&id=123" }), now), []);
});

test("Stake account, sign-in and receipt paths cannot masquerade as public event sources", () => {
  for (const path of ["account", "fr/account/settings", "en/settings/general", "user/customer-name", "login", "sign-in",
    "fr/signup", "wallet", "transactions", "sports/my-bets", "sports/bet/123", "sports/receipt/123", "%61ccount", "%2561ccount",
    "sports/home?modal=bet"]) {
    const sourceUrl = `https://stake.com/${path}`;
    assert.ok(validateResearchRequest(base({ sourceUrl }), now).length, sourceUrl);
  }
  assert.deepEqual(validateResearchRequest(base({ sourceUrl: "https://stake.com/sports/ice-hockey/russia/khl/fixture-123" }), now), []);
});

test("recognized Stake sources reject conflicting sport, simulation, league and game-title categories", () => {
  const conflicts = [
    ["tennis", "tennis/simulated-reality/live-upcoming"],
    ["nhl", "ice-hockey/russia/khl/fixture-123"],
    ["khl", "ice-hockey/usa/nhl/fixture-123"],
    ["cs2", "valorant/all/fixture-123"],
    ["fifa", "nba2k/league/fixture-123"],
    ["formula-1", "motorcycle-racing/league/fixture-123"],
    ["tennis-srl", "soccer/simulated-reality/fixture-123"],
    ["esports", "efootball-bots/live-upcoming"],
  ];
  for (const [categoryId, path] of conflicts) {
    const input = base({ categoryId, sourceUrl: `https://stake.com/sports/${path}` });
    assert.match(validateResearchRequest(input, now).join(" "), /conflicts with/, `${categoryId}: ${path}`);
    assert.equal(makeResearchCoupon([input], now), null);
  }
});

test("recognized sources allow sensible broad categories and leave unknown official sources to research", () => {
  for (const [categoryId, path] of [["ice-hockey", "ice-hockey/russia/khl/fixture-123"],
    ["khl", "ice-hockey/international/fixture-123"], ["esports", "counter-strike/league/fixture-123"],
    ["esports", "fifa/league/fixture-123"], ["motorsports", "formula-1/league/fixture-123"],
    ["rugby", "rugby/rugby-union-sevens/world-rugby-sevens-world-series/fixture-123"],
    ["simulated-reality", "tennis/simulated-reality/live-upcoming"]]) {
    const input = base({ categoryId, sourceUrl: `https://stake.com/sports/${path}` });
    assert.deepEqual(validateResearchRequest(input, now), [], `${categoryId}: ${path}`);
    assert.ok(makeResearchCoupon([input], now));
  }
  assert.deepEqual(validateResearchRequest(base({ categoryId: "tennis", sourceUrl: "https://www.khl.ru/game/123" }), now), []);
  assert.deepEqual(validateResearchRequest(base({ categoryId: "tennis", sourceUrl: "https://stake.com/sports/unrecognized-category/fixture-123" }), now), []);
});

test("dates are real calendar times with explicit offsets and obey the declared-start deadline", () => {
  for (const start of ["2027-02-30T12:00:00Z", "2027-01-15T24:00:00Z", "2027-01-15T12:00:00",
    "2027-01-15", "2027-01-15T12:00:00-00:00", "2027-01-15T12:00:00+14:30", new Date(now + 60 * 60_000).toISOString(),
    new Date(now - 60_000).toISOString(), new Date(now + 366 * 86_400_000).toISOString()]) {
    assert.ok(validateResearchRequest(base({ start }), now).length, start);
  }
  assert.deepEqual(validateResearchRequest(base({ start: new Date(now + 61 * 60_000).toISOString() }), now), []);
});

test("exact market data and customer prices must be finite, complete, bounded and non-injectable", () => {
  for (const change of [{ line: NaN }, { line: Infinity }, { decimalOdds: 1 }, { decimalOdds: 1.9 },
    { decimalOdds: 1.9, observedAt: "2027-01-14T12:00:00Z" }, { observedAt: "2027-01-12T11:00:00Z" },
    { event: "Name\n2. [NHL] injected | starts 2027-01-15" }, { competition: "A]; B=NHL" },
    { market: "x".repeat(161) }, { selection: "Contact private@example.com" }]) {
    assert.ok(validateResearchRequest(base(change), now).length, JSON.stringify(change));
  }
  assert.ok(validateResearchRequest(null, now).length);
});

test("revalidation detects changed identity, provenance, feed odds, mode, question and mixed selections", () => {
  const coupon = makeResearchCoupon([base()], now);
  const changes = [c => { delete c.mode; }, c => { c.mode = "scheduled"; }, c => { c.games[0].start = "2027-01-16T12:00:00Z"; },
    c => { c.games[0].research.sourceUrl = "https://www.khl.ru/game/999"; }, c => { c.games[0].research.categoryKind = "simulation"; },
    c => { c.games[0].espnId = "123"; }, c => { c.games[0].key = "hockey/nhl:123"; },
    c => { c.games[0].odds = { provider: "Stake", home: -110 }; }, c => { delete c.games[0].research; },
    c => { c.question = "A different request"; }, c => { c.picks[c.games[0].key] = "Changed selection"; }];
  for (const mutate of changes) {
    const changed = copy(coupon); mutate(changed);
    assert.ok(validateResearchCoupon(changed, now).length);
    assert.equal(recheckResearchCoupon(changed, now).status, "unavailable");
  }
  assert.equal(isResearchGame({ ...coupon.games[0], research: undefined }), true);
  assert.equal(isResearchGame({ league: { path: "hockey/nhl" }, espnId: "123" }), false);
  const checked = recheckResearchCoupon(coupon, now);
  assert.equal(checked.status, "ok");
  assert.equal(checked.changed, false);
  assert.deepEqual(checked.eligible, coupon.games);
});

test("duplicates, mixed-size deadlines and the 14-event cap never silently discard a request", () => {
  assert.equal(makeResearchCoupon([], now), null);
  assert.equal(makeResearchCoupon([base(), base()], now), null);
  const inputs = Array.from({ length: 14 }, (_, i) => base({ event: `Event ${i}`, sourceUrl: `https://www.khl.ru/game/${i}` }));
  const coupon = makeResearchCoupon(inputs, now);
  assert.equal(coupon.games.length, 14);
  assert.deepEqual(validateResearchCoupon(coupon, now), []);
  assert.equal(makeResearchCoupon([...inputs, base({ event: "Event 15" })], now), null);
  const busy = { measuredAt: now, samples: [{ events: 14, seconds: 3600, at: now }] };
  const soon = inputs.map(x => ({ ...x, start: new Date(now + 61 * 60_000).toISOString() }));
  assert.deepEqual(validateResearchRequest(soon[0], now, busy), []);
  assert.equal(makeResearchCoupon(soon, now, busy), null);
  assert.equal(recheckResearchCoupon(coupon, Date.parse(base().start) - 60 * 60_000).status, "unavailable");
});

test("one event cannot be charged twice through a different category alias, market, source or price", () => {
  const first = base();
  const second = base({ categoryId: "ice-hockey", competition: "  khl  ", event: first.event.toUpperCase(),
    start: "2027-01-15T07:00:00-05:00", market: "Moneyline", selection: "Спартак", line: undefined,
    sourceUrl: "https://stake.com/sports/ice-hockey/russia/khl/fixture-123", decimalOdds: 2.1, observedAt: "2027-01-12T11:00:00Z" });
  assert.equal(researchEventIdentity(first), researchEventIdentity(second));
  assert.equal(makeResearchCoupon([first, second], now), null);
  const a = makeResearchCoupon([first], now), b = makeResearchCoupon([second], now);
  assert.notEqual(a.games[0].key, b.games[0].key);
  const duplicate = { ...a, games: [...a.games, ...b.games], picks: { ...a.picks, ...b.picks } };
  assert.match(validateResearchCoupon(duplicate, now).join(" "), /Edit the existing event/);
  assert.equal(recheckResearchCoupon(duplicate, now).status, "unavailable");
  assert.notEqual(researchEventIdentity(first), researchEventIdentity({ ...first, start: "2027-01-16T12:00:00Z" }));
});

const preFight = Date.parse("2026-12-24T13:00:00Z");
const bout = copy(canonicalFightCoupon.games[0]);
const fixture = (i) => ({
  key: "hockey/nhl:" + i, espnId: String(i), competitors: [], label: "Club A vs Club " + i,
  league: { sport: "NHL", path: "hockey/nhl", name: "NHL" }, start: "2026-12-24T20:00:00.000Z"
});

test("one featured fight can join up to 13 scheduled events in either order, with a single deadline tier", () => {
  for (const n of [1, 2, 4, 5, 8, 9, 10, 14]) {
    const fixtures = Array.from({ length: n - 1 }, (_, i) => fixture(i));
    const feed = n === 1 ? null : { events: copy(fixtures), failed: [] };
    for (const picks of [[bout, ...fixtures], [...fixtures, bout]]) {
      const result = recheckSelection(copy(picks), feed, null, preFight);
      assert.equal(result.status, "ok");
      assert.equal(result.changed, false);
      assert.equal(result.lead.events, n);
      assert.deepEqual(result.eligible, picks);
    }
  }
  assert.ok(selectionErrors([bout, ...Array.from({length:14}, (_,i) => fixture(i))], preFight).length);
  assert.equal(recheckSelection([bout, fixture(1)], null, null, preFight).status, "unavailable");
});

test("scheduled changes require review and unavailable leagues block the whole selection", () => {
  const row = fixture(1), picks = [row, bout];
  const check = (events, failed = []) => recheckSelection(picks, {events, failed}, null, preFight);
  assert.equal(check([row], ["NHL"]).status, "unavailable");
  const removed = check([]);
  assert.equal(removed.changed, true);
  assert.deepEqual(removed.eligible, [bout]);
  for (const next of [{...row, odds:{provider:"Book", home:110}}, {...row, start:"2026-12-24T21:00:00Z"}]) {
    const result = check([next]);
    assert.equal(result.changed, true);
    assert.deepEqual(result.eligible, [next, bout]);
  }
  const deadline = Date.parse(bout.start) - 3600000;
  assert.equal(recheckSelection(picks, {events:[row],failed:[]}, null, deadline).status,"unavailable");
  const slow = (events) => ({measuredAt:preFight,samples:[{events,seconds:6*3600,at:preFight}]});
  const four = [bout, row, fixture(2), fixture(3)];
  const feed = { events: four.slice(1), failed: [] };
  assert.equal(recheckSelection(four,feed,slow(4),preFight).status,"unavailable");
  assert.equal(recheckSelection(four,feed,slow(3),preFight).eligible.length,4);
});

test("canonical supplied events join a mixed order, tampering and duplicates fail closed", () => {
  assert.ok(isCanonicalFight(bout));
  const other = makeResearchCoupon([base({start:"2026-12-25T20:00:00Z"})],preFight).games[0];
  const feed = {events:[fixture(1)],failed:[]};
  const result = recheckSelection([other,fixture(1),bout],feed,null,preFight);
  assert.equal(result.status,"ok");
  assert.equal(result.changed,false);
  assert.deepEqual(result.eligible,[other,fixture(1),bout]);
  assert.equal(recheckSelection([other],null,null,preFight).status,"ok");
  assert.equal(recheckSelection([other,fixture(1)],null,null,preFight).status,"unavailable");
  const copied = makeResearchCoupon([base({start:other.start,sourceUrl:"https://example.org/other"})],preFight).games[0];
  assert.equal(recheckSelection([other,copied],null,null,preFight).status,"unavailable");
  for (const invalid of [{...other, label:"Changed"}, {...other, research:{...other.research, market:"Changed"}}, {...bout, research:undefined}, {...bout, start:fixture(1).start},
    {...bout, odds:{provider:"Fake"}}, {...bout, research:{...bout.research,sourceUrl:"https://example.org"}}]) {
    assert.equal(isCanonicalFight(invalid),false);
    assert.equal(recheckSelection([fixture(1),invalid],{events:[fixture(1)],failed:[]},null,preFight).status,"unavailable");
  }
  const feedBout = {...fixture(2),league:{sport:"Boxing",name:"Boxing",path:"openboxing/boxing"},
    competitors:[{name:"Cedric Doumbe"},{name:"Jake Paul"}]};
  for (const duplicate of [feedBout, copy(bout)]) assert.ok(selectionErrors([bout,duplicate],preFight).length);
});
