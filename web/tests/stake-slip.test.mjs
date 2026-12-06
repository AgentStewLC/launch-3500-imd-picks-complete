import test from "node:test";
import assert from "node:assert/strict";
import { stakeLink, readSlip, readIdeas, matchingGames, makeCoupon, receiptTime, reviewSlip, sharedSelection, shareSelection, suggestedGames } from "../src/stakeSlip.ts";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
globalThis.localStorage ??= { getItem: () => null, setItem() {} };
globalThis.document ??= { documentElement: {} };
const out = await build({ entryPoints: [fileURLToPath(new URL("../src/orders.ts", import.meta.url))], bundle: true, platform: "node", format: "esm", write: false, logLevel: "silent" });
const modulePath = join(mkdtempSync(join(tmpdir(), "imd-stake-")), "orders.mjs");
writeFileSync(modulePath, out.outputFiles[0].text);
const { jobBody, selectionIdOfBody, validatePayload } = await import(pathToFileURL(modulePath));

const fixture = (key, a, b) => ({ key, label: a+" at "+b, title: a+" at "+b, start: "2027-01-12T00:00:00Z", espnId: key, league: { id: 1, name:"NHL", path:"hockey/nhl", teams:true, sport:"NHL" }, competitors:[{name:a},{name:b}] });
const hockey = fixture("22","New Jersey Devils","Pittsburgh Penguins");
const other = fixture("11","Washington Capitals","Calgary Flames");
test("only sports receipts and sport IDs open; trackers are stripped",()=>{
 const from="https://stake.com/fr/sports/home?iid=sport%3A12345&modal=bet&source=link_shared&offer=test";
 assert.equal(stakeLink(from),stakeLink("sport:12345"));
 assert.ok(!stakeLink(from).includes("offer"));
 for(const bad of ["casino:1","https://stake.com.evil.test/sports?iid=sport:1","https://evil.test@stake.com/sports?iid=sport:1","https://stake.com/account?iid=sport:1","https://stake.com/sports","https://stake.com/sports?iid=casino:1"]) assert.equal(stakeLink(bad),null);
});
test("copies the specific team total, line and direction; skips the account and payment",()=>{
 const raw="ID du Pari:\n123 456\nPari combiné à 2 sélections\n8,83\nPlus de 2.5\nNew Jersey Devils total\n1,45\nSam. 05 Déc.\n15:00\nPittsburgh Penguins\nNew Jersey Devils\n4\n7\nMoins de 3.5\nWashington Capitals total\n1,26\nEn Direct\nDeuxième Break\nCalgary Flames\nWashington Capitals\n1\n2\nMise\nPrivate money detail";
 const rows=readSlip(raw);
 assert.deepEqual(readSlip("Stake\n"+raw),rows);
 assert.deepEqual(rows.map(r=>r.pick),["New Jersey Devils total · Plus de 2.5","Washington Capitals total · Moins de 3.5"]);
 assert.deepEqual(rows.map(r=>r.started),[true,true]);
 assert.deepEqual(matchingGames(rows[0],[hockey]),[]);
 assert.equal(rows[1].fixture,"Calgary Flames vs Washington Capitals");
});
test("the user confirms dates, and a stale or ambiguous match never becomes a different fixture",()=>{
 const row=readSlip("New Jersey Devils vs Pittsburgh Penguins | NJ Devils +1.5")[0];
 assert.deepEqual(matchingGames(row,[hockey,other]),[hockey]);
 assert.deepEqual(matchingGames({...row,start:Date.parse("2025-01-12")},[hockey]),[]);
 assert.equal(receiptTime(row.fixture,new Map([["new jersey devils",123],["pittsburgh penguins",123]])),123);
 assert.equal(receiptTime(row.fixture,new Map([["new jersey devils",124],["pittsburgh penguins",123]])),undefined);
 assert.equal(makeCoupon([{...row,key:"missing"}],[hockey]),null);
});
test("compact coupon preserves picks, same-game legs and event order, even beyond the ordinary question limit",()=>{
 const first="Team total, regular time only, "+ "quoted line ".repeat(3)+" under 3.5";
 const rows=[{key:hockey.key,pick:first,fixture:""},{key:other.key,pick:"Flames +1.5",fixture:""},{key:hockey.key,pick:"OT included, New Jersey "+ "market detail ".repeat(5)+" over 2.5",fixture:""}];
 const c=makeCoupon(rows,[hockey,other]); assert.deepEqual(c.games.map(g=>g.key),["11","22"]);
 assert.match(c.question,/1=Flames \+1.5; 2=Team total/); assert.ok(c.question.length>280);
 const j=jobBody(c.games,c.question,"","en",1,true);
 assert.ok(j.fits); assert.equal(validatePayload(j.body,2),null); assert.ok(j.body.includes(c.question));
 assert.equal(selectionIdOfBody(j.body),j.slipId);
 assert.notEqual(jobBody(c.games,"","","en").slipId,j.slipId);
 assert.equal(makeCoupon([{key:hockey.key,pick:"https://stake.com/private",fixture:""}],[hockey]),null);
});
test("formatted IDs, pasted ideas and later-arriving schedules",()=>{
 assert.equal(stakeLink("ID du Pari: 706 354 921"),stakeLink("sport:706354921"));
 const [idea]=readIdeas("Devils +1.5");
 assert.equal(reviewSlip([idea],[hockey,other],()=>false)[0].state,"match");
 assert.deepEqual(suggestedGames(idea.fixture,[other,hockey]),[hockey]);
 const pair=readIdeas("New Jersey Devils vs Pittsburgh Penguins");
 assert.equal(reviewSlip(pair,[],()=>false)[0].state,"match");
 const [r]=reviewSlip(pair,[hockey],()=>false);
 assert.equal(r.state,"ready"); assert.equal(r.line.swarmPick,true); assert.equal(r.game.key,hockey.key);
});
test("mixed slips charge for eligible games only, retain excluded entries, and round-trip through a first-party share link",()=>{
 const rows=[{fixture:"Old game",pick:"Over 3.5",started:true},{fixture:hockey.label,key:hockey.key,pick:"Over 2.5"},
 {fixture:other.label,pick:"Over 5.5",excluded:true},{fixture:"Unknown game",pick:"Over 3.5"}];
 const future={...hockey,start:new Date(Date.now()+86400000).toISOString()};
 const review=reviewSlip(rows,[future,other],()=>false);
 assert.deepEqual(review.map(r=>r.state),["closed","ready","excluded","match"]);
 const shares=sharedSelection(new URL(shareSelection(review,"https://imdpicks.com/#/stake")).hash);
 assert.equal(shares.length,1); assert.equal(shares[0].pick,"Over 2.5");
 assert.deepEqual(reviewSlip(shares,[future],()=>false).map(r=>r.state),["ready"]);
 assert.equal(makeCoupon(shares,[future]).games.length,1);
 assert.deepEqual(sharedSelection("#/stake?picks=%7B"),[]);
 const late={...shares[0],start:Date.now()-60000}; assert.equal(reviewSlip([late],[future],()=>false)[0].state,"closed");
});
test("repeated research keeps the same tier with a new receipt and refreshed evidence for 1, 5 and 14 games",()=>{
 for(const n of [1,5,14]) {
   const games=Array.from({length:n},(_,i)=>fixture("game"+i,"Home "+i,"Away "+i));
   const c=makeCoupon(games.map(g=>({key:g.key,fixture:g.label,pick:"Over 2.5"})),games,"Check the expected goalie");
   const earlier=jobBody(games,c.question,"","en",1,true);
   const fresh=jobBody(games,c.question,"","en",1796500000001,true);
   const next=jobBody(games,c.question,"","en",1796500000002,true);
   assert.equal(fresh.fits,true); assert.equal(validatePayload(fresh.body,n),null);
   assert.match(fresh.body,/recheck (current|latest) odds, injuries and lineups/);
   assert.ok(fresh.body.includes("Check the expected goalie")); assert.ok(fresh.body.includes("Over 2.5"));
   assert.notEqual(fresh.slipId,earlier.slipId); assert.notEqual(next.slipId,fresh.slipId);
   assert.equal(selectionIdOfBody(fresh.body),fresh.slipId);
 }
});
