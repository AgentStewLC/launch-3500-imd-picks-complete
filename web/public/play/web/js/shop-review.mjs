import {deploy,factory,proxyCode,SHOP} from './deterministic.mjs'
import {verifyCode,DEV,SINK,IMD} from './skin-wallet.mjs'
const $=id=>document.getElementById(id)
const status=$('status'),wallet=$('wallet'),quote=$('quote'),sign=$('sign'),verify=$('verify')
$('terms').textContent=['Shop '+SHOP,'Deployment proxy '+factory,'IMD '+IMD,'Developer '+DEV,'Dead address '+SINK].join('\n')
$('raw').textContent=deploy.data
const key='casual.shop.deploy.create2'
const providers=[]
const show=message=>{status.textContent=message}
const hex=n=>'0x'+n.toString(16)
const eth=n=>String(n/10n**18n)+'.'+String(n%10n**18n).padStart(18,'0')
function check(ok){if(!ok)throw Error()}
let plan=null,busy=false
const rpc=(provider,method,...params)=>provider.request({method,params})
function reset(){plan=null;sign.hidden=true}
function add(provider,name){
 if(!provider?.request||providers.includes(provider))return
 providers.push(provider)
 wallet.add(new Option(name,String(providers.length-1)))
 if(!busy)quote.disabled=!!localStorage.getItem(key)
 provider.on?.('chainChanged',reset);provider.on?.('accountsChanged',reset)
}
async function task(fn){
 if(busy)return
 busy=true;wallet.disabled=quote.disabled=sign.disabled=verify.disabled=true
 try{await fn()}catch(err){
  reset()
  show(err?.code===4001?'Request declined.': 'Check Ethereum mainnet, wallet activity, balance and token contract. If a transaction was submitted, check it before retrying. '+(localStorage.getItem(key)||''))
 }finally{
  busy=false;wallet.disabled=sign.disabled=verify.disabled=false
  const pending=localStorage.getItem(key)
  quote.disabled=!!pending||!providers.length;verify.hidden=!pending||pending==='reviewing'
 }
}
async function network(provider){
 check(await rpc(provider,'eth_chainId')==='0x1')
 const [account]=await rpc(provider,'eth_accounts')
 check(/^0x[0-9a-f]{40}$/i.test(account))
 return account
}
function init(){
 if(window.top!==window||location.origin!=='https://play.imdpicks.com')return
 const pending=localStorage.getItem(key)
 if(pending){show('Previous deployment attempt · '+pending+'. Check your wallet before doing anything else.');verify.hidden=pending==='reviewing'}
 window.addEventListener('eip6963:announceProvider',e=>add(e.detail.provider,e.detail.info.name))
 window.dispatchEvent(new Event('eip6963:requestProvider'))
 if(!providers.length)add(window.ethereum,'Browser wallet')
 wallet.onchange=()=>{reset();show(localStorage.getItem(key)||'Connect to estimate gas.')}
 quote.onclick=()=>task(async()=>{
  reset()
  const provider=providers[wallet.value]
  await rpc(provider,'eth_requestAccounts')
  const from=await network(provider)
  check(!localStorage.getItem(key))
  const tx={from,...deploy}
  const code=await rpc(provider,'eth_getCode',SHOP,'latest')
  if(code!=='0x'){verifyCode(code);return show('Shop is already deployed and verified. Open the game and connect your player wallet.')}
  check((await rpc(provider,'eth_getCode',factory,'latest')).toLowerCase()===proxyCode)
  check((await rpc(provider,'eth_call',tx,'latest')).toLowerCase()===SHOP.toLowerCase())
  const decimals=await rpc(provider,'eth_call',{to:IMD,data:'0x313ce567'},'latest')
  check(BigInt(decimals)===18n)
  const [estimate,fee,balance]=await Promise.all([rpc(provider,'eth_estimateGas',tx),rpc(provider,'eth_gasPrice'),rpc(provider,'eth_getBalance',from,'latest')])
  const gas=BigInt(estimate)*12n/10n,price=BigInt(fee)
  check(gas>21000n&&gas<1500000n&&price>0n&&gas*price<=BigInt(balance))
  plan={provider,tx:{...tx,gas:hex(gas),gasPrice:fee},expires:Date.now()+90000}
  show('From '+from+'\nEstimated gas cost '+eth(BigInt(estimate)*price)+' ETH\nMaximum at proposed settings '+eth(gas*price)+' ETH\n0 ETH value to deployment proxy '+factory+'. Quote expires in 90 seconds. Cancel if the wallet shows higher fees or a transfer.')
  sign.hidden=false
 })
 sign.onclick=()=>task(async()=>{
  const p=plan
  check(p&&await network(p.provider)===p.tx.from&&p===plan&&Date.now()<p.expires&&!localStorage.getItem(key))
  check(await rpc(p.provider,'eth_getCode',SHOP,'latest')==='0x')
  check((await rpc(p.provider,'eth_call',p.tx,'latest')).toLowerCase()===SHOP.toLowerCase())
  check(p===plan&&Date.now()<p.expires)
  reset()
  localStorage.setItem(key,'reviewing')
  let hash
  try{hash=await rpc(p.provider,'eth_sendTransaction',p.tx)}catch(e){if(e.code===4001)localStorage.removeItem(key);throw e}
  check(/^0x[a-f0-9]{64}$/i.test(hash))
  show('Submitted · '+hash+'\nKeep this hash. Verify after confirmation.')
  localStorage.setItem(key,hash)
 })
 verify.onclick=()=>task(async()=>{
  const provider=providers[wallet.value],hash=localStorage.getItem(key)
  check(await rpc(provider,'eth_chainId')==='0x1')
  const receipt=await rpc(provider,'eth_getTransactionReceipt',hash)
  if(!receipt)return show('Waiting for confirmation · '+hash)
  check(receipt.transactionHash===hash)
  if(receipt.status==='0x0'){localStorage.removeItem(key);return show('Deployment reverted. Check gas and the shop before retrying.')}
  check(receipt.status==='0x1'&&receipt.to.toLowerCase()===factory.toLowerCase())
  verifyCode(await rpc(provider,'eth_getCode',SHOP,'latest'))
  show('Verified shop. Open the game with a separate player wallet.\n'+SHOP+'\n'+hash)
 })
}
init()
