// The only persistent binding is the separate private D1. No HTTP API.
const INTAKE="0xa43e6f75ee006411f79ac1c84120606c2330de82";
const TOPIC="0xd4ad2d2ef4e8ea9995103f34e322dbefb2534f3a52984a308f7db8e257b76fa1";
const RPCS=["https://cloudflare-eth.com","https://gateway.tenderly.co/public/mainnet"];
const H=/^0x[0-9a-f]{64}$/i;
const MAX_OFFICIAL=262144, MAX_RPC=196608, MAX_BYTES=98304;
const guard=(ok)=>{if(!ok)throw new Error("evidence-withheld")};
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");
const sha=async b=>hex(await crypto.subtle.digest("SHA-256",b));
// Keccak-256 (Ethereum legacy padding, not SHA3-256); restricted to small
// commitments to keep the Free 10 ms CPU budget conservative.
const ROT=[0,1,62,28,27,36,44,6,55,20,3,10,43,25,39,41,45,15,21,8,18,2,61,56,14];
const RC=[0x1n,0x8082n,0x800000000000808an,0x8000000080008000n,0x808bn,0x80000001n,0x8000000080008081n,0x8000000000008009n,0x8an,0x88n,0x80008009n,0x8000000an,0x8000808bn,0x800000000000008bn,0x8000000000008089n,0x8000000000008003n,0x8000000000008002n,0x8000000000000080n,0x800an,0x800000008000000an,0x8000000080008081n,0x8000000000008080n,0x80000001n,0x8000000080008008n];
const ROT_WORD=ROT.map(r=>r%32);
const ROT_SWAP=ROT.map(r=>r>=32);
const PI=ROT.map((_,i)=>2*(Math.floor(i/5)+5*((2*(i%5)+3*Math.floor(i/5))%5)));
const RC_LO=RC.map(r=>Number(r&0xffffffffn)),RC_HI=RC.map(r=>Number(r>>32n));
function keccak256(input){
  guard(input instanceof Uint8Array&&input.length<=4096);
  const rate=136,state=new Uint32Array(50),c=new Uint32Array(10),b=new Uint32Array(50);
  const padded=new Uint8Array((Math.floor(input.length/rate)+1)*rate);
  padded.set(input);padded[input.length]=1;padded[padded.length-1]|=128;
  const view=new DataView(padded.buffer);
  for(let off=0;off<padded.length;off+=rate){
    for(let i=0;i<34;i++)state[i]^=view.getUint32(off+i*4,true);
    for(let round=0;round<24;round++){
      for(let x=0;x<10;x++)c[x]=state[x]^state[x+10]^state[x+20]^state[x+30]^state[x+40];
      for(let x=0;x<10;x+=2){
        const prev=(x+8)%10,next=(x+2)%10;
        const lo=c[prev]^((c[next]<<1)|(c[next+1]>>>31));
        const hi=c[prev+1]^((c[next+1]<<1)|(c[next]>>>31));
        for(let y=x;y<50;y+=10){state[y]^=lo;state[y+1]^=hi}
      }
      for(let i=0;i<25;i++){
        const shift=ROT_WORD[i],dst=PI[i],lo=state[2*i+Number(ROT_SWAP[i])],hi=state[2*i+Number(!ROT_SWAP[i])];
        b[dst]=shift===0?lo:(lo<<shift)|(hi>>>(32-shift));
        b[dst+1]=shift===0?hi:(hi<<shift)|(lo>>>(32-shift));
      }
      for(let y=0;y<50;y+=10)for(let x=0;x<10;x++)state[y+x]=b[y+x]^((~b[y+(x+2)%10])&b[y+(x+4)%10]);
      state[0]^=RC_LO[round];state[1]^=RC_HI[round];
    }
  }
  const out=new Uint8Array(32),v=new DataView(out.buffer);
  for(let i=0;i<8;i++)v.setUint32(i*4,state[i],true);
  return hex(out);
}
async function commitmentMatches(bytes,expected){
  if(typeof expected!=="string")return false;
  const hash=expected.replace(/^0x/i,"").toLowerCase();
  if(!/^[0-9a-f]{64}$/.test(hash)||/^0+$/.test(hash))return false;
  if(await sha(bytes)===hash)return true;
  return bytes.length<=4096&&keccak256(bytes)===hash;
}
const goodHash=x=>typeof x==="string"&&H.test(x)&&!/^0x0{64}$/i.test(x);
const equal=(a,b)=>typeof a==="string"&&typeof b==="string"&&a.toLowerCase()===b.toLowerCase();
const quantity=x=>{guard(typeof x==="string"&&/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(x));return BigInt(x)};
const readJson=b=>JSON.parse(new TextDecoder("utf-8",{fatal:true,ignoreBOM:false}).decode(b));
const rawBytes=b=>{guard(b instanceof ArrayBuffer||ArrayBuffer.isView(b)||Array.isArray(b));return Array.isArray(b)?Uint8Array.from(b):new Uint8Array(b.buffer??b,b.byteOffset??0,b.byteLength)};
async function limited(response,max){
  guard(response.ok&&response.body&&!(Number(response.headers.get("content-length"))>max));
  const parts=[];let size=0;const reader=response.body.getReader();
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;guard(size<=max);parts.push(value)}}
  finally{void reader.cancel().catch(()=>{});reader.releaseLock()}
  const result=new Uint8Array(size);let off=0;for(const p of parts){result.set(p,off);off+=p.length}return result;
}
function decodeCompletion(data){
  guard(typeof data==="string"&&/^0x[0-9a-f]+$/i.test(data)&&data.length%64===2&&data.length<=33000);
  const raw=data.slice(2),word=i=>BigInt("0x"+raw.slice(i*64,(i+1)*64));
  guard(raw.length>=320&&word(0)===0n&&word(2)===128n&&(word(3)===0n||word(3)===1n));
  const len=Number(word(4));guard(Number.isSafeInteger(len)&&len>0&&len<=8192&&raw.length===320+Math.ceil(len/32)*64&&/^0*$/.test(raw.slice(320+len*2)));
  const bytes=Uint8Array.from(raw.slice(320,320+2*len).match(/../g),x=>parseInt(x,16));
  const uri=new TextDecoder("utf-8",{fatal:true,ignoreBOM:false}).decode(bytes);
  const resultHash="0x"+raw.slice(64,128).toLowerCase();guard(goodHash(resultHash)&&uri.trim().length>0);
  return {resultHash,uri};
}
async function anchorFor(endpoint,input,fetcher,now){
  const rpc=async(method,params)=>{
    const r=await fetcher(endpoint,{method:"POST",redirect:"error",credentials:"omit",headers:{"Content-Type":"application/json",Accept:"application/json"},signal:AbortSignal.timeout(7000),body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})});
    guard(r.headers.get("content-type")?.toLowerCase().includes("application/json"));
    const j=readJson(await limited(r,MAX_RPC));guard(j.jsonrpc==="2.0"&&j.id===1&&!j.error&&j.result!=null);return j.result;
  };
  const [chain,receipt,finalized]=await Promise.all([rpc("eth_chainId",[]),rpc("eth_getTransactionReceipt",[input.tx]),rpc("eth_getBlockByNumber",["finalized",false])]);
  guard(quantity(chain)===1n&&receipt.status==="0x1"&&equal(receipt.transactionHash,input.tx)&&goodHash(receipt.blockHash)&&Array.isArray(receipt.logs));
  const block=quantity(receipt.blockNumber);guard(block>=26164897n&&block===BigInt(input.block)&&quantity(finalized.number)>=block&&goodHash(finalized.hash));
  const logs=receipt.logs.filter(l=>equal(l.address,INTAKE)&&Array.isArray(l.topics)&&equal(l.topics[0],TOPIC)&&equal(l.topics[1],input.request_id));
  guard(logs.length===1);const l=logs[0];guard(l.topics.length===2&&l.removed===false&&equal(l.transactionHash,input.tx)&&equal(l.blockHash,receipt.blockHash)&&quantity(l.blockNumber)===block);
  const completion=decodeCompletion(l.data);guard(equal(completion.resultHash,input.result_hash));
  const b=await rpc("eth_getBlockByNumber",[receipt.blockNumber,false]);
  guard(quantity(b.number)===block&&equal(b.hash,receipt.blockHash)&&Array.isArray(b.transactions)&&b.transactions.some(t=>equal(t,input.tx)));
  const ts=quantity(b.timestamp)*1000n;guard(ts>0n&&ts<=BigInt(now)&&ts<=BigInt(Number.MAX_SAFE_INTEGER));
  return {blockNumber:String(block),blockHash:b.hash.toLowerCase(),deliveredAt:new Date(Number(ts)).toISOString(),...completion};
}
async function verifiedAnchor(input,fetcher,now){
  guard(goodHash(input.request_id)&&goodHash(input.tx)&&goodHash(input.result_hash)&&Number.isSafeInteger(input.block));
  // Exactly two configured read-only providers. No fallback on unavailable or disagreement.
  const [a,b]=await Promise.all(RPCS.map(r=>anchorFor(r,input,fetcher,now)));guard(JSON.stringify(a)===JSON.stringify(b));
  const {uri:_,...anchor}=a;return {...anchor,chainId:1,requestId:input.request_id.toLowerCase(),txHash:input.tx.toLowerCase(),rpcQuorum:2,proofType:"finalized-intake-completion-rpc-quorum"};
}
async function originalArtifact(anchor,result,report){
  // SHA-256 and bounded Keccak commitments only; archive hash_ok alone is
  // never accepted. No manifest URL downloads.
  guard(result.length>0&&result.length<=16384&&await commitmentMatches(result,anchor.resultHash));
  const root=readJson(result);let original,kind,digest;
  if(root?.schema==="imd-picks.report/5"&&Array.isArray(root.reports)){
    guard(!report);original=root;kind="direct-json";digest=await sha(result);
  }else{
    guard(Array.isArray(root?.files)&&root.files.length<=32);
    const list=root.files.filter(f=>typeof(f?.path??f?.name)==="string"&&/(?:^|\/)report\.json$/.test(f.path??f.name));
    guard(list.length===1&&typeof list[0].hash==="string"&&report&&report.length<=MAX_BYTES);
    digest=await sha(report);guard(await commitmentMatches(report,list[0].hash));
    original=readJson(report);kind="verified-manifest-json";
    guard(original?.schema==="imd-picks.report/5"&&Array.isArray(original.reports));
  }
  guard(original.reports.length>0&&original.reports.length<=14);
  return {report:original,artifactSha256:digest,artifactKind:kind};
}
async function parts(db,input){
  const list=(await db.prepare("SELECT name,idx,body FROM learning_import_part WHERE request_id=? ORDER BY name,idx LIMIT 6").bind(input.request_id).all()).results;
  guard(list.length>0&&list.length<=5);
  const assemble=(name,size)=>{
    const selected=list.filter(r=>r.name===name);if(size===0){guard(!selected.length);return undefined}
    const result=new Uint8Array(size);let offset=0;
    for(let i=0;i<selected.length;i++){const r=selected[i],p=rawBytes(r.body);guard(r.idx===i&&p.length>0&&p.length<=32768&&offset+p.length<=size);result.set(p,offset);offset+=p.length}
    guard(offset===size);return result;
  };
  return {result:assemble("result",input.result_size),report:assemble("report",input.report_size)};
}
const safeHour=ms=>Math.floor(ms/3600000)*3600000;
const writeStatus=(db,kind,summary,at)=>db.prepare("INSERT INTO learning_summary(kind,summary,at) VALUES(?,?,?) ON CONFLICT(kind) DO UPDATE SET summary=excluded.summary,at=excluded.at").bind(kind,JSON.stringify(summary),at).run();
async function markFailure(db,table,keyName,id,attempts,now){
  // Table/column are internal constants; never caller-controlled.
  guard((table==="learning_import"&&keyName==="request_id")||(table==="learning_review_inbox"&&keyName==="fixture_key"));
  await db.prepare("UPDATE "+table+" SET attempts=?, status=?, next_at=? WHERE "+keyName+"=? AND status='pending'").bind(attempts+1,attempts+1>=3?"withheld":"pending",now+6*3600000,id).run();
}
async function collectOne(db,fetcher,now){
  const row=await db.prepare("SELECT request_id,tx,block,result_hash,events,result_size,report_size,attempts FROM learning_import WHERE status='pending' AND next_at<=? ORDER BY next_at,request_id LIMIT 1").bind(now).first();
  if(!row)return null;
  // Record only a fixed stage code. No identifiers, raw RPC responses or customer data.
  let stage="staging";
  try{
    guard(row.result_size>=1&&row.result_size<=16384&&row.report_size>=0&&row.report_size<=MAX_BYTES);
    const bytes=await parts(db,row);
    stage="rpc-quorum";
    const anchor=await verifiedAnchor(row,fetcher,now);
    stage="original-artifact";
    const original=await originalArtifact(anchor,bytes.result,bytes.report);
    guard(original.report.reports.length===row.events);
    stage="delivery-write";
    await db.batch([
      db.prepare("INSERT INTO learning_delivery(request_id,tx,block,result,report,anchor,collected_at) VALUES(?,?,?,?,?,?,?)").bind(row.request_id,row.tx,row.block,bytes.result.buffer,bytes.report?.buffer??null,JSON.stringify(anchor),now),
      db.prepare("UPDATE learning_import SET status='verified' WHERE request_id=? AND status='pending'").bind(row.request_id),
      db.prepare("DELETE FROM learning_import_part WHERE request_id=?").bind(row.request_id)
    ]);
    return "verified-original";
  }catch{
    await markFailure(db,"learning_import","request_id",row.request_id,row.attempts,now);
    await writeStatus(db,"last-import-failure",{stage,attempt:row.attempts+1},now);
    return "unverified-original-withheld";
  }
}
const hosts={NHL:["api-web.nhle.com","www.nhl.com","nhl.com"],NBA:["www.nba.com","nba.com"],NFL:["www.nfl.com","nfl.com","static.www.nfl.com","www.nflgsis.com"],MLB:["statsapi.mlb.com","www.mlb.com","mlb.com"]};
async function officialBytes(league,source,fetcher){
  guard(hosts[league]&&typeof source==="string"&&source.length<=512);
  const u=new URL(source);guard(u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&hosts[league].includes(u.hostname));
  return limited(await fetcher(u.href,{redirect:"error",credentials:"omit",signal:AbortSignal.timeout(7000)}),MAX_OFFICIAL);
}
async function gradeOne(db,fetcher,now){
  const job=await db.prepare("SELECT fixture_key,request_id,review_json,result_json,attempts FROM learning_review_inbox WHERE status='pending' AND next_at<=? ORDER BY next_at,fixture_key LIMIT 1").bind(now).first();
  if(!job)return null;
  try{
    const review=JSON.parse(job.review_json),g=JSON.parse(job.result_json);
    guard(job.fixture_key.startsWith(review.league+":")&&job.fixture_key.length<=170&&g.reviewed===true&&/^[a-f0-9]{64}$/.test(g.evidenceSha256));
    const d=await db.prepare("SELECT tx,block,result,report,anchor FROM learning_delivery WHERE request_id=?").bind(job.request_id).first();guard(d);
    const saved=JSON.parse(d.anchor),anchor=await verifiedAnchor({request_id:job.request_id,tx:d.tx,block:d.block,result_hash:saved.resultHash},fetcher,now);
    const original=await originalArtifact(anchor,rawBytes(d.result),d.report==null?undefined:rawBytes(d.report));
    const bytes=await officialBytes(review.league,g.source,fetcher);guard(await sha(bytes)===g.evidenceSha256);
    let row;
    if(review.league==="NFL"){
      const f=ForecastRules.extractOriginalNFLForecast(anchor,original,review);
      const outcome=ResultRules.gradeReviewedNFLForecast({forecast:f},g,{witnessedAt:anchor.deliveredAt},now);
      row={league:f.league,eventId:f.eventId,start:f.start,freezeAt:f.freezeAt,finalAt:g.finalAt,p:[f.homeProbability,f.awayProbability,f.tieProbability],y:["home","away","tie"].indexOf(outcome)};
    }else{
      const f=ForecastRules.extractOriginalForecast(anchor,original,review);
      const outcome=ResultRules.gradeReviewedForecast({forecast:f},g,{witnessedAt:anchor.deliveredAt},now);
      row={league:f.league,eventId:f.eventId,start:f.start,freezeAt:f.freezeAt,finalAt:g.finalAt,p:[f.homeProbability,1-f.homeProbability],y:outcome===1?0:1};
    }
    // Same validation as PR 61, with no fit on insufficient sample.
    exploratoryCalibration([row]);
    const eventKey=row.league+":"+row.eventId,sourceKey=ResultRules.reviewedResultSourceKey(g.source,row.league);
    // Cap the entire private study at 64 rows per league; don't silently sample.
    const existing=(await db.prepare("SELECT fixture_key FROM learning_calibration WHERE fixture_key>=? AND fixture_key<? LIMIT 65").bind(row.league+":",row.league+";").all()).results;guard(existing.length<64);
    await db.batch([
      db.prepare("INSERT INTO learning_calibration(fixture_key,event_key,source_key,row_json) VALUES(?,?,?,?)").bind(job.fixture_key,eventKey,sourceKey,JSON.stringify(row)),
      db.prepare("INSERT INTO learning_official(fixture_key,source,digest,bytes,fetched_at) VALUES(?,?,?,?,?)").bind(job.fixture_key,g.source,g.evidenceSha256,bytes.buffer,now),
      db.prepare("INSERT INTO learning_evaluation(fixture_key,event_key,source_key,summary,at) VALUES(?,?,?,?,?)").bind(job.fixture_key,eventKey,sourceKey,JSON.stringify({winnerOnly:true,productionEnabled:false,independentHoldout:false}),now),
      db.prepare("UPDATE learning_review_inbox SET status='verified' WHERE fixture_key=? AND status='pending'").bind(job.fixture_key)
    ]);
    return "reviewed-winner-scored";
  }catch{await markFailure(db,"learning_review_inbox","fixture_key",job.fixture_key,job.attempts,now);return "review-withheld"}
}
async function calibrateOne(db,now){
  const league=calibrationLeagues[Math.floor(now/3600000)%calibrationLeagues.length];
  const entries=(await db.prepare("SELECT row_json FROM learning_calibration WHERE fixture_key>=? AND fixture_key<? LIMIT 65").bind(league+":",league+";").all()).results;
  const state=entries.length>64?{status:"capacity-withheld",productionEnabled:false}:exploratoryCalibration(entries.map(e=>JSON.parse(e.row_json))).groups[league];
  await writeStatus(db,"calibration:"+league,state,now);return state.status;
}
async function runScheduled(db,scheduledTime,fetcher=fetch){
  guard(db&&Number.isSafeInteger(scheduledTime));const now=safeHour(scheduledTime);
  // One transaction claim per UTC hour; reject duplicate/old invocations. No
  // growing log table; no external call if disabled or already run.
  const claim=await db.prepare("INSERT INTO learning_summary(kind,summary,at) VALUES('last-hour','{}',?) ON CONFLICT(kind) DO UPDATE SET at=excluded.at,summary=excluded.summary WHERE learning_summary.at<excluded.at").bind(now).run();
  if(claim.meta.changes!==1)return "duplicate-hour";
  const paused=await db.prepare("SELECT summary FROM learning_summary WHERE kind='pause'").first();
  if(paused?.summary==="true"){await writeStatus(db,"last-run",{status:"paused",productionEnabled:false},now);return "paused"}
  // Alternate between import, reviewed official result, and bounded calibration.
  const mode=Math.floor(now/3600000)%3;
  let status=mode===0?await collectOne(db,fetcher,scheduledTime):mode===1?await gradeOne(db,fetcher,scheduledTime):await calibrateOne(db,scheduledTime);
  if(status===null)status="waiting-for-authorized-input";
  await writeStatus(db,"last-run",{status,mode:["collect","grade","calibrate"][mode],productionEnabled:false,independentHoldout:false},now);
  return status;
}
export {runScheduled,originalArtifact,verifiedAnchor,collectOne,gradeOne,calibrateOne,keccak256};
export default {
  fetch(){return new Response("Not found",{status:404,headers:{"Cache-Control":"no-store"}})},
  async scheduled(event,env,ctx){await runScheduled(env.LEARNING_DB,event.scheduledTime)}
};
