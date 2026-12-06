import test from "node:test";
import assert from "node:assert/strict";
import { stakeLink, readSlip, matchingGames, makeCoupon, receiptTime } from "../src/stakeSlip.ts";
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
