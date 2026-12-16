// node --experimental-sqlite tools/pepe-scores/test.mjs
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker from '../../dist/_worker.js';
const sql=new DatabaseSync(':memory:');
const db={batch:async items=>items.map(i=>i.run()),prepare(query){
 const ops=(args=[])=>({bind:(...a)=>ops(a),run:async()=>sql.prepare(query).run(...args),first:async()=>sql.prepare(query).get(...args),all:async()=>({results:sql.prepare(query).all(...args)})});
 return ops();
}};
const origin='https://play.imdpicks.com', env={PEPE_PRACTICE:db};
async function hit(body,from=origin) {
 const json=JSON.stringify(body);
 const req=new Request(origin+'/api/pepe-run/practice',body?{method:'POST',body:json,headers:{'Origin':from,'Content-Type':'application/json','Content-Length':String(json.length)}}:{});
 const res=await worker.fetch(req,env,{});
 return {status:res.status,...await res.json()};
}
for (const host of ['https://imdpicks.com','https://preview.example']) {
  const res=await worker.fetch(new Request(host+'/api/pepe-run/practice'),env,{});
  assert.equal(res.status,404);
}
assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table'").get().n,0);
sql.exec('CREATE TABLE practice_v1 (test TEXT)');
const first=await hit();
assert.deepEqual(first.rows,[]);
const a={key:'a'.repeat(64),name:'GreenRun',week:first.week,seed:1,inputs:'0:251',meters:987654};
const b={...a,key:'b'.repeat(64),seed:2,name:'BlueDash'};
assert.equal((await hit(a,'https://invalid.example')).status,403);
assert.equal((await hit({...a,inputs:'0:3'})).status,400);
assert.equal((await hit({...a,inputs:'0:252'})).status,400);
assert.equal((await hit({...a,week:a.week-1})).status,409);
assert.equal((await hit({...a,name:'0x830abcdef'})).status,400);
const start=performance.now(),one=await hit(a);
console.log('First replay + insert, ms',performance.now()-start);
assert.equal(one.best,30,JSON.stringify(one));
assert.equal((await hit({...b,name:'greenrun'})).error,'TAKEN');
assert.equal((await hit({...b,seed:1})).error,'REPEAT');
assert.equal((await hit(b)).best,30);
const again=await hit({...a,seed:3,name:'GreenNew'});
assert.deepEqual(again.rows.map(x=>x.rank),[1,1]);
assert.deepEqual(again.rows.map(x=>x.name).sort(),['BlueDash','GreenNew']);
assert(!JSON.stringify(again).includes(a.key));
assert.deepEqual(Object.keys(again.rows[0]).sort(),['meters','name','rank']);
assert.equal((await hit({remove:true,key:b.key})).rows.length,1);
assert.equal((await hit({remove:true,key:a.key})).rows.length,0);
assert.equal((await hit()).rows.length,0);
assert.equal((await hit({remove:true,key:a.key})).status,200);
assert.equal((await hit(a)).error,'SLOW_DOWN');
const regular=await worker.fetch(new Request(origin+'/api/checkout/direct-uniswap'),env,{});
assert.equal((await regular.json()).available,true);
const offline=await worker.fetch(new Request(origin+'/api/pepe-run/practice'),{},{});
assert.equal(offline.status,503);
console.log('PASS practice aliases, replay, ties, removal, privacy, rate control and existing routes');
