// Private, read-only collector. No Swarm requests, wallet, transaction, or runtime integration.
import {createHash} from "node:crypto";
import {readFinalDelivery,verifyOriginalArtifact} from "./learning-chain-evidence.mjs";
import {evaluateAuthorizedMarketCohort} from "./learning-market-audit.mjs";
import {exploratoryCalibration} from "./learning-calibration.mjs";
import {evaluateHoldout} from "./learning-holdout.mjs";
const MAX=2*1024*1024, HASH=/^0x[0-9a-f]{64}$/i, WALLET=/^0x[0-9a-f]{40}$/i;
const must=(ok)=>{if(!ok)throw Error("Private learning input invalid");};
const sha=b=>createHash("sha256").update(b).digest("hex");
const safeInt=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const exact=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).sort().join("|")===[...keys].sort().join("|");
export function validateScope(s){
  must(exact(s,["payers","requests","maxPerPass"])&&Array.isArray(s.payers)&&s.payers.length<=20&&s.payers.every(x=>WALLET.test(x))&&Array.isArray(s.requests)&&s.requests.length<=60&&s.requests.every(x=>HASH.test(x))&&s.payers.length+s.requests.length>0&&safeInt(s.maxPerPass,1,3));
  return {payers:[...new Set(s.payers.map(x=>x.toLowerCase()))],requests:[...new Set(s.requests.map(x=>x.toLowerCase()))],maxPerPass:s.maxPerPass};
}
// No dynamically supplied SQL or URLs. Only these fixed SELECTs can reach the D1 API.
export function d1Reader({account,database,token},fetcher=fetch){
  must(/^[a-f0-9]{32}$/i.test(account)&&/^[a-f0-9-]{36}$/i.test(database)&&typeof token==="string"&&token.length>=20);
  const url="https://api.cloudflare.com/client/v4/accounts/"+account+"/d1/database/"+database+"/query";
  let calls=0;
  const query=async(sql,params)=>{
    must(sql.startsWith("SELECT ")&&++calls<=40);
    const r=await fetcher(url,{method:"POST",redirect:"error",credentials:"omit",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({sql,params}),signal:AbortSignal.timeout(12000)});
    const b=await boundedResponse(r,6*1024*1024);const j=JSON.parse(b.toString("utf8"));
    must(j.success===true&&Array.isArray(j.result)&&j.result.length===1&&j.result[0].success===true&&Array.isArray(j.result[0].results));
    return j.result[0].results;
  };
  return {
    async deliveries(scope,after){
      const p=scope.payers.length?("co.customer IN ("+scope.payers.map(()=>"?").join(",")+")"):"0";
      const q=scope.requests.length?("co.request_id IN ("+scope.requests.map(()=>"?").join(",")+")"):"0";
      return query("SELECT co.request_id, co.completed_tx, co.completed_block, co.events, co.result_hash FROM checkout_orders co JOIN checkout_archive ca ON ca.request_id=co.request_id WHERE co.status='Delivered' AND ca.complete=1 AND co.intake_ok=1 AND co.swarm_status=0 AND co.completed_block IS NOT NULL AND ("+p+" OR "+q+") AND (co.completed_block > ? OR (co.completed_block = ? AND co.request_id > ?)) ORDER BY co.completed_block,co.request_id LIMIT ?",[...scope.payers,...scope.requests,after.block,after.block,after.id,scope.maxPerPass]);
    },
    async artifacts(id){
      must(HASH.test(id));
      // Only original result and strictly named report.json, no Markdown, other artifacts or customer profile.
      const rows=await query("SELECT name,size,hash_ok,body IS NULL AS chunked FROM artifacts WHERE request_id=? AND (name='result' OR name='report.json' OR name LIKE '%/report.json') ORDER BY name LIMIT 4",[id]);
      must(rows.length>=1&&rows.length<=2&&rows.filter(x=>x.name==="result").length===1);
      const files=new Map();
      for(const r of rows){
        must(typeof r.name==="string"&&r.name.length<=256&&safeInt(r.size,1,MAX)&&r.hash_ok===1&&[0,1].includes(r.chunked));
        let chunks=[];
        if(r.chunked){
          const parts=await query("SELECT idx,length(body) AS n FROM artifact_chunks WHERE request_id=? AND name=? ORDER BY idx LIMIT 16",[id,r.name]);
          must(parts.length>0&&parts.every((p,i)=>p.idx===i&&safeInt(p.n,1,MAX))&&parts.reduce((a,p)=>a+p.n,0)===r.size);
          for(const part of parts){
            for(let off=0;off<part.n;off+=262144){
              const n=Math.min(262144,part.n-off),a=await query("SELECT hex(substr(body,?,?)) AS bytes FROM artifact_chunks WHERE request_id=? AND name=? AND idx=?",[off+1,n,id,r.name,part.idx]);
              chunks.push(decodeHex(a,n));
            }
          }
        }else for(let off=0;off<r.size;off+=262144){
          const n=Math.min(262144,r.size-off),a=await query("SELECT hex(substr(body,?,?)) AS bytes FROM artifacts WHERE request_id=? AND name=?",[off+1,n,id,r.name]);
          chunks.push(decodeHex(a,n));
        }
        const all=Buffer.concat(chunks);must(all.length===r.size);files.set(r.name,all);
      }
      return {rawResult:files.get("result"),rawReport:[...files].find(([k])=>k!=="result")?.[1]};
    }
  };
}
function decodeHex(a,n){must(a.length===1&&typeof a[0].bytes==="string"&&a[0].bytes.length===n*2&&/^[a-f0-9]+$/i.test(a[0].bytes));return Buffer.from(a[0].bytes,"hex");}
async function boundedResponse(r,max){
  must(r.ok&&r.body&&!(Number(r.headers.get("content-length"))>max));
  const reader=r.body.getReader(),parts=[];let n=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;must(n<=max);parts.push(Buffer.from(value));}}
  finally{void reader.cancel().catch(()=>{});reader.releaseLock();}
  return Buffer.concat(parts);
}
export function initPrivateDb(db){
  db.exec("CREATE TABLE IF NOT EXISTS automatic_deliveries (request_id TEXT PRIMARY KEY, tx TEXT NOT NULL UNIQUE, block INTEGER NOT NULL, anchor TEXT NOT NULL, result BLOB NOT NULL, report BLOB, collected_at INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS automatic_cursor (id INTEGER PRIMARY KEY CHECK(id=1), block INTEGER NOT NULL, request_id TEXT NOT NULL); CREATE TABLE IF NOT EXISTS automatic_runs (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, summary TEXT NOT NULL); CREATE TABLE IF NOT EXISTS automatic_calibration (fixture_key TEXT PRIMARY KEY, event_key TEXT NOT NULL UNIQUE, source_key TEXT NOT NULL UNIQUE, row_json TEXT NOT NULL); CREATE TABLE IF NOT EXISTS automatic_result_evidence (fixture_key TEXT PRIMARY KEY, source TEXT NOT NULL, digest TEXT NOT NULL, bytes BLOB NOT NULL, fetched_at INTEGER NOT NULL);");
}
// Retry failed or unfinalized deliveries in later sweeps. Reset cursor at end; insert only after full verification.
export async function collectPass(db,reader,scope,fetcher=fetch,now=Date.now()){
  scope=validateScope(scope);initPrivateDb(db);
  const c=db.prepare("SELECT block,request_id AS id FROM automatic_cursor WHERE id=1").get()??{block:0,id:""};
  const listed=await reader.deliveries(scope,c);must(Array.isArray(listed)&&listed.length<=scope.maxPerPass);
  // Bounded disk use: stop accepting new artifacts at 512 MiB, never silently delete evidence.
  const storage=db.prepare("SELECT COALESCE(SUM(length(result)+COALESCE(length(report),0)),0) AS n FROM automatic_deliveries").get().n;
  let bytesStored=storage;
  let verified=0,duplicates=0,withheld=0;
  for(const row of listed){
    must(HASH.test(row.request_id)&&safeInt(row.completed_block,1,Number.MAX_SAFE_INTEGER)&&HASH.test(row.completed_tx)&&HASH.test(row.result_hash)&&safeInt(row.events,1,14));
    const id=row.request_id.toLowerCase(),tx=row.completed_tx.toLowerCase();
    must(row.completed_block>c.block||row.completed_block===c.block&&id>c.id);
    if(db.prepare("SELECT 1 FROM automatic_deliveries WHERE request_id=?").get(id))duplicates++;
    else try{
      const anchor=await readFinalDelivery({requestId:id,txHash:tx},fetcher,now);
      must(anchor.blockNumber===String(row.completed_block)&&anchor.resultHash===row.result_hash.toLowerCase());
      const {rawResult,rawReport}=await reader.artifacts(id);
      const original=verifyOriginalArtifact(anchor,rawResult,rawReport);
      must(original.report.reports.length===row.events&&original.report.reports.length>0);
      const size=rawResult.length+(rawReport?.length??0);must(bytesStored+size<=512*1024*1024);
      db.prepare("INSERT INTO automatic_deliveries VALUES (?,?,?,?,?,?,?)").run(id,tx,row.completed_block,JSON.stringify(anchor),rawResult,rawReport??null,now);
      bytesStored+=size;verified++;
    }catch{withheld++;}
    db.prepare("INSERT INTO automatic_cursor VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET block=excluded.block,request_id=excluded.request_id").run(row.completed_block,id);
  }
  if(listed.length<scope.maxPerPass)db.prepare("DELETE FROM automatic_cursor WHERE id=1").run();
  return {listed:listed.length,verified,duplicates,withheld,productionEnabled:false};
}
// Reviewed fixture metadata is private; refetch exact authorized official source bytes and require
// digest match. Never infer actual kickoff or score from a scheduled time or an unreviewed webpage.
const hosts={NHL:["api-web.nhle.com","www.nhl.com","nhl.com"],NBA:["www.nba.com","nba.com"],NFL:["www.nfl.com","nfl.com","static.www.nfl.com","www.nflgsis.com"],MLB:["statsapi.mlb.com","www.mlb.com","mlb.com"]};
async function officialBytes(league,source,fetcher){
  must(hosts[league]&&typeof source==="string"&&source.length<=512);
  const u=new URL(source);must(u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&hosts[league].includes(u.hostname));
  const r=await fetcher(u.href,{redirect:"error",credentials:"omit",signal:AbortSignal.timeout(12000)});
  return boundedResponse(r,MAX);
}
export async function confirmReviewedSource(record,fetcher=fetch){
  const g=record.result;must(g?.reviewed===true&&/^[a-f0-9]{64}$/.test(g.evidenceSha256));
  must(sha(await officialBytes(g.league,g.source,fetcher))===g.evidenceSha256);
  return record;
}
// Official documents are collected automatically into quarantine. The source map must
// be independently authorized and specify only fixture-specific public official URLs.
// An arbitrary returned page is not a reviewed result and cannot enter calibration.
export async function collectOfficialEvidence(db,sources,fetcher=fetch,now=Date.now()){
  must(Array.isArray(sources)&&sources.length<=12);
  let collected=0,unchanged=0,withheld=0;
  const seen=new Set();
  for(const entry of sources){
    must(exact(entry,["league","fixtureId","source"])&&hosts[entry.league]&&typeof entry.fixtureId==="string"&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(entry.fixtureId));
    const key=entry.league+":"+entry.fixtureId;must(!seen.has(key));seen.add(key);
    try{
      const bytes=await officialBytes(entry.league,entry.source,fetcher),digest=sha(bytes);
      const prior=db.prepare("SELECT source,digest FROM automatic_result_evidence WHERE fixture_key=?").get(key);
      if(prior?.source===entry.source&&prior.digest===digest){unchanged++;continue;}
      // Keep latest candidate; original reviewed evidence hashes retained in evaluation records.
      db.prepare("INSERT INTO automatic_result_evidence VALUES (?,?,?,?,?) ON CONFLICT(fixture_key) DO UPDATE SET source=excluded.source,digest=excluded.digest,bytes=excluded.bytes,fetched_at=excluded.fetched_at").run(key,entry.source,digest,bytes,now);
      collected++;
    }catch{withheld++;}
  }
  return {collected,unchanged,withheld,reviewRequired:true};
}
// Cohort deliberately requires reviewed identity and result evidence. No silent substitution,
// duplicate fixture, or automatic conversion of retrospective data into prospective evidence.
export async function evaluationPass(db,plan,fetcher=fetch,now=Date.now()){
  must(exact(plan,["cohort","deliveries"])&&Array.isArray(plan.deliveries)&&plan.deliveries.length<=3&&Array.isArray(plan.cohort)&&plan.cohort.length<=42);
  const deliveries=[];let missing=0;let sourceRemaining=14;
  must(plan.deliveries.every(d=>Array.isArray(d?.records))&&plan.deliveries.reduce((n,d)=>n+d.records.length,0)<=14);
  for(const d of plan.deliveries){
    must(exact(d,["requestId","records"])&&HASH.test(d.requestId)&&Array.isArray(d.records)&&d.records.length<=14);
    const row=db.prepare("SELECT * FROM automatic_deliveries WHERE request_id=?").get(d.requestId.toLowerCase());
    if(!row){missing+=d.records.length;continue;}
    const records=[];
    for(const rec of d.records){
      if(sourceRemaining<=0){missing++;continue;}
      sourceRemaining--;
      try{records.push(await confirmReviewedSource(rec,fetcher));}catch{missing++;}
    }
    if(records.length)deliveries.push({input:{requestId:row.request_id,txHash:row.tx},rawResult:Buffer.from(row.result),rawReport:row.report===null?undefined:Buffer.from(row.report),records});
  }
  const result=await evaluateAuthorizedMarketCohort({mode:"shadow",asOf:new Date(now).toISOString(),cohort:plan.cohort,deliveries},fetcher,now,rows=>persistCalibration(db,rows));
  return {missingOrUnconfirmed:missing,...result,cumulativeCalibration:calibratePrivate(db),productionEnabled:false,applyEnabled:false};
}
export function prospectivePass(bundle,independentTrust,now=Date.now()){
  return evaluateHoldout(bundle,independentTrust,now);
}

// First accepted fixture stays frozen. Conflicting aliases / later reports never multiply training rows.
export function persistCalibration(db,rows){
  must(Array.isArray(rows)&&rows.length<=42);
  db.exec("BEGIN IMMEDIATE");
  try{
    const count=db.prepare("SELECT COUNT(*) AS n FROM automatic_calibration").get().n;
    const put=db.prepare("INSERT OR IGNORE INTO automatic_calibration VALUES (?,?,?,?)");
    for(const item of rows.slice(0,Math.max(0,5000-count))){
      const {row,fixtureId,sourceKey}=item;
      must(typeof fixtureId==="string"&&typeof sourceKey==="string");
      exploratoryCalibration([row]); // strict original row and chronology validation
      put.run(row.league+":"+fixtureId,row.league+":"+row.eventId,sourceKey,JSON.stringify(row));
    }
    db.exec("COMMIT");
  }catch(e){db.exec("ROLLBACK");throw e;}
}
export function calibratePrivate(db){
  const rows=db.prepare("SELECT row_json FROM automatic_calibration ORDER BY fixture_key LIMIT 5000").all().map(x=>JSON.parse(x.row_json));
  return exploratoryCalibration(rows);
}
