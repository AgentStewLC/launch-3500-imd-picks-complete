import {keccak_256} from '../../backend/protocol/vendor/noble-hashes-1.8.0/sha3.js'
// No sale until a reviewed Ethereum deployment is pinned in a new release.
export const SHOP=null
export const IMD='0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7'
export const DEV='0x83027AD9d0D5374335086c539dADD1db983441B0'
export const SINK='0x000000000000000000000000000000000000dEaD'
export const PRICE=2000000000000000000n
const runtime='a24824239e0c3e77b03186c8f570418b0437271f0dacee46e9037ab058a9e819'
const word=x=>x.toString(16).replace(/^0x/,'').toLowerCase().padStart(64,'0')
const address=x=>typeof x==='string'&&/^0x[0-9a-f]{40}$/i.test(x)
const check=ok=>{if(!ok)throw Error('Unable to verify sale')}
export function verifyCode(code){
 check(/^0x([0-9a-f]{2})+$/i.test(code))
 const bytes=Uint8Array.from(code.slice(2).match(/../g),x=>parseInt(x,16))
 check(Array.from(keccak_256(bytes),x=>x.toString(16).padStart(2,'0')).join('')===runtime)
}
export function inventory(provider,shop=SHOP){
 check(address(shop)&&provider?.request)
 const rpc=(method,params=[])=>provider.request({method,params})
 const read=async(to,data)=>{
  const raw=await rpc('eth_call',[{to,data},'latest'])
  check(/^0x[0-9a-f]{64}$/i.test(raw));return BigInt(raw)
 }
 async function verify(account){
  check(address(account)&&await rpc('eth_chainId')==='0x1')
  check((await rpc('eth_accounts'))[0]?.toLowerCase()===account.toLowerCase())
  verifyCode(await rpc('eth_getCode',[shop,'latest']))
 }
 async function load(account){
  await verify(account)
  return read(shop,'0xb1ab9317'+word(account))
 }
 async function prepare(account,id){
  check(Number.isInteger(id)&&id>=1&&id<=20)
  check(![DEV,SINK].some(x=>x.toLowerCase()===account.toLowerCase()))
  const owned=await load(account)
  check(!(owned&(1n<<BigInt(id))))
  check(await read(IMD,'0x70a08231'+word(account))>=PRICE)
  const allowance=await read(IMD,'0xdd62ed3e'+word(account)+word(shop))
  const action=allowance>=PRICE?'buy':'approve'
  check(allowance===0n||action==='buy')
  const tx=action==='buy'?{to:shop,data:'0x14107f3c'+word(id)}:{to:IMD,data:'0x095ea7b3'+word(shop)+word(PRICE)}
  return {action,tx:{...tx,from:account,value:'0x0',chainId:'0x1'}}
 }
 let busy=false
 async function send(account,id,expected){
  check(!busy);busy=true
  try{
   const {action,tx}=await prepare(account,id)
   check(action===expected)
   const gas=BigInt(await rpc('eth_estimateGas',[tx]))
   tx.gas='0x'+(gas*12n/10n).toString(16)
   await verify(account)
   return await rpc('eth_sendTransaction',[tx])
  }finally{busy=false}
 }
 return {load,prepare,send}
}
