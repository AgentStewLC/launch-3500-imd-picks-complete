// Entirely offline: mock RPC calls, no wallet or transaction.
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const web = fileURLToPath(new URL("../", import.meta.url));
const built = await build({ stdin: { contents: 'export * from "./src/engine/checkout"; export * from "./src/checkoutAttempt"; export {priceFor} from "./src/engine/pricing";', resolveDir: web, loader: "ts" }, bundle: true, platform:"node", format:"esm", write:false, logLevel:"error" });
const entry = join(mkdtempSync(join(tmpdir(),"imd-repeat-")), "checkout.mjs");
writeFileSync(entry,built.outputFiles[0].text);
const co = await import(pathToFileURL(entry).href);
const customer = "0x"+"11".repeat(20), request = "0x"+"ab".repeat(32), zero = "0x"+"00".repeat(32), UNIT = 10n**18n;
function memory() { const m = new Map(); return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}; }
test("explicit repeat persists, retry and two devices derive the same successor", () => {
  const a=memory(), b=memory(), key=co.checkoutAttemptKey(customer,"fixture");
  assert.equal(co.readAttempt(a,key),1);
  const n=co.advanceAttempt(a,key,1,request);
  assert.ok(n>1 && Number.isSafeInteger(n));
  assert.equal(co.readAttempt(a,key),n);
  assert.equal(co.advanceAttempt(b,key,1,request),n);
  assert.throws(()=>co.advanceAttempt(a,key,1,request));
  assert.notEqual(co.advanceAttempt(a,key,n,"0x"+"cd".repeat(32)),n);
  assert.equal(co.readAttempt(a,co.checkoutAttemptKey(customer,"different")),1);
  assert.equal(co.readAttempt(a,co.checkoutAttemptKey("0x"+"22".repeat(20),"fixture")),1);
});
test("unavailable or corrupt storage cannot create a repeat", () => {
  const a=memory(), key=co.checkoutAttemptKey(customer,"fixture");
  a.setItem(key,"NaN"); assert.throws(()=>co.readAttempt(a,key));
  assert.throws(()=>co.advanceAttempt({getItem:()=>null,setItem:()=>{}},key,1,request));
  assert.throws(()=>co.advanceAttempt(memory(),key,1,zero));
});
function rpc(events, existing={}, fail=false, wrongPrice=false) {
  const calls=[];
  return { calls, readContract: async ({functionName,args})=>{
    calls.push(functionName);
    if(functionName==="quote") return [wrongPrice?0n:co.priceFor(events),UNIT/2n,2n*UNIT,2n*UNIT];
    if(functionName==="payTo") return co.SWARM_TREASURY;
    if(functionName==="requestOf") { if(fail) throw Error("RPC failed"); return existing[args[1]]??zero; }
    throw Error("Repeat checkout must never scan history: "+functionName);
  }};
}
test("all tier boundaries: direct quote, current and legacy id checks only", async () => {
  for (const [n,price] of [[1,UNIT],[4,UNIT],[5,UNIT*3n/2n],[9,UNIT*3n/2n],[10,2n*UNIT],[14,2n*UNIT]]) {
    const pc=rpc(n), q=await co.quote(pc,customer,n,"fresh","legacy".split(" "));
    assert.equal(q.price,price); assert.equal(q.existing,null); assert.equal(q.recipientOk,true);
    assert.deepEqual(pc.calls.sort(),["payTo","quote","requestOf","requestOf"].sort());
    const pc2=rpc(n,{[co.clientOrderIdOf("fresh")]:request});
    assert.equal((await co.quote(pc2,customer,n,"fresh")).existing,request);
    const pc3=rpc(n,{[co.clientOrderIdOf("legacy")]:request});
    assert.equal((await co.quote(pc3,customer,n,"fresh",["legacy"])).existing,request);
  }
});
test("RPC failure or mismatched on-chain price fails closed", async () => {
  await assert.rejects(co.quote(rpc(3,{},true),customer,3,"fresh"),/RPC failed/);
  await assert.rejects(co.quote(rpc(3,{},false,true),customer,3,"fresh"),/price/);
});
