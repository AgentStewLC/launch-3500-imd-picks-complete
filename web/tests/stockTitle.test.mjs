import test from 'node:test'
import assert from 'node:assert/strict'
import {exampleBundle,renderBundle} from '../public/discover/sentiment.js'
const en=x=>x
test('stock cards identify each ticker and escape company names, with ticker fallback',()=>{
 const {order,report}=exampleBundle('stocks',en)
 ;['NVDA','ONDS','NEW'].forEach((ticker,i)=>{order.ids[i]=report.rows[i].id=ticker})
 const index=new Map([['ONDS',{name:'A & B <test>'}]])
 const html=renderBundle(order,report,en,0,'live',index)
 assert.deepEqual([...html.matchAll(/<h2 class="stock-identity">(.*?)<\/h2>/g)].map(m=>m[1]),
  ['NVDA <span>NVIDIA</span>','ONDS <span>A &amp; B &lt;test&gt;</span>','NEW'])
})
test('crypto keeps existing badge',()=>{
 const {order,report}=exampleBundle('crypto',en)
 const html=renderBundle(order,report,en,0,'live')
 assert.match(html,/IMD SWARM · TOKEN-A/)
 assert.doesNotMatch(html,/stock-identity/)
})
