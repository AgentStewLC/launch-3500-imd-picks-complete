import {DEV} from './skin-wallet.mjs'
export const isDeveloper=account=>typeof account==='string'&&account.toLowerCase()===DEV.toLowerCase()
export async function developerAccess(provider,account){
 if(!isDeveloper(account))throw Error('Developer wallet required')
 const check=async()=>{
  if(await provider.request({method:'eth_chainId'})!=='0x1'||!isDeveloper((await provider.request({method:'eth_accounts'}))[0]))throw Error('Wallet changed')
 }
 await check()
 const {recoverMessageAddress,stringToHex}=await import('./message-check.mjs')
 const message=['play.imdpicks.com · PEPE RUN','Unlock the 20 casual power skins for this game session only.','No purchase, spending approval or transaction.',DEV,'Ethereum mainnet',new Date().toISOString(),crypto.randomUUID()].join('\n')
 const signature=await provider.request({method:'personal_sign',params:[stringToHex(message),account]})
 if(!isDeveloper(await recoverMessageAddress({message,signature})))throw Error('Signature mismatch')
 await check()
 return (1n<<21n)-2n
}
