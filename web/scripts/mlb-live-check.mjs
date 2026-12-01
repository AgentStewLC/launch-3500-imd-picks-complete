// V16.8 live check of the MLB adapter against the real MLB Stats API and ESPN. Run from web/: node scripts/mlb-live-check.mjs src/mlb.ts
import { build } from "esbuild"; import { writeFileSync } from "node:fs"; import { pathToFileURL } from "node:url"; import { tmpdir } from "node:os"; import { join } from "node:path";
const tmp = join(tmpdir(), "mlb-live.mjs");
const out = await build({ entryPoints: [process.argv[2]], bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" } });
writeFileSync(tmp, out.outputFiles[0].text);
const mlb = await import(pathToFileURL(tmp).href);
const LG = { id: 4, sport: "MLB", name: "MLB", path: "baseball/mlb", teams: true };
const urls = []; const fx = async (u, i) => { const r = await fetch(u, i); urls.push(`${r.status} ${u}`); return r; };
const now = new Date();
console.log("Live check", now.toISOString());
const all = await mlb.upcomingMlb(now, undefined, fx);
const { games, gaps } = await mlb.loadMlb(LG, undefined, fx, now);
const m = mlb.mlbMeta();
console.log("meta", JSON.stringify(m));
console.log(`window ${all.from}..${all.to} offseason=${all.offseason}; upcoming MLB games retrieved: ${games.length}; joined to ESPN (selectable): ${games.filter((g) => g.mlb.joined && !g.unconfirmed).length}; view-only: ${games.filter((g) => g.unconfirmed).length}; ESPN gaps: ${gaps.length}`);
const types = {}; games.forEach((g) => (types[g.mlb.series ?? g.mlb.type] = (types[g.mlb.series ?? g.mlb.type] ?? 0) + 1)); console.log("by series", JSON.stringify(types));
for (const g of games.slice(0, 12)) console.log(`  ${g.mlb.pk} ${g.start} ${g.label} | ${g.venue ?? ""} | key ${g.key}${g.unconfirmed ? " (view-only)" : ""} | NY ${new Date(g.start).toLocaleString("en-US", { timeZone: "America/New_York" })} | Tokyo ${new Date(g.start).toLocaleString("en-US", { timeZone: "Asia/Tokyo" })}`);
const dl = await fx(mlb.datesUrl(now.toISOString().slice(0, 10), "2027-10-31")); const dj = await dl.json();
console.log(`whole published schedule to 2027-10-31: totalGames=${dj.totalGames}, first date ${dj.dates?.[0]?.date}`);
const s = await mlb.mlbScores(now, fx);
console.log(`scores: live ${s.live.length}; latest finals ${s.finals.length} on ${s.finalsDate}`); s.finals.forEach((g) => console.log(`  FINAL ${g.away.name} ${g.away.score} at ${g.home.name} ${g.home.score} (${g.series ?? g.type})`));
const g0 = games[0];
for (const id of [g0.mlb.awayId, g0.mlb.homeId]) { const t = await mlb.teamStats(id, g0.mlb.season, fx); console.log(`team ${id} season ${t?.season}: AVG ${t?.hitting?.avg} OPS ${t?.hitting?.ops} HR ${t?.hitting?.homeRuns} ERA ${t?.pitching?.era} WHIP ${t?.pitching?.whip} W-L ${t?.pitching?.wins}-${t?.pitching?.losses}; leaders ${t?.leaders.map((l) => `${l.category} ${l.name} ${l.value}`).join("; ")}`); }
const pp = games.find((g) => g.mlb.awayProbable || g.mlb.homeProbable);
console.log("probable pitchers announced in window:", pp ? `${pp.label}: ${pp.mlb.awayProbable?.name ?? "-"} / ${pp.mlb.homeProbable?.name ?? "-"}` : "none yet (MLB announces them a few days before each game)");
const ps = await mlb.pitcherStats(592332, "2026", fx); console.log("pitcher 592332 (Kevin Gausman) 2026:", JSON.stringify({ era: ps?.stat.era, whip: ps?.stat.whip, so: ps?.stat.strikeOuts, ip: ps?.stat.inningsPitched, w: ps?.stat.wins, l: ps?.stat.losses }));
const r = await fetch(mlb.scheduleUrl(all.from, all.from)); const j = await r.json(); console.log("copyright field:", j.copyright);
console.log("\nEndpoints called (HTTP status):"); [...new Set(urls)].forEach((u) => console.log("  " + u));
