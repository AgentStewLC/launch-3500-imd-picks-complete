// V16.8.1 browser replay of the MLB review findings against a static export (Chromium via Playwright installed in
// $HOME/.imd-taste, outside the repo). From the repo root: SHOTS=<dir for screenshots> node web/scripts/mlb-revision-replay.mjs <distDir> [f1 f2 f3 f4 f6 f8]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname } from "node:path";
const pw = await import(process.env.PW ?? process.env.HOME + "/.imd-taste/node_modules/playwright/index.mjs");
const root = process.argv[2]; const only = process.argv.slice(3);
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2", ".webp": "image/webp", ".jpg": "image/jpeg" };
const srv = createServer(async (q, r) => { try { const p = join(root, decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/\/$/, "/index.html")); const b = await readFile(p); r.writeHead(200, { "content-type": MIME[extname(p)] ?? "application/octet-stream" }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise((ok) => srv.listen(0, ok)); const base = `http://127.0.0.1:${srv.address().port}/`;
const browser = await pw.chromium.launch();
const sg = (pk, date, away, home, { tbd = false, official = date.slice(0, 10), state = "Preview", score } = {}) => ({ gamePk: pk, gameDate: date, officialDate: official, gameType: "S", seriesDescription: "Spring Training", season: "2027",
  status: { abstractGameState: state, detailedState: state === "Preview" ? "Scheduled" : state, startTimeTBD: tbd }, venue: { name: "Park" }, teams: { away: { team: { id: 100 + pk % 97, name: away }, score: score?.[0] }, home: { team: { id: 200 + pk % 97, name: home }, score: score?.[1] } } });
const ev = (id, date, away, home, timeValid) => ({ id: String(id), date, timeValid, competitions: [{ id: String(id), date, timeValid, status: { type: { state: "pre" } }, competitors: [{ homeAway: "home", team: { displayName: home } }, { homeAway: "away", team: { displayName: away } }] }] });
const T = ["Toronto Blue Jays", "Pittsburgh Pirates", "Boston Red Sox", "Chicago White Sox", "Athletics", "Seattle Mariners", "New York Yankees", "Detroit Tigers", "Atlanta Braves", "Miami Marlins", "Houston Astros", "Texas Rangers", "Chicago Cubs", "San Diego Padres", "Kansas City Royals", "Colorado Rockies", "Minnesota Twins", "Tampa Bay Rays", "Baltimore Orioles", "Philadelphia Phillies", "Washington Nationals", "New York Mets", "St. Louis Cardinals", "Milwaukee Brewers", "Los Angeles Dodgers", "Arizona Diamondbacks", "San Francisco Giants", "Los Angeles Angels", "Cleveland Guardians", "Cincinnati Reds", "Seattle Mariners", "Northeastern Huskies", "Boston Red Sox", "Toronto Blue Jays"];
const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: typeof body === "string" ? body : JSON.stringify(body) });
const ranged = (games) => (url) => { const q = new URL(url).searchParams; const s = q.get("startDate"), e = q.get("endDate"); const g = games.filter((x) => x.officialDate >= s && x.officialDate <= e);
  if (q.get("fields")) return { dates: [...new Set(g.map((x) => x.officialDate))].sort().map((d) => ({ date: d, totalGames: g.filter((x) => x.officialDate === d).length })) };
  return { dates: [...new Set(g.map((x) => x.officialDate))].sort().map((d) => ({ date: d, games: g.filter((x) => x.officialDate === d) })) }; };
async function open({ time, tz = "America/New_York", w = 390, h = 844, hash = "#/sports/MLB", stats, espn }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, timezoneId: tz, locale: "en-US" });
  const page = await ctx.newPage(); const log = { stats: 0, errors: [] };
  page.on("pageerror", (e) => log.errors.push(String(e)));
  await page.clock.setFixedTime(new Date(time));
  await page.route("**/*", (route) => {
    const u = route.request().url();
    if (u.startsWith(base)) return route.continue();
    if (u.includes("statsapi.mlb.com")) { log.stats++; return stats(route, u); }
    if (u.includes("site.api.espn.com")) return espn(route, u);
    return route.abort();
  });
  await page.goto(base + hash);
  return { page, ctx, log };
}
const cards = (page) => page.$$eval("div.game", (els) => els.map((e) => ({ text: e.innerText.replace(/\s+/g, " "), cls: e.className, opacity: getComputedStyle(e).opacity, disabled: e.querySelector(".game-hit")?.disabled })));
const out = {};
const FEB19 = Array.from({ length: 17 }, (_, i) => i === 14 ? sg(868344, "2027-02-19T08:33:00Z", "Cleveland Guardians", "Cincinnati Reds", { tbd: true }) : i === 15 ? sg(868575, "2027-02-19T08:33:00Z", "Northeastern Huskies", "Boston Red Sox", { tbd: true })
  : sg(868500 + i, `2027-02-19T${17 + (i % 6)}:05:00Z`, T[2 * i], T[2 * i + 1]));
const S = {
  async f1() { // 7504aa30
    const games = Array.from({ length: 17 }, (_, i) => sg(868500 + i, `2027-02-19T${17 + (i % 6)}:05:00Z`, T[2 * i], T[2 * i + 1]));
    const { page, ctx } = await open({ time: "2026-12-01T17:00:00Z", stats: (r, u) => json(r, ranged(games)(u)), espn: (r, u) => (u.includes("baseball/mlb/scoreboard?dates=20270219") ? r.fulfill({ status: 200, contentType: "application/json", body: "<html>" }) : json(r, { events: [] })) });
    await page.waitForTimeout(3000); const c = await cards(page);
    out.f1 = { mlbCards: c.length, viewOnly: c.filter((x) => /View only/.test(x.text)).length, gapNote: await page.locator("text=Coverage gap").count(), retry: await page.locator("text=Retry schedules").count() };
    await ctx.close();
  },
  async f2() { // 4db97655 + 4f1e1834 + 71e75a04
    const games = [sg(868573, "2027-02-19T18:05:00Z", "Toronto Blue Jays", "Pittsburgh Pirates"), sg(868344, "2027-02-19T05:00:00Z", "Cleveland Guardians", "Cincinnati Reds", { tbd: true }), sg(868575, "2027-02-19T08:33:00Z", "Northeastern Huskies", "Boston Red Sox", { tbd: true })];
    const espnDay = { events: [ev(401917883, "2027-02-19T05:00Z", "Toronto Blue Jays", "Pittsburgh Pirates", false), ev(401917876, "2027-02-19T05:00Z", "Cleveland Guardians", "Cincinnati Reds", false), ev(401917877, "2027-02-19T08:33Z", "Northeastern Huskies", "Boston Red Sox", false)] };
    const opts = { time: "2026-12-01T17:00:00Z", stats: (r, u) => json(r, ranged(games)(u)), espn: (r, u) => json(r, u.includes("baseball/mlb/scoreboard?dates=20270219") ? espnDay : { events: [] }) };
    let { page, ctx } = await open(opts);
    await page.waitForTimeout(3000); let c = await cards(page);
    const jays = c.find((x) => /Blue Jays/.test(x.text));
    const ne = page.locator("div.game", { hasText: "Northeastern" });
    await ne.locator(".game-more").click(); await page.waitForTimeout(800);
    const neStyle = await ne.evaluate((e) => ({ opacity: getComputedStyle(e).opacity, credit: getComputedStyle(e.querySelector(".mlb-stats .fine") ?? e).color, link: getComputedStyle(e.querySelector(".mlb-stats a") ?? e).color }));
    await page.screenshot({ path: `${process.env.SHOTS}/f2-390.png` });
    out.f2 = { jays: jays?.text.slice(0, 140), jaysDisabled: jays?.disabled, northeastern: neStyle };
    // Search for the TBD Guardians fixture by its displayed date (LA).
    await ctx.close();
    ({ page, ctx } = await open({ ...opts, tz: "America/Los_Angeles" })); await page.waitForTimeout(2500);
    const s = page.locator("input[type=search]");
    await s.fill("2027-02-19"); await page.waitForTimeout(300); const a19 = (await cards(page)).filter((x) => /Guardians/.test(x.text)).length;
    await s.fill("2027-02-18"); await page.waitForTimeout(300); const a18 = (await cards(page)).filter((x) => /Guardians/.test(x.text)).length;
    out.f5 = { guardiansOn19: a19, guardiansOn18: a18 }; await ctx.close();
    ({ page, ctx } = await open({ ...opts, w: 1440, h: 900, hash: "#/" })); await page.waitForTimeout(3000);
    out.f10 = { nextUp: await page.$$eval(".hs-list .hs-name", (e) => e.map((x) => x.textContent)), upcomingCards: (await cards(page)).map((x) => x.text.slice(0, 60)) }; await ctx.close();
  },
  async f3() { // 61c09684
    const games = [sg(990001, "2027-07-01T02:10:00Z", "Los Angeles Dodgers", "San Francisco Giants", { official: "2027-06-30" }), sg(990002, "2027-07-01T22:10:00Z", "Seattle Mariners", "Athletics")];
    const { page, ctx } = await open({ time: "2027-07-01T00:15:00Z", tz: "America/Los_Angeles", stats: (r, u) => json(r, ranged(games)(u)), espn: (r) => json(r, { events: [] }) });
    await page.waitForTimeout(3000); out.f3 = (await cards(page)).map((x) => x.text.slice(0, 80)); await ctx.close();
  },
  async f4() { // 3e4e3469
    const t0 = Date.parse("2026-12-01T17:00:00Z");
    const nhl = { events: Array.from({ length: 9 }, (_, i) => ev(7000 + i, new Date(t0 + (i + 3) * 3600e3).toISOString(), "Boston Bruins", "Toronto Maple Leafs")) };
    const nba = { events: Array.from({ length: 8 }, (_, i) => ev(8000 + i, new Date(t0 + (i + 3) * 3600e3).toISOString(), "Boston Celtics", "New York Knicks")) };
    let first = true;
    const { page, ctx } = await open({ time: "2026-12-01T17:00:00Z", hash: "#/", stats: (r) => { if (first) { first = false; return new Promise(() => {}); } return json(r, {}, 503); },
      espn: (r, u) => json(r, u.includes("hockey/nhl/") ? nhl : u.includes("basketball/nba/") ? nba : { events: [] }) });
    await page.locator("a.btn.primary", { hasText: "Select events" }).first().click();
    await page.waitForTimeout(3000);
    const at3 = { cards: (await cards(page)).length, skeletons: await page.locator("li.game.skeleton").count(), nhlChip: await page.locator(".chip", { hasText: "NHL" }).count() };
    await page.waitForTimeout(9500);
    const at12 = { cards: (await cards(page)).length, skeletons: await page.locator("li.game.skeleton").count() };
    await page.screenshot({ path: `${process.env.SHOTS}/f4-390.png` });
    out.f4 = { at3s: at3, at12_5s: at12 }; await ctx.close();
  },
  async f6() { // 404ac2f9, run on the VITE_MLB_STATSAPI=off build
    const { page, ctx, log } = await open({ time: "2026-12-01T17:00:00Z", stats: (r) => json(r, { dates: [] }), espn: (r) => json(r, { events: [] }) });
    await page.waitForTimeout(3000); out.f6 = { statsRequests: log.stats, board: await page.locator(".mlb-board").count() }; await ctx.close();
  },
  // V16.8.2 revision findings (08eef2f2, 9409daee, b7c5e797). The 17 Feb 19 fixtures; two are date-only (TBD) with
  // placeholder instants, as in the official capture (868344 Guardians at Reds, 868575 Northeastern at Red Sox).
  async r1() { // 08eef2f2: ESPN Feb 19 never answers
    const { page, ctx } = await open({ time: "2026-12-01T17:00:00Z", stats: (r, u) => json(r, ranged(FEB19)(u)), espn: (r, u) => (u.includes("baseball/mlb/scoreboard?dates=20270219") ? new Promise(() => {}) : json(r, { events: [] })) });
    await page.waitForTimeout(13000); const c = await cards(page);
    await page.screenshot({ path: `${process.env.SHOTS}/r1-390.png` });
    out.r1 = { mlbCards: c.length, viewOnly: c.filter((x) => /View only/.test(x.text)).length, retry: await page.locator("text=Retry schedules").count(), gapNote: (await page.locator(".notice, [role=status]").allInnerTexts()).join(" | ").replace(/\s+/g, " ").slice(0, 300), board: (await page.locator(".mlb-board").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 200) };
    await ctx.close();
  },
  async r2() { // 9409daee: the season's last final in the current window, next season in February
    const games = [sg(849799, "2026-10-28T23:08:00Z", "Milwaukee Brewers", "Tampa Bay Rays", { state: "Final", score: [4, 1] }), ...FEB19];
    const { page, ctx, log } = await open({ time: "2026-10-29T18:00:00Z", stats: (r, u) => { log.urls = [...(log.urls ?? []), u.replace(/^.*schedule\?/, "")]; return json(r, ranged(games)(u)); }, espn: (r) => json(r, { events: [] }) });
    await page.waitForTimeout(3500); const c = await cards(page);
    out.r2 = { mlbCards: c.length, first: c[0]?.text.slice(0, 80), empty: await page.locator("text=No upcoming MLB games have been published").count(), board: (await page.locator(".mlb-board").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 200), requests: log.urls?.filter((u) => !u.includes("linescore&") || true).slice(0, 6) };
    await ctx.close();
  },
  async r3() { // b7c5e797: Feb 19 8:00 AM in Los Angeles, two date-only fixtures whose placeholder instant has passed
    const { page, ctx } = await open({ time: "2027-02-19T16:00:00Z", tz: "America/Los_Angeles", stats: (r, u) => json(r, ranged(FEB19)(u)), espn: (r) => json(r, { events: [] }) });
    await page.waitForTimeout(3500); const c = await cards(page);
    await page.screenshot({ path: `${process.env.SHOTS}/r3-390.png`, fullPage: false });
    out.r3 = { mlbCards: c.length, tbd: c.filter((x) => /Time to be confirmed/.test(x.text)).map((x) => ({ text: x.text.slice(0, 90), disabled: x.disabled, viewOnly: /View only/.test(x.text) })) };
    await ctx.close();
  },
  async f8() { // 9ab25019
    const { page, ctx, log } = await open({ time: "2026-12-01T17:00:00Z", stats: (r) => json(r, { dates: [] }), espn: (r) => json(r, { events: [] }) });
    await page.waitForTimeout(3000); out.f8 = { board: (await page.locator(".mlb-board").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 220), cards: (await cards(page)).length, errors: log.errors }; await ctx.close();
  },
};
for (const k of Object.keys(S)) if (!only.length || only.includes(k)) { try { await S[k](); } catch (e) { out[k] = { error: String(e).slice(0, 300) }; } }
console.log(JSON.stringify(out, null, 1));
await browser.close(); srv.close();
