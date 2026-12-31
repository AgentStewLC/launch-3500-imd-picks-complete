import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {hasSkin} from '../web/public/play/web/js/wardrobe.mjs'
test('valid session proof unlocks only IDs 1–20, without any approval or transaction',async()=>{
 const {privateKeyToAccount,generatePrivateKey}=await import('viem/accounts')
 const {hexToString}=await import('viem')
 const signer=privateKeyToAccount(generatePrivateKey())
 const source=readFileSync(new URL('../web/public/play/web/js/developer-access.mjs',import.meta.url),'utf8')
 const fixture=source.replace("import {DEV} from './skin-wallet.mjs'","const DEV="+JSON.stringify(signer.address))
  .replace("./message-check.mjs",new URL('../web/public/play/web/js/message-check.mjs',import.meta.url).href)
 const access=(await import('data:text/javascript,'+encodeURIComponent(fixture))).developerAccess
 let proof,old=false,switched=false
 const provider={request:async({method,params})=>{
  if(method==='eth_chainId')return '0x1'
  if(method==='eth_accounts')return switched?[]:[signer.address]
  assert.equal(method,'personal_sign')
  const message=hexToString(params[0])
  assert.match(message,/PEPE RUN/)
  if(old)return proof
  proof=await signer.signMessage({message})
  return proof
 }}
 const mask=await access(provider,signer.address)
 assert.equal(mask,2097150n)
 for(let i=1;i<=20;i++)assert.ok(hasSkin(mask,i))
 assert.equal(hasSkin(mask,21),false)
 old=true
 await assert.rejects(access(provider,signer.address),/Signature mismatch/)
 switched=true
 await assert.rejects(access(provider,signer.address),/Wallet changed/)
})
