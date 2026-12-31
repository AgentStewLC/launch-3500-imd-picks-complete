import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../public/_worker.js'
const load=()=>worker.fetch(new Request('https://imdpicks.com/api/swarm/burns'),{}, {})
test('fixed Ethereum calls use one finalized block and preserve 18 decimals',async t=>{
 t.mock.method(globalThis,'fetch',async(_,opt)=>{
  const {method,params}=JSON.parse(opt.body)
  let result=method==='eth_getCode'?'0x':'0x1'
  if(method==='eth_getBlockByNumber')result={number:'0xabc',timestamp:Math.floor(Date.now()/1000)}
  if(method==='eth_call'){
   assert.equal(params[1],'0xabc')
   result='0x'+(params[0].data==='0xd89135cd'?250000000000000000n:10000000000000000000000001n).toString(16).padStart(64,'0')
  }
  return Response.json({id:1,result})
 })
 const value=await (await load()).json()
 assert.equal(value.picks,'250000000000000000')
 assert.equal(value.network,'10000000000000000000000001')
 assert.equal(value.gameActive,false)
})
test('RPC outage never becomes a zero burn count',async t=>{
 t.mock.method(globalThis,'fetch',async()=>{throw Error()})
 assert.equal((await load()).status,503)
})
