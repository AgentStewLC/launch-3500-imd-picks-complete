import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createHash} from "node:crypto";
import {collectPass,d1Reader,validateScope,confirmReviewedSource,evaluationPass,initPrivateDb} from "../research/learning-automatic.mjs";
import {keccakHex} from "../research/learning-chain-evidence.mjs";
const id="0x"+"1".repeat(64),tx="0x"+"2".repeat(64),block="0x"+"3".repeat(64),bn=27000000,now=Date.parse("2026-12-24T12:00:00Z");
const scope={payers:[],requests:[id],maxPerPass:1};
const raw=Buffer.from(JSON.stringify({schema:"imd-picks.report/5",reports:[{event:{id:"synthetic"}}]}));
const sha=b=>createHash("sha256").update(b).digest("hex");
const hash="0x"+sha(raw),word=x=>BigInt(x).toString(16).padStart(64,"0");
const uri=Buffer.from("ipfs://synthetic"),data="0x"+word(0)+hash.slice(2)+word(128)+word(1)+word(uri.length)+uri.toString("hex").padEnd(64,"0");
const row={request_id:id,completed_tx:tx,completed_block:bn,events:1,result_hash:hash};
const fetchRpc=async(url,req)=>{
  const {method,params}=JSON.parse(req.body);
  const hex="0x"+bn.toString(16);
  const result=method==="eth_chainId"?"0x1":method==="eth_getTransactionReceipt"?{status:"0x1",transactionHash:tx,blockHash:block,blockNumber:hex,logs:[{address:"0xa43e6f75ee006411f79ac1c84120606c2330de82",topics:["0x"+keccakHex("Completed(bytes32,uint8,bytes32,string,bool)"),id],data,removed:false,transactionHash:tx,blockHash:block,blockNumber:hex}]}:params[0]==="finalized"?{number:"0x"+(bn+10).toString(16),hash:block}:{number:hex,hash:block,timestamp:"0x"+(now/1000-3600).toString(16),transactions:[tx]};
  return Response.json({jsonrpc:"2.0",id:1,result});
};
test("private scope rejects blanket collection, invalid scope or unbounded limit",()=>{
  for(const s of [{payers:[],requests:[],maxPerPass:1},{...scope,maxPerPass:4},{...scope,requests:["*"]},{...scope,sql:"SELECT *"}])assert.throws(()=>validateScope(s));
  assert.equal(validateScope({...scope,requests:[id,id]}).requests.length,1);
});
test("D1 reader uses fixed, parameterized, read-only authorized query and reconstructs exact bytes",async()=>{
  const calls=[];
  const reader=d1Reader({account:"a".repeat(32),database:"b".repeat(8)+"-"+"b".repeat(4)+"-"+"b".repeat(4)+"-"+"b".repeat(4)+"-"+"b".repeat(12),token:"synthetic-test-token-123456"},async(url,opts)=>{
    const {sql,params}=JSON.parse(opts.body);calls.push({sql,params});
    assert.ok(url.startsWith("https://api.cloudflare.com/"));assert.match(sql,/^SELECT /);assert.equal(opts.redirect,"error");
    const results=sql.includes("checkout_orders")?[row]:sql.includes("AS chunked")?[{name:"result",size:raw.length,hash_ok:1,chunked:0}]:[{bytes:raw.toString("hex")}];
    return Response.json({success:true,result:[{success:true,results}]});
  });
  assert.deepEqual(await reader.deliveries(validateScope(scope),{block:0,id:""}),[row]);
  assert.ok(calls[0].params.includes(id));assert.ok(!calls[0].sql.includes(id));assert.match(calls[0].sql,/ca.complete=1/);
  assert.deepEqual((await reader.artifacts(id)).rawResult,raw);
});
test("collection checks finalized original bytes and persists once, retries exclusions",async()=>{
 const db=new DatabaseSync(":memory:");
 let bad=true,reads=0;
 const reader={deliveries:async(s,c)=>c.block?[]:[row],artifacts:async()=>{reads++;return {rawResult:bad?Buffer.from("{}"):raw};}};
 assert.equal((await collectPass(db,reader,scope,fetchRpc,now)).withheld,1);
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM automatic_deliveries").get().n,0);
 await collectPass(db,reader,scope,fetchRpc,now);
 bad=false;
 assert.equal((await collectPass(db,reader,scope,fetchRpc,now)).verified,1);
 await collectPass(db,reader,scope,fetchRpc,now);
 assert.equal((await collectPass(db,reader,scope,fetchRpc,now)).duplicates,1);
 assert.equal(reads,2);assert.equal(db.prepare("SELECT COUNT(*) AS n FROM automatic_deliveries").get().n,1);
 db.close();
});
test("official evidence must be exact source bytes, approved host, no redirect",async()=>{
 const b=Buffer.from("synthetic reviewed page"),record={result:{league:"NHL",source:"https://www.nhl.com/synthetic",reviewed:true,evidenceSha256:sha(b)}};
 assert.equal(await confirmReviewedSource(record,async(u,o)=>{assert.equal(o.redirect,"error");return new Response(b);}),record);
 await assert.rejects(confirmReviewedSource(record,async()=>new Response("changed")));
 await assert.rejects(confirmReviewedSource({result:{...record.result,source:"https://untrusted.invalid"}},async()=>assert.fail()));
});
test("absence of verified data stays missing, never reports valid accuracy or production",async()=>{
 const db=new DatabaseSync(":memory:");initPrivateDb(db);
 const out=await evaluationPass(db,{cohort:[{fixtureId:"nhl-fixture",league:"NHL",eventId:"nhl:espn:1",start:"2026-12-23T12:00:00.000Z"}],deliveries:[]},async()=>assert.fail(),now);
 assert.equal(out.eligible,0);assert.equal(out.excluded["missing-record"],1);assert.equal(out.productionEnabled,false);assert.equal(out.realAccuracyValidated,false);
 db.close();
});

test("cumulative private calibration deduplicates official fixture, event aliases and source across passes",async()=>{
 const {persistCalibration,calibratePrivate}=await import("../research/learning-automatic.mjs");
 const db=new DatabaseSync(":memory:");initPrivateDb(db);
 const row={league:"NHL",eventId:"event-1",start:"2026-12-22T20:00:00.000Z",freezeAt:"2026-12-22T19:00:00.000Z",finalAt:"2026-12-22T23:00:00.000Z",p:[.7,.3],y:0};
 persistCalibration(db,[{row,fixtureId:"fixture-1",sourceKey:"NHL:source1"}]);
 persistCalibration(db,[{row:{...row,eventId:"alias"},fixtureId:"fixture-2",sourceKey:"NHL:source1"},{row,fixtureId:"fixture-3",sourceKey:"NHL:source3"}]);
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM automatic_calibration").get().n,1);
 assert.equal(calibratePrivate(db).groups.NHL.eligible,1);
 assert.equal(calibratePrivate(db).productionEnabled,false);
 db.close();
});

test("automatic official evidence collection stages and deduplicates bytes without letting unreviewed results train",async()=>{
 const {collectOfficialEvidence}=await import("../research/learning-automatic.mjs");
 const db=new DatabaseSync(":memory:");initPrivateDb(db);
 const sources=[{league:"NHL",fixtureId:"fixture1",source:"https://www.nhl.com/synthetic"}];
 assert.equal((await collectOfficialEvidence(db,sources,async()=>new Response("score page"),now)).collected,1);
 assert.equal((await collectOfficialEvidence(db,sources,async()=>new Response("score page"),now)).unchanged,1);
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM automatic_calibration").get().n,0);
 assert.equal((await collectOfficialEvidence(db,[{...sources[0],source:"https://untrusted.invalid"}],async()=>assert.fail(),now)).withheld,1);
 db.close();
});
