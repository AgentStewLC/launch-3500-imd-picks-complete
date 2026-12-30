import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const output = await build({ entryPoints: [fileURLToPath(new URL("../src/sportNavigation.ts", import.meta.url))], bundle: true, platform: "node", format: "esm", write: false, logLevel: "silent" });
const { publicSportTabs } = await import("data:text/javascript;base64," + Buffer.from(output.outputFiles[0].text).toString("base64"));
const supported = ["UFC", "NHL", "NFL", "NBA", "MLB", "Tennis", "Football", "Cricket", "Boxing", "Golf", "Motorsports", "Rugby", "Volleyball", "Floorball", "Water polo"];

test("core sport controls remain available before loading and after a completely failed or empty schedule", () => {
  assert.deepEqual(publicSportTabs(supported, []), supported);
  assert.deepEqual(publicSportTabs(supported, [], "All"), supported);
  assert.deepEqual(publicSportTabs(supported, [], "Favorites"), supported);
  assert.deepEqual(publicSportTabs(supported, ["Cricket", "Volleyball"], "NHL"), supported);
});

test("dynamic sports appear only from the loaded inventory or the current selection", () => {
  const loaded = ["Basketball", "Handball", "Basketball", "NHL"];
  assert.deepEqual(publicSportTabs(supported, loaded), [...supported, "Basketball", "Handball"]);
  assert.deepEqual(publicSportTabs(supported, [], "Darts"), [...supported, "Darts"]);
  assert.equal(publicSportTabs(supported, []).includes("Darts"), false);
  assert.deepEqual(loaded, ["Basketball", "Handball", "Basketball", "NHL"]);
});

test("retired KHL cannot reappear through loaded feeds, a saved alias route, or supported labels", () => {
  for (const alias of ["KHL", "khl", "КХЛ", "Kontinental Hockey League"]) {
    assert.deepEqual(publicSportTabs([...supported, alias], [alias, "NHL"], alias), supported);
  }
});

test("active public category aliases remain navigable without requiring fixtures", () => {
  for (const alias of ["nhl", "National Hockey League", "MMA", "American football", "Basketball"]) {
    const tabs = publicSportTabs(supported, [], alias);
    assert.equal(tabs.includes(alias), true, alias);
    for (const sport of ["NHL", "NFL", "NBA", "UFC"]) assert.equal(tabs.includes(sport), true, sport);
    assert.equal(tabs.length, supported.length + 1);
  }
});

const bundle = await build({
  stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `
    export { dedupe } from "./src/search";
    export { workerCoverageGaps, browseWorkerGames } from "./src/games";
  ` },
  bundle: true, platform: "node", format: "esm", jsx: "automatic", write: false,
  define: { "import.meta.env": "{}" }, logLevel: "silent",
});
const G = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const { dedupe } = G;

test("identical names and time in separate competitions remain selectable", () => {
 const game = {key:"1", espnId:"1", start:"2027-01-01T18:00:00Z", competitors:[{name:"Brown"},{name:"Yale"}],
   league:{path:"basketball/mens", name:"Men", sport:"Basketball"}};
 const mirror = {...game,key:"mirror",league:{...game.league,path:"basketball/mirror"}};
 assert.deepEqual(dedupe([game,mirror]),[game]);
 const other = {...game, key:"other", espnId:"other", league:{...game.league, path:"another/league",name:"Women"}};
 assert.deepEqual(dedupe([game, other, game]),[game,other]);
});

test("worker coverage reports gaps and cached failure rows lose prices and expire", () => {
 const now = Date.parse("2026-12-30T01:00:00Z");
 const row = { id:"boxing:openboxing:42", sport:"boxing", league:"Title", name:"A vs B",
   startUtc:"2026-12-31T00:00:00Z", participants:["A","B"], source:"OpenBoxing",
   odds:{provider:"sample",home:-105,away:104,observedAt:"2026-12-30T00:59:00Z"} };
 const w = {at:now, snapAt:now, failed:false, data:{events:[row],status:[
  {sport:"boxing",state:"partial"}, {sport:"darts",state:"failed"}, {sport:"cricket",state:"ok"}]}};
 assert.deepEqual(G.workerCoverageGaps(w),["Boxing","Darts"]);
 assert.equal(G.browseWorkerGames(w,now)[0].odds.home,-105);
 const failed = {...w,failed:true,at:now+900001};
 assert.equal(G.browseWorkerGames(failed,now+1000)[0].odds,undefined);
 assert.deepEqual(G.browseWorkerGames(failed,now+900001),[]);
 assert.deepEqual(G.browseWorkerGames({...failed,snapAt:undefined},now),[]);
 assert.ok(G.workerCoverageGaps(failed).includes("Cricket"));
});
