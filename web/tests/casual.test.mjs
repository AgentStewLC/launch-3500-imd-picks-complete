import test from 'node:test'
import assert from 'node:assert/strict'
import * as engine from '../public/play/game/engine.mjs'
import {casualRun,powers} from '../public/play/web/js/powers.mjs'
import {hasSkin} from '../public/play/web/js/wardrobe.mjs'
import {practiceExtras} from '../public/play/web/js/practice-extras.mjs'
import {readFileSync} from 'node:fs'
test('no payment needed for Classic and no Royal, expired or preview-only grants',()=>{
 assert.equal(hasSkin(0n,0),true)
 assert.equal(powers.length,21)
 assert.equal(new Set(powers.map(x=>x[1])).size,21)
 for(let i=1;i<=20;i++){
  assert.equal(hasSkin(0n,i),false)
  assert.equal(hasSkin(1n<<BigInt(i),i),true)
 }
 assert.equal(hasSkin(1n<<21n,21),false)
 assert.throws(()=>casualRun(engine,21))
 assert.equal(casualRun(engine,0),engine)
})
test('all 20 powers change their own practice runs and preserve valid simulation state',()=>{
 const atlas=JSON.parse(readFileSync(new URL('../public/play/media/characters/characters.json',import.meta.url)))
 for(let i=1;i<=20;i++){
  assert.equal(atlas.skins[i].name,powers[i][0])
  let changed=false
  for(let seed=1;seed<=55&&!changed;seed++){
   const power=casualRun(engine,i)
   let s=engine.createRun(seed,false)
   for(let tick=0;tick<4800&&s.alive;tick++){
    const o=s.obstacles.find(x=>x.xMm+x.widthPx*20> -640)
    let b=0
    if(i===9)b=2
    else if(i===6)b=tick<16||tick===26?1:0
    else if(i===14)b=tick===3?1:0
    else if(![1,10,12,13,15,17,18].includes(i)&&(i!==10||s.distanceMm<50000)){
     if(o&&o.xMm<s.speedMmPerSec*0.21&&!(i===2&&o.kind==="overhead"))b=o.kind==='overhead'?2:1
    }
    if(i===4&&o&&o.xMm<15000||i===6&&s.vyQ8<0||[15,17].includes(i)&&s.distanceMm>26000)power.activate(s)
    const baseline=engine.stepRun(s,b)
    s=power.stepRun(s,b)
    assert.equal(s.royal,false)
    if(s.alive!==baseline.alive||s.yQ8!==baseline.yQ8||s.ducking!==baseline.ducking||s.obstacles.length!==baseline.obstacles.length||s.obstacles.some((o,j)=>o.kind!==baseline.obstacles[j]?.kind)){
     engine.validateState(s);changed=true;break
    }
   }
  }
  assert.ok(changed,powers[i][0])
 }
})
test('a powered score is never encoded for sharing',()=>{
 let encodes=0
 const el={},doc={getElementById:id=>el[id]??={addEventListener(){},dataset:{}}}
 const practice={powerId:1,result:{distanceMm:120000}}
 const extras=practiceExtras({doc,win:{},tr:s=>s,practice,engine:{encodeInputs:()=>{encodes++}}})
 extras.start();extras.finish()
 assert.equal(encodes,0)
 assert.equal(el['share-run'].disabled,true)
 practice.powerId=0
 extras.start();extras.finish()
 assert.equal(encodes,1)
 extras.start();practice.powerId=20;extras.finish()
 assert.equal(el['share-run'].disabled,true)
})
test('no skin is invincible: hold nothing, exhaust saves, reset on new run',()=>{
 for(let i=1;i<=20;i++){
  for(let seed=1;seed<=12;seed++){
   let s=engine.createRun(seed,false)
   const power=casualRun(engine,i)
   for(let n=0;s.alive&&n<3000;n++){
    if(powers[i][4]&&s.distanceMm>25000)power.activate(s)
    s=power.stepRun(s,0)
    assert.ok(power.charges>=0&&power.charges<=powers[i][3])
   }
   assert.equal(s.alive,false,powers[i][0])
   assert.equal(casualRun(engine,i).charges,powers[i][3])
  }
 }
})
test('Phantom expires in 150 ticks and cannot stack or reactivate after two uses',()=>{
 const power=casualRun(engine,17)
 let s=engine.createRun(1,false)
 for(let n=0;n<2;n++){
  assert.equal(power.activate(s),true)
  assert.equal(power.activate(s),false)
  for(let tick=0;tick<150;tick++){
   s=power.stepRun(s,0)
   assert.equal(power.remaining(s),149-tick)
  }
 }
 assert.equal(power.activate(s),false)
 assert.equal(power.charges,0)
})
import {isDeveloper,developerAccess} from '../public/play/web/js/developer-access.mjs'
import {DEV} from '../public/play/web/js/skin-wallet.mjs'
test('developer identity is exact and an unverified address cannot equip skins',async()=>{
 const other='0x'+'1'.repeat(40)
 assert.ok(isDeveloper(DEV.toLowerCase()))
 assert.ok(!isDeveloper(other))
 const methods=[]
 const provider={request:async({method})=>{
  methods.push(method)
  if(method==='eth_chainId')return '0x1'
  if(method==='eth_accounts')return [DEV]
  if(method==='personal_sign')return '0x'+'0'.repeat(130)
  throw Error(method)
 }}
 await assert.rejects(developerAccess(provider,other))
 assert.equal(methods.length,0)
 await assert.rejects(developerAccess(provider,DEV))
 assert.deepEqual(methods,['eth_chainId','eth_accounts','personal_sign'])
})
import {drawPowers} from '../public/play/web/js/power-fx.mjs'
test('20 distinct effects, finite drawing, reduced motion and timed cleanup',()=>{
 const signatures=new Set()
 for(let skinId=1;skinId<=20;skinId++){
  const calls=[]
  const ctx=new Proxy({},{get:(_,key)=>(...args)=>{
   assert.ok(args.every(Number.isFinite));calls.push([key,...args])
  }})
  const v={skinId,tick:8,heightPx:0,distanceMm:800,powerTicks:0,bursts:[{tick:0,mm:0,height:4,x:240,y:18}]}
  drawPowers(ctx,v,false,112,184)
  signatures.add(JSON.stringify(calls))
  calls.length=0
  drawPowers(ctx,v,true,112,184)
  assert.ok(calls.length<20)
  calls.length=0
  drawPowers(ctx,{...v,tick:41},false,112,184)
  assert.deepEqual(calls,[['save'],['restore']])
 }
 assert.equal(signatures.size,20)
})
test('fireball effect captures the removed obstacle before the engine advances',()=>{
 const events=[],power=casualRun(engine,4,e=>events.push(e))
 let s=engine.createRun(7,false)
 while(s.alive&&(!s.tick||!s.obstacles.some(o=>o.xMm>=0&&o.xMm<16000)))s=power.stepRun(s,0)
 assert.ok(power.activate(s))
 const o=s.obstacles.find(x=>x.xMm>=0&&x.xMm<16000)
 power.stepRun(s,0)
 assert.equal(events.length,1)
 assert.equal(events[0].x,o.xMm/20+o.widthPx/2)
 assert.equal(events[0].y,o.bottomPx+o.heightPx/2)
})
import {walletChoices,connectEthereum} from '../public/play/web/js/game-wallet.mjs'
test('game chooser deduplicates MetaMask and Rabby and connects without spending',async()=>{
 const who='0x'+'a'.repeat(40),calls=[]
 let chain='0xa'
 const meta={isMetaMask:true,request:async({method})=>{
  calls.push(method)
  if(method==='wallet_switchEthereumChain')chain='0x1'
  if(method==='eth_chainId')return chain
  return [who]
 }}
 const rabby={isMetaMask:true,isRabby:true,request:meta.request}
 const choices=walletChoices({ethereum:{providers:[meta,rabby]}},[{info:{name:'MetaMask'},provider:meta}])
 assert.deepEqual(choices.map(w=>w.name),['MetaMask','Rabby'])
 assert.equal(await connectEthereum(meta),who)
 assert.deepEqual(calls,['eth_requestAccounts','eth_chainId','wallet_switchEthereumChain','eth_chainId','eth_accounts'])
 assert.deepEqual(walletChoices({},[]),[])
})
test('F or touch can trigger every skin from a fresh run, without double spending',()=>{
 for(let id=1;id<=20;id++){
  const events=[],power=casualRun(engine,id,e=>events.push(e))
  let s=engine.createRun(1,false)
  assert.equal(power.activate(s),true)
  assert.equal(power.activate(s),false)
  for(let i=0;i<280&&s.alive&&!events.length;i++)s=power.stepRun(s,0)
  assert.equal(events.length,1,powers[id][0])
  assert.equal(power.charges,powers[id][3]-1)
  assert.equal(power.queued,false)
  engine.validateState(s)
 }
})
