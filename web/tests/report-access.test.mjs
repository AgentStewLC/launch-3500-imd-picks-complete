import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const store = new Map();
globalThis.localStorage = {getItem:k=>store.get(k)??null, setItem:(k,v)=>store.set(k,v)};
const path = join(mkdtempSync(join(tmpdir(),"picks-access-")),"bundle.mjs");
const out = await build({stdin:{resolveDir:process.cwd(),loader:"tsx",contents:`
export { readRange, firstLog } from "./src/engine/logRange";
export { purchaseOf } from "./src/engine/checkout";
export { receiptLinks, watchRequest } from "./src/notify";
`},bundle:true,format:"esm",platform:"node",write:false,logLevel:"error",loader:{".woff2":"empty",".css":"empty",".jpg":"empty",".webp":"empty"}});
writeFileSync(path,out.outputFiles[0].text);
const { readRange, firstLog, receiptLinks, watchRequest, purchaseOf } = await import(pathToFileURL(path).href);
test("The rejected 9000-block interval is read without gaps, overlaps or false zeros",async()=>{
 const rows=await readRange(async(a,b)=>{
   if(b-a>=1000n)throw Error("RPC Request failed");
   return Array.from({length:Number(b-a+1n)},(_,i)=>a+BigInt(i));
 },26515897n,26524896n);
 assert.equal(rows.length,9000);
 assert.ok(rows.every((v,i)=>v===26515897n+BigInt(i)));
 await assert.rejects(readRange(async()=>{throw Error("offline")},1n,9000n),/offline/);
});
test("Receipt delivery stops at the first match even when the remaining history is down",async()=>{
 const calls=[];
 const result=await firstLog(async(a,b)=>{calls.push([a,b]);if(a>26638085n)throw Error("offline");return ["delivered"]},26638085n,27000000n);
 assert.equal(result,"delivered");assert.deepEqual(calls,[[26638085n,26638596n]]);
 const windows=[];
 await firstLog(async(a,b)=>{windows.push([a,b]);return []},1n,5000n);
 assert.deepEqual(windows,[[1n,512n],[513n,4608n],[4609n,5000n]]);
});
const requestId="0x"+"ab".repeat(32);
test("Purchases from another device use a narrow request-specific query bounded by the chain head",async()=>{
 const pc={getBlock:async()=>({timestamp:12000n,number:3000n}),getLogs:async q=>{
   assert.equal(q.args.requestId,requestId);assert.ok(q.toBlock<=3000n);assert.ok(q.fromBlock<=2900n);
   return [{blockNumber:2900n,transactionHash:"0x123"}];
 }};
 assert.deepEqual(await purchaseOf(pc,requestId,10800),{block:2900n,tx:"0x123"});
});
test("Local receipt links are wallet-specific, upgrade incomplete records and reject malformed storage",()=>{
 watchRequest("A",requestId,null);watchRequest("a",requestId,1234n);
 assert.deepEqual(receiptLinks("A"),[{requestId,block:1234n}]);
 assert.deepEqual(receiptLinks("B"),[]);
 store.set("imd.notify.v1.b",JSON.stringify([null,{requestId,block:"-1"},{requestId:"wrong",block:"1"}]));
 assert.deepEqual(receiptLinks("B"),[]);
});

test("receipt navigation survives notification rollover, without duplicate links or cross-wallet access", () => {
 const id = n => "0x" + n.toString(16).padStart(64,"0");
 store.set("imd.notify.v1.owner",JSON.stringify([null,{requestId:id(1),block:"10"}]));
 for(let n=2;n<=55;n++) watchRequest("Owner",id(n),BigInt(n));
 watchRequest("owner", id(55).replace("0x","0X"), 55n);
 assert.equal(JSON.parse(store.get("imd.notify.v1.owner")).length,50);
 assert.equal(receiptLinks("OWNER").length,55);
 assert.deepEqual(receiptLinks("owner").at(-1),{requestId:id(1),block:10n});
 assert.deepEqual(receiptLinks("stranger"),[]);
 store.set("imd.receipts.v1.owner","{");
 assert.equal(receiptLinks("owner").length,50);
});
