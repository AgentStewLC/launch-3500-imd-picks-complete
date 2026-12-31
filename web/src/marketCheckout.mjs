import {createWalletClient,custom,keccak256,stringToHex} from 'viem'
import {publicClient as pc,checkoutReader,historyClient,CHAIN,loadRuntime} from './config'
import * as co from './engine/checkout'
import {completionOf,fetchReport} from './marketDelivery.mjs'
import {installedWallets} from './walletDiscovery'
import {validateReport} from '../public/discover/reportShape.js'
const price=10n**18n
const runtime=()=>loadRuntime((_,init)=>fetch('/imd-runtime.json',init))
const hash=s=>keccak256(stringToHex(s))
const fail=message=>{throw new Error(message)}
const check=(ok,message='Could not verify the order. Check your wallet activity before retrying.')=>{if(!ok)fail(message)}
function details(body){
 const job=JSON.parse(body)
 const raw=job.objective.match(/\. (\{"format":"FIN\/2",.*?\})\. Treat /)?.[1]
 check(raw&&job.shape==='chain'&&job.steps.length===3)
 return JSON.parse(raw)
}
const providers=[]
window.addEventListener('eip6963:announceProvider',e=>{
 const d=e.detail
 if(d?.provider?.request&&typeof d.info?.name==='string'&&typeof d.info.rdns==='string'&&!providers.some(w=>w.provider===d.provider))providers.push(d)
})
window.dispatchEvent(new Event('eip6963:requestProvider'))
export async function wallets(){
 await new Promise(resolve=>setTimeout(resolve,180))
 return installedWallets(providers,window)
}
export async function connect(provider){
 const [account]=await provider.request({method:'eth_requestAccounts'})
 check(/^0x[a-f0-9]{40}$/i.test(account))
 if(await provider.request({method:'eth_chainId'})!=='0x1')await provider.request({method:'wallet_switchEthereumChain',params:[{chainId:'0x1'}]})
 return createWalletClient({chain:CHAIN,account,transport:custom(provider,{retryCount:0})})
}
export async function review(wallet,data,valid,show){
 const addr=wallet.account.address
 const {category,ids,days,language}=data
 const order={format:'FIN/2',category,ids,days,language}
 const selectionId=hash(JSON.stringify({...order,ids:[...ids].sort()}))
 const key='imd.market.pending.'+addr.toLowerCase()+selectionId
 async function guard(){
  check(valid()&&await wallet.getChainId()===1&&(await wallet.getAddresses())[0]?.toLowerCase()===addr.toLowerCase()&&valid(),'Wallet or selection changed. Reconnect to continue.')
 }
 await guard()
 const q=await co.quote(checkoutReader,addr,ids.length,selectionId)
 if(q.existing)return {id:q.existing}
 const pending=JSON.parse(localStorage.getItem(key)||'null')
 if(pending){
  show('Checking the previous transaction '+pending.tx)
  try{
   if(pending.phase==='payment'){
    const result=await co.recoverBuy(pc,addr,pending.args,pending.tx)
    localStorage.removeItem(key)
    return {id:result.requestId}
   }
   await co.recoverApproval(pc,addr,price,pending.tx)
   localStorage.removeItem(key)
   return {refresh:true}
  }catch(e){if(e.status==='reverted')localStorage.removeItem(key);throw e}
 }
 check(q.price===price&&q.intakeOk&&q.recipientOk)
 check(q.enough,'You need 1 IMD and ETH for gas on Ethereum mainnet.')
 async function prepare(){
  const [r,live,response]=await Promise.all([runtime(),co.checkoutLive(pc),fetch('/api/swarm/markets/prepare',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(16000)})])
  check(r.paidResearchOpen&&live==='verified'&&response.ok,'Swarm checkout unavailable. Check availability again later.')
  const {body}=await response.json()
  check(JSON.stringify(details(body))===JSON.stringify(order)&&body.length<=6999)
  return body
 }
 const args={selectionId,events:ids.length,body:await prepare()}
 const phase=q.needsApproval?'approval':'payment'
 const before=async()=>{
  const fresh=await co.quote(checkoutReader,addr,ids.length,selectionId)
  check(!fresh.existing&&fresh.enough&&fresh.price===price&&fresh.recipientOk&&fresh.intakeOk&&fresh.needsApproval===q.needsApproval&&await prepare()===args.body&&!localStorage.getItem(key))
  await guard()
 }
 const store=tx=>{
  show('Submitted · '+tx+' · Waiting for Ethereum')
  localStorage.setItem(key,JSON.stringify({phase,tx,args}))
 }
 return {phase,addr,submit:async()=>{
  await guard()
  if(q.needsApproval){
   await co.approveExact(pc,wallet,price,store,before)
   localStorage.removeItem(key)
   return {refresh:true}
  }
  const result=await co.buy(pc,wallet,args,store,before)
  localStorage.removeItem(key)
  return {id:result.requestId}
 }}
}
export async function retrieve(id,category,opened,session){
 check(session && await session.current(),'LOCKED')
 await runtime()
 const o=await co.orderById(historyClient,id)
 check(o.price===price&&o.events>=1&&o.events<=3)
 check(o.customer.toLowerCase()===session.address && await session.current(),'LOCKED')
 const purchase=await co.purchaseOf(historyClient,id,o.paidAt)
 const block=purchase?.block
 check(block!=null)
 const order=details(await co.orderBody(historyClient,o))
 check(order.category===category&&order.ids.length===o.events)
 check(await session.current(),'LOCKED')
 opened?.(order,purchase.tx)
 const completed=await completionOf(id,block)
 if(!completed)return {order}
 const {status,resultHash,uri}=completed.args
 check(Number(status)===0&&uri&&resultHash&&!/^0x0+$/.test(resultHash),'Swarm did not deliver a result. Keep your order link for support.')
 check(await session.current(),'LOCKED')
 const {report,summary}=await fetchReport(uri,resultHash)
 check(await session.current(),'LOCKED')
 try{validateReport(order,report)}catch{
  if(summary?.trim())return {order,summary}
  throw Error('FORMAT-3')
 }
 return {order,report}
}

import {intakeStatus,jobInfo} from './marketProgress'
export async function track(tx,id,notify){
 const entry=await intakeStatus(tx,id)
 if(!entry.jobId){
  if(entry.state)notify(null,{state:entry.state,nodes:[]})
  return
 }
 notify(entry.jobId,null)
 notify(entry.jobId,await jobInfo(entry.jobId))
}
