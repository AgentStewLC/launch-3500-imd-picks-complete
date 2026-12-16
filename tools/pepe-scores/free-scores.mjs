// Free practice only. No wallet, IMD, paid verifier, secret signers, or transfers.
const freeWeek = t => Math.floor((t-331200000)/604800000);
const freeReply = (body,status=200) => Response.json(body,{status,headers:{
  'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
  'Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer'
}});
let readyScores;
const practiceBursts = new Map();
async function digestFree(value) {
  const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
function modestTraffic(request,now) {
  // Short in-memory burst limiter. No client IP is written to the database.
  const ip=request.headers.get('CF-Connecting-IP') || 'local';
  if(practiceBursts.size>=2048) practiceBursts.clear();
  const prev=practiceBursts.get(ip);
  if(!prev || now>=prev.until) {practiceBursts.set(ip,{count:1,until:now+60000});return true;}
  return ++prev.count<=12;
}
async function freeScores(request,env,url) {
  // Only the game's public origin may read or publish to this board.
  // Older preview builds have their own table and cannot submit practice results here.
  if (url.origin !== 'https://play.imdpicks.com') return freeReply({error:'NOT_FOUND'},404);
  const db=env.PEPE_PRACTICE;
  const now=Date.now(), week=freeWeek(now), end=331200000+(week+1)*604800000;
  const method=request.method;
  if(url.search || !['GET','POST'].includes(method)) return freeReply({error:'METHOD'},405);
  if (!db) return freeReply({error:'OFFLINE'},503);
  let change;
  if (method==='POST') {
    if(request.headers.get('Origin')!==url.origin ||
       (request.headers.has('Sec-Fetch-Site') && request.headers.get('Sec-Fetch-Site')!=='same-origin')) return freeReply({error:'ORIGIN'},403);
    if(!modestTraffic(request,now)) return freeReply({error:'SLOW_DOWN'},429);
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||'')) return freeReply({error:'FORMAT'},415);
    const length=Number(request.headers.get('Content-Length'));
    if(!Number.isSafeInteger(length)||length<2||length>24576) return freeReply({error:'LENGTH'},413);
    let body;
    try {body=JSON.parse(await request.text());}catch{return freeReply({error:'FORMAT'},400);}
    if(!body||typeof body.key!=='string'||!/^[a-f0-9]{64}$/.test(body.key))return freeReply({error:'KEY'},400);
    const player=await digestFree('practice:'+week+':'+body.key);
    if(body.remove===true) change={player,remove:true};
    else {
      if(body.week!==week)return freeReply({error:'WEEK'},409);
      if(typeof body.name!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{2,15}$/.test(body.name)||
         /^(0x|admin|support|moderator|official|peperun|imdpicks)/i.test(body.name))return freeReply({error:'NAME'},400);
      if(!Number.isInteger(body.seed)||body.seed<0||body.seed>4294967295||typeof body.inputs!=='string')return freeReply({error:'RUN'},400);
      try {
        // Free scores never accept a submitted distance or a client-supplied state.
        const inputs=practiceEngine.decodeInputs(body.inputs,practiceEngine.MAX_RUN_TICKS);
        const run=practiceEngine.replay(body.seed,false,inputs);
        if(run.trailingInputs||run.state.alive||run.ticks!==inputs.length)throw Error('Incomplete');
        const meters=Math.floor(run.state.distanceMm/1000);
        if(!Number.isSafeInteger(meters)||meters<=0)throw Error('Distance');
        change={player,meters,name:body.name,replay:await digestFree(week+':'+body.seed+':'+body.inputs)};
      } catch {return freeReply({error:'RUN'},400);}
    }
  }
  try {
    if(!readyScores) readyScores=db.batch([
      db.prepare('CREATE TABLE IF NOT EXISTS play_practice_v1 (week INTEGER NOT NULL, player TEXT NOT NULL, name TEXT NOT NULL COLLATE NOCASE, meters INTEGER NOT NULL, replay TEXT NOT NULL, posted INTEGER NOT NULL, PRIMARY KEY(week,player), UNIQUE(week,name), UNIQUE(week,replay))'),
      db.prepare('CREATE INDEX IF NOT EXISTS play_weekly_best_v1 ON play_practice_v1(week,meters DESC,posted ASC)')
    ]).catch(err=>{readyScores=null;throw err;});
    await readyScores;
    let best;
    if(change) {
      if(change.remove) {
        await db.prepare('DELETE FROM play_practice_v1 WHERE week=? AND player=?').bind(week,change.player).run();
      } else {
        // A new name never grants another spot. Keep the best result and its original timestamp.
        const result=await db.prepare(
          'INSERT INTO play_practice_v1(week,player,name,meters,replay,posted) VALUES(?,?,?,?,?,?) '+
          'ON CONFLICT(week,player) DO UPDATE SET name=excluded.name, '+
          'replay=CASE WHEN excluded.meters>meters THEN excluded.replay ELSE replay END, '+
          'posted=CASE WHEN excluded.meters>meters THEN excluded.posted ELSE posted END, '+
          'meters=MAX(meters,excluded.meters) RETURNING meters'
        ).bind(week,change.player,change.name,change.meters,change.replay,now).first();
        best=result.meters;
      }
      // Bounded cleanup after rollover. No replay, device key or wallet address is stored in clear.
      await db.prepare('DELETE FROM play_practice_v1 WHERE rowid IN (SELECT rowid FROM play_practice_v1 WHERE week < ? LIMIT 10)').bind(week).run().catch(()=>{});
    }
    const {results}=await db.prepare('SELECT name,meters FROM play_practice_v1 WHERE week=? ORDER BY meters DESC,posted ASC LIMIT 25').bind(week).all();
    let rank=0;
    const rows=results.map(({name,meters},i)=>{
      if(i===0 || meters!==results[i-1].meters)rank=i+1;
      return {rank,name,meters};
    });
    const data={week,end,rows};
    return freeReply({...data,best});
  } catch(error) {
    const reason=String(error?.message||'');
    if(/UNIQUE constraint failed.*\.name/i.test(reason)) return freeReply({error:'TAKEN'},409);
    if(/UNIQUE constraint failed.*\.replay/i.test(reason)) return freeReply({error:'REPEAT'},409);
    return freeReply({error:'OFFLINE'},503);
  }
}
