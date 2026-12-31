import {envelope,trial08Envelope,legacyEnvelope,previousEnvelope} from './marketBridge.mjs'
import {screen} from './marketResearch.mjs'

// Read-only integration. Pass the wallet address from the authenticated session.
// The caller supplies existing Ethereum SDK functions, never HTTP request fields.
export async function recoverMarket(requestId,customer,selection,sdk){
 if(!/^0x[a-f0-9]{64}$/i.test(requestId)||!/^0x[a-f0-9]{40}$/i.test(customer)||/^0x0+$/i.test(customer))throw Error('Invalid reference')
 const expected=JSON.stringify(envelope(selection))
 const order=await sdk.orderById(sdk.historyClient,requestId)
 if(order.customer.toLowerCase()!==customer.toLowerCase()||order.price!==10n**18n||order.events!==selection.ids.length||order.requestId!==requestId)throw Error('Purchase mismatch')
 // orderBody verifies the Requested event bytes against the checkout bodyHash.
 const paidBody=await sdk.orderBody(sdk.historyClient,order)
 if(paidBody!==expected && (selection.category!=='stocks'||paidBody!==JSON.stringify(trial08Envelope(selection))) && paidBody!==JSON.stringify(previousEnvelope(selection)) && (selection.category!=='crypto'||paidBody!==JSON.stringify(legacyEnvelope(selection))))throw Error('Wrong research plan')
 const outcome=await sdk.outcomeOf(requestId)
 if(!outcome)return {state:'pending'}
 if(outcome.status!==0||!outcome.uri||!/^0x[a-f0-9]{64}$/i.test(outcome.resultHash)||/^0x0+$/i.test(outcome.resultHash))return {state:'undelivered'}
 const result=await sdk.fetchReport(outcome.uri,outcome.resultHash,requestId)
 if(result.hashOk!==true||result.missing?.length)return {state:'undelivered'}
 let raw=result.text
 if(result.manifest){
  const matches=result.artifacts?.filter(a=>/^(artifacts\/)?report\.json$/.test(a.name))??[]
  if(matches.length!==1||matches[0].ok!==true)return {state:'undelivered'}
  raw=result.bodies?.[matches[0].name]
 }
 try{
  if(typeof raw!=='string'||raw.length>131072)throw Error()
  const report=JSON.parse(raw)
  screen(selection,report)
  // Integrity does not prove source accuracy or freshness.
  return {state:'awaiting-evidence-review',report}
 }catch{return {state:'undelivered'}}
}
