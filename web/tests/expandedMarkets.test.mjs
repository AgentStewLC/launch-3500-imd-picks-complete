import test from 'node:test'
import assert from 'node:assert/strict'
import {stocksFrom,coinsFrom} from '../server/marketDirectory.mjs'
import {envelope} from '../server/marketBridge.mjs'
test('accept additional common shares only from a complete listing file',()=>{
 const raw='Symbol|Security Name|Test Issue|Financial Status|ETF\nZXQJT|New Co - Common Stock|N|N|N\nZXQJZ|Test|Y|N|N\nZXQJA|ETF|N|N|Y\nFile Creation Time: 12312026'
 assert.deepEqual(stocksFrom(raw,false),[['ZXQJT','New Co','Nasdaq']])
 assert.throws(()=>stocksFrom(raw.split('File Creation')[0],false))
 const req={category:'stocks',ids:['ZXQJT','NVDA','AAPL'],days:90}
 assert.throws(()=>envelope(req))
 assert.match(envelope(req,new Map([['ZXQJT','Nasdaq New Co']])).objective,/ZXQJT Nasdaq New Co/)
})
test('only approved active USD pairs can expand the crypto selection',()=>{
 const pair={id:'AERO-USD',base_currency:'AERO',quote_currency:'USD',trading_disabled:false,status:'online'}
 const rows=[{id:'AERO',name:'Aerodrome',status:'online'}]
 assert.equal(coinsFrom([pair],rows).length,1)
 for(const patch of [{status:'offline'},{trading_disabled:true},{quote_currency:'EUR'},{cancel_only:true},{id:'FAKE-USD'}])assert.equal(coinsFrom([{...pair,...patch}],rows).length,0)
})
test('rights and when-issued shares stay out of the live additions',()=>{
 for(const label of ['Share Rights','Right','Common Stock When Issued','When Issued Ordinary Shares','Warrant']){
  assert.deepEqual(stocksFrom('Symbol|Security Name|Test Issue|Financial Status|ETF\nZXQJT|New Co - '+label+'|N|N|N\nFile Creation Time: 12312026',false),[])
 }
})
