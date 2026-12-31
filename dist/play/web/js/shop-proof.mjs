import {SHOP,factory,deploy} from './deterministic.mjs'
import {IMD,DEV,SINK,PRICE,verifyCode} from './skin-wallet.mjs'
const hash='0x1c039e7a5ddb098e946d49c8e1f660d6051849dee91b110e1f8137f220e96925'
export async function prove(rpc){
 const check=ok=>{if(!ok)throw Error('Verification incomplete')}
 const [chain,r,tx,block]=await Promise.all([rpc('eth_chainId'),rpc('eth_getTransactionReceipt',hash),rpc('eth_getTransactionByHash',hash),rpc('eth_getBlockByNumber','latest',false)])
 check(chain==='0x1'&&r?.status==='0x1'&&r.transactionHash===hash&&r.to.toLowerCase()===factory.toLowerCase())
 check(tx.hash===hash&&tx.blockHash===r.blockHash&&tx.input.toLowerCase()===deploy.data.toLowerCase()&&BigInt(tx.value)===0n)
 const n=block.number
 check(BigInt(n)>=BigInt(r.blockNumber))
 const read=async data=>BigInt(await rpc('eth_call',{to:SHOP,data},n))
 const [code,price,token,dev,sink,burned]=await Promise.all([rpc('eth_getCode',SHOP,n),...['0xa035b1fe','0xfc0c546a','0x38af3eed','0x41becbce','0xd89135cd'].map(read)])
 verifyCode(code)
 check(price===PRICE&&token===BigInt(IMD)&&dev===BigInt(DEV)&&sink===BigInt(SINK)&&burned%10n**18n===0n)
 return {height:Number(n),deployment:Number(r.blockNumber),burned:burned/10n**18n}
}
const proof=document.querySelector('#proof')
document.querySelector('#transaction').href='https://etherscan.io/tx/'+hash
async function verify(){
 const providers=['https://ethereum-rpc.publicnode.com','https://gateway.tenderly.co/public/mainnet','https://rpc.mevblocker.io','https://eth.llamarpc.com']
 for(const host of providers){
  try{
   const signal=AbortSignal.timeout(8500)
   const {height,deployment,burned}=await prove(async(method,...params)=>{
    const r=await fetch(host,{signal,method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})
    const a=await r.json()
    if(!r.ok||a.error||a.id!==1||a.result==null)throw Error()
    return a.result
   })
   proof.textContent='Verified on Ethereum · Block '+deployment+'\nChecked at block '+height+' · '+burned+' IMD burned by the shop.\nContract code, deployment, token, price and recipients match.'
   document.querySelector('#setup').hidden=true
   return
  }catch{}
 }
 proof.textContent='Unable to verify from this browser. Check the transaction on Etherscan. Do not deploy again.'
}
verify()
