import {sha256,keccak256} from 'viem'
import {firstLog} from './engine/logRange'
import {INTAKE,intakeAbi,publicClient,historyClient} from './config'
export async function completionOf(id,block){
 return firstLog((fromBlock,toBlock)=>historyClient.getLogs({address:INTAKE,event:intakeAbi[5],args:{requestId:id},fromBlock,toBlock}),block,await publicClient.getBlockNumber())
}
const gateways=['https://ipfs.filebase.io','https://gateway.pinata.cloud','https://dweb.link','https://ipfs.io']
async function verified(uri,hash){
 if(typeof uri!=='string'||typeof hash!=='string'||!/^(0x)?[0-9a-f]{64}$/i.test(hash))throw Error('Invalid report reference')
 const target='0x'+hash.toLowerCase().replace(/^0x/,'')
 const path=uri.startsWith('ipfs://')?'/ipfs/'+uri.slice(7):new URL(uri).pathname
 const urls=path.startsWith('/ipfs/')?gateways.map(g=>g+path):[uri]
 for(const url of urls){
  if(!gateways.includes(new URL(url).origin))continue
  try{
   const r=await fetch(url,{signal:AbortSignal.timeout(14000),credentials:'omit',referrerPolicy:'no-referrer'})
   if(!r.ok)continue
   const bytes=new Uint8Array(await r.arrayBuffer())
   if(bytes.length<=1048576&&(keccak256(bytes)===target||sha256(bytes)===target))return new TextDecoder().decode(bytes)
  }catch{}
 }
 throw Error('Verified files unavailable. Keep the order link and refresh later.')
}
export async function fetchReport(uri,hash){
 const result=JSON.parse(await verified(uri,hash))
 if(!Array.isArray(result.files))return result
 const one=name=>{
  const matches=result.files.filter(f=>[name,'artifacts/'+name].includes(f.path??f.name))
  if(matches.length!==1)throw Error('Report file missing or ambiguous.')
  return verified(matches[0].url,matches[0].hash)
 }
 const [json]=await Promise.all([one('report.json'),one('report.md')])
 return JSON.parse(json)
}
