import test from 'node:test'
import assert from 'node:assert/strict'
import {encodeAbiParameters} from 'viem'
import {readFileSync} from 'node:fs'
globalThis.window=new EventTarget()
globalThis.localStorage={getItem:()=>null}
const sdk=await import('../public/discover/live5.js')
const id='0x'+'a'.repeat(64),payer='0x'+'1'.repeat(40)
test('compiled market reader requires an active payer before requesting body, results or tracking',async t=>{
 const methods=[]
 const reply=({id:rpcId,method})=>{
  methods.push(method)
  const result=encodeAbiParameters(['address','uint8','uint64','uint256','bytes32','bytes32'].map(type=>({type})),[payer,3,1730000000n,10n**18n,id,id])
  return {jsonrpc:'2.0',id:rpcId,result}
 }
 t.mock.method(globalThis,'fetch',async(url,opt)=>{
  if(url==='/imd-runtime.json')return Response.json(JSON.parse(readFileSync('public/imd-runtime.json')))
  const req=JSON.parse(opt.body)
  return Response.json(Array.isArray(req)?req.map(reply):reply(req))
 })
 for(const key of ['crypto','stocks']){
  let opened=false
  const read=session=>sdk.retrieve(id,key,()=>{opened=true},session)
  await assert.rejects(read(),/LOCKED/)
  await assert.rejects(read({current:async()=>false,address:payer}),/LOCKED/)
  assert.equal(methods.length,0)
  await assert.rejects(read({current:async()=>true,address:'0x'+'2'.repeat(40)}),/LOCKED/)
  let count=0
  await assert.rejects(read({current:async()=>++count===1,address:payer}),/LOCKED/)
  assert.ok(count===2)
  assert.equal(opened,false)
  assert.ok(methods.length&&methods.every(m=>m==='eth_call'))
  methods.length=0
 }
})
