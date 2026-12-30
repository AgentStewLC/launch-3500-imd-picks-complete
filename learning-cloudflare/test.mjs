import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import worker,{runScheduled,originalArtifact,verifiedAnchor,collectOne,gradeOne,calibrateOne} from "./worker.mjs";
const now=Date.UTC(2026,11,26,12);
const H=x=>"0x"+x.repeat(64);
const request=H("a"),tx=H("b"),blockHash=H("c"),finalHash=H("d");
const sha=b=>createHash("sha256").update(b).digest("hex");
const data=Buffer.from(JSON.stringify({schema:"imd-picks.report/5",reports:[{event:{id:"test"}}]}));
const resultHash="0x"+sha(data);
const input={request_id:request,tx,block:26500000,result_hash:resultHash};
const qty=x=>"0x"+x.toString(16);
const word=x=>BigInt(x).toString(16).padStart(64,"0");
const uri=Buffer.from("ipfs://synthetic");
const abi="0x"+word(0)+resultHash.slice(2)+word(128)+word(1)+word(uri.length)+uri.toString("hex").padEnd(64,"0");
const receipt={status:"0x1",transactionHash:tx,blockHash,blockNumber:qty(input.block),logs:[{address:"0xa43e6f75ee006411f79ac1c84120606c2330de82",topics:["0xd4ad2d2ef4e8ea9995103f34e322dbefb2534f3a52984a308f7db8e257b76fa1",request],removed:false,transactionHash:tx,blockHash,blockNumber:qty(input.block),data:abi}]};
function rpc(mutate=()=>{}) {
  let calls=0;
  return Object.assign(async(url,options)=>{
    assert.match(url,/^https:\/\/(cloudflare-eth\.com|gateway\.tenderly\.co\/public\/mainnet)$/);
    assert.equal(options.method,"POST");
    const {method,params}=JSON.parse(options.body);let result;
    if(method==="eth_chainId")result="0x1";
    else if(method==="eth_getTransactionReceipt")result=structuredClone(receipt);
    else if(params[0]==="finalized")result={number:qty(input.block+100),hash:finalHash};
    else result={number:qty(input.block),hash:blockHash,transactions:[tx],timestamp:qty(now/1000-3600)};
    mutate(url,method,result);calls++;
    return new Response(JSON.stringify({jsonrpc:"2.0",id:1,result}),{headers:{"content-type":"application/json"}});
  },{count:()=>calls});
}
function makeDb(){
  const db=new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE learning_delivery(request_id TEXT PRIMARY KEY,tx TEXT NOT NULL UNIQUE,block INTEGER NOT NULL,result BLOB NOT NULL,report BLOB,anchor TEXT NOT NULL,collected_at INTEGER NOT NULL);
    CREATE TABLE learning_calibration(fixture_key TEXT PRIMARY KEY,event_key TEXT NOT NULL UNIQUE,source_key TEXT NOT NULL UNIQUE,row_json TEXT NOT NULL);
    CREATE TABLE learning_evaluation(fixture_key TEXT PRIMARY KEY,event_key TEXT NOT NULL UNIQUE,source_key TEXT NOT NULL UNIQUE,summary TEXT NOT NULL,at INTEGER NOT NULL);
    CREATE TABLE learning_official(fixture_key TEXT PRIMARY KEY,source TEXT NOT NULL,digest TEXT NOT NULL,bytes BLOB NOT NULL,fetched_at INTEGER NOT NULL);
    CREATE TABLE learning_summary(kind TEXT PRIMARY KEY,summary TEXT NOT NULL,at INTEGER NOT NULL);
  `);db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
  function stmt(sql,args=[]){const prepared=db.prepare(sql);const normal=()=>args.map(v=>v instanceof ArrayBuffer?new Uint8Array(v):v);return {bind:(...params)=>stmt(sql,params),first:async()=>prepared.get(...normal())??null,all:async()=>({results:prepared.all(...normal())}),run:async()=>({meta:{changes:prepared.run(...normal()).changes}})}}
  return {db,prepare:stmt,async batch(list){db.exec("BEGIN");try{const res=[];for(const item of list)res.push(await item.run());db.exec("COMMIT");return res}catch(e){db.exec("ROLLBACK");throw e}}};
}
function seed(db){db.db.prepare("INSERT INTO learning_import(request_id,tx,block,result_hash,events,result_size,report_size,status,created_at) VALUES(?,?,?,?,?,?,0,'pending',?)").run(request,tx,input.block,resultHash,1,data.length,now);db.db.prepare("INSERT INTO learning_import_part VALUES(?,'result',0,?)").run(request,data)}
test("HTTP does not expose any data, no DB invocation",()=>{assert.equal(worker.fetch().status,404)});
test("two RPCs and exact original SHA-256",async()=>{const f=rpc();const a=await verifiedAnchor(input,f,now);assert.equal(f.count(),8);assert.equal(a.rpcQuorum,2);assert.equal(a.uri,undefined);assert.equal((await originalArtifact(a,data)).report.reports.length,1)});
test("disagreement or invalid receipt fails closed",async()=>{await assert.rejects(verifiedAnchor(input,rpc((url,m,r)=>{if(url.includes("tenderly")&&m==="eth_getTransactionReceipt")r.status="0x0"}),now))});
test("tampered payload or unrecognized commitment never verified",async()=>{await assert.rejects(originalArtifact({resultHash},Buffer.from("tampered")));await assert.rejects(originalArtifact({resultHash:H("f")},data))});
test("manifest exact byte chain, rejects missing and altered report",async()=>{const manifest=Buffer.from(JSON.stringify({files:[{path:"artifacts/report.json",hash:sha(data)}]}));const a={resultHash:"0x"+sha(manifest)};assert.equal((await originalArtifact(a,manifest,data)).artifactKind,"verified-manifest-json");await assert.rejects(originalArtifact(a,manifest));await assert.rejects(originalArtifact(a,manifest,Buffer.from("bad")))});
test("only approved pending record is acquired, then removes staging bytes",async()=>{const d=makeDb();seed(d);const f=rpc();assert.equal(await collectOne(d,f,now),"verified-original");assert.equal(d.db.prepare("SELECT count(*) n FROM learning_delivery").get().n,1);assert.equal(d.db.prepare("SELECT count(*) n FROM learning_import_part").get().n,0);assert.equal(await collectOne(d,f,now),null);assert.equal(f.count(),8)});
test("three unsuccessful trials withhold rather than retry indefinitely",async()=>{const d=makeDb();seed(d);const f=async()=>{throw Error("unavailable")};for(let i=0;i<3;i++)assert.equal(await collectOne(d,f,now+i*6*3600000),"unverified-original-withheld");assert.equal(d.db.prepare("SELECT status FROM learning_import").get().status,"withheld");assert.equal(d.db.prepare("SELECT count(*) n FROM learning_delivery").get().n,0)});
test("empty queue and duplicate hour make no external calls",async()=>{const d=makeDb();const f=()=>assert.fail("network");assert.ok(await runScheduled(d,now,f));assert.equal(await runScheduled(d,now,f),"duplicate-hour");assert.equal(await runScheduled(d,now-3600000,f),"duplicate-hour");assert.equal(d.db.prepare("SELECT count(*) n FROM learning_summary WHERE kind='last-run'").get().n,1)});
test("pause prevents work",async()=>{const d=makeDb();d.db.exec("INSERT INTO learning_summary VALUES('pause','true',0)");assert.equal(await runScheduled(d,now,()=>assert.fail("network")),"paused")});
test("unreviewed result cannot enter training",async()=>{const d=makeDb();seed(d);await collectOne(d,rpc(),now);d.db.prepare("INSERT INTO learning_review_inbox(fixture_key,request_id,review_json,result_json,status) VALUES(?,?,?,?,?)").run("NHL:test",request,JSON.stringify({league:"NHL"}),JSON.stringify({reviewed:false}),"pending");assert.equal(await gradeOne(d,()=>assert.fail("network"),now),"review-withheld");assert.equal(d.db.prepare("SELECT count(*) n FROM learning_calibration").get().n,0)});
test("empty shadow calibration marks insufficient and never promotes",async()=>{const d=makeDb();assert.equal(await calibrateOne(d,now),"insufficient-separated-days");const x=JSON.parse(d.db.prepare("SELECT summary FROM learning_summary").get().summary);assert.equal(x.productionEnabled,false);assert.equal(x.applyEnabled,false)});
test("valid reviewed NHL outcome yields one frozen shadow row, not a model update",async()=>{
  const db=makeDb();
  const start=new Date(now-1800000).toISOString(),created=new Date(now-7200000).toISOString();
  const doc={schema:"imd-picks.report/5",reports:[{schema:"imd-picks.report/5",timing:"pre-event",createdAt:created,modelVersion:"test-model",event:{id:"hockey/nhl:espn:123",sport:"NHL",start,participants:[{id:"home",name:"Home"},{id:"away",name:"Away"}]},markets:[{id:"win",kind:"moneyline",period:"full game incl. OT/shootout",settlement:"Win/loss; normal completion; no push or halves",outcomes:[{id:"h",label:"Home",p:.7},{id:"a",label:"Away",p:.3}]}]}]};
  const original=Buffer.from(JSON.stringify(doc)),commit="0x"+sha(original);
  const official=Buffer.from("synthetic official result");
  const fetcher=async(url,options)=>{
    if(url==="https://api-web.nhle.com/v1/gamecenter/123/boxscore")return new Response(official);
    return rpc((url,m,r)=>{if(m==="eth_getTransactionReceipt")r.logs[0].data=abi.slice(0,66)+commit.slice(2)+abi.slice(130)})(url,options);
  };
  db.db.prepare("INSERT INTO learning_import(request_id,tx,block,result_hash,events,result_size,report_size,status,created_at) VALUES(?,?,?,?,?,?,0,'pending',?)").run(request,tx,input.block,commit,1,original.length,now);
  db.db.prepare("INSERT INTO learning_import_part VALUES(?,'result',0,?)").run(request,original);
  assert.equal(await collectOne(db,fetcher,now),"verified-original");
  const review={league:"NHL",eventId:"hockey/nhl:espn:123",homeId:"home",awayId:"away",start,marketId:"win",identityAndRulesReviewed:true};
  const result={league:"NHL",eventId:review.eventId,homeId:"home",awayId:"away",originalStart:start,actualStart:start,scheduleUnchanged:true,status:"completed",finalAt:new Date(now-60000).toISOString(),homeScore:4,awayScore:2,winnerId:"home",source:"https://api-web.nhle.com/v1/gamecenter/123/boxscore",evidenceSha256:sha(official),reviewed:true};
  db.db.prepare("INSERT INTO learning_review_inbox(fixture_key,request_id,review_json,result_json,status) VALUES(?,?,?,?,?)").run("NHL:123",request,JSON.stringify(review),JSON.stringify(result),"pending");
  assert.equal(await gradeOne(db,fetcher,now),"reviewed-winner-scored");
  const row=JSON.parse(db.db.prepare("SELECT row_json FROM learning_calibration").get().row_json);
  assert.equal(row.y,0);assert.equal(row.p[0],.7);assert.equal(await gradeOne(db,fetcher,now),null);
});
test("Ethereum Keccak compatibility is exact and refuses oversized fallback",async()=>{
  const {keccak256}=await import("./worker.mjs");
  const vectors={0:"c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470",1:"bc36789e7a1e281436464229828f817d6612f7b477d66591ff96a9e064bcc98a",135:"cbdfd9dee5faad3818d6b06f95a219fd290b0e1706f6a82e5a595b9ce9faca62",136:"7ce759f1ab7f9ce437719970c26b0a66ff11fe3e38e17df89cf5d29c7d7f807e",137:"ac73d4fae68b8453f764007c1a20ce95994187861f0c3227a3a8e99a73a3b1db",1876:"fefe6c960d42e67f0be25c1230dedb5bd1e4482d2287e26a56c4327e5cf9e524",4096:"154a932bb08a718880807903c8724a2e293271f249bd8d7017eb0e9b456a218d"};
  for(const n of [0,1,135,136,137,1876,4096]){
    const bytes=Uint8Array.from({length:n},(_,i)=>i%251);
    assert.equal(keccak256(bytes),vectors[n]);
  }
  assert.throws(()=>keccak256(new Uint8Array(4097)));
  const manifest=Buffer.from(JSON.stringify({files:[{path:"report.json",hash:sha(data)}]}));
  const hash="0x5a01f23decd296651cc1b71cee59371a8f8d5e162755bd34594cf4b309eb0ff4";
  assert.equal((await originalArtifact({resultHash:hash},manifest,data)).artifactKind,"verified-manifest-json");
});

test("missing receipt at one provider never becomes a delivery or exposes the source error",async()=>{
  const d=makeDb();seed(d);
  const read=rpc();
  const response=async(url,options)=>{
    if(url==="https://cloudflare-eth.com"&&JSON.parse(options.body).method==="eth_getTransactionReceipt")
      return Response.json({jsonrpc:"2.0",id:1,result:null});
    return read(url,options);
  };
  assert.equal(await collectOne(d,response,now),"unverified-original-withheld");
  assert.equal(d.db.prepare("SELECT count(*) AS n FROM learning_delivery").get().n,0);
  const failure=d.db.prepare("SELECT summary FROM learning_summary WHERE kind='last-import-failure'").get();
  assert.deepEqual(JSON.parse(failure.summary),{stage:"rpc-quorum",attempt:1});
});
test("an incomplete staging record is distinguished before any network traffic",async()=>{
  const d=makeDb();seed(d);
  d.db.exec("DELETE FROM learning_import_part");
  const f=rpc();
  assert.equal(await collectOne(d,f,now),"unverified-original-withheld");
  assert.equal(f.count(),0);
  assert.deepEqual(JSON.parse(d.db.prepare("SELECT summary FROM learning_summary WHERE kind='last-import-failure'").get().summary),{stage:"staging",attempt:1});
});
