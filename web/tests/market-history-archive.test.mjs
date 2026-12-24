import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { archiveUrl,captureArchive,auditArchive } from "../research/market-history-archive.mjs";
const freezeAt="2025-12-20T23:30:00Z",eventStart="2025-12-21T00:00:00Z";
const freeze=Date.parse(freezeAt)/1000;
const kalshi={provider:"kalshi",marketId:"KXNBAGAME-25DEC20OKCATL-OKC",series:"KXNBAGAME",route:"recent",freezeAt,eventStart};
const poly={provider:"polymarket",marketId:"12345",assetId:"123456789012345678901234567890123456789",freezeAt,eventStart};
const response=body=>new Response(JSON.stringify(body),{headers:{"content-type":"application/json"}});
const candle=(t,price="0.71",volume="10.00")=>({end_period_ts:t,price:{close_dollars:price},volume_fp:volume});
const recent=(...candlesticks)=>({ticker:kalshi.marketId,candlesticks});
const point=(t,price=0.62,resolution_seconds=60)=>({timestamp:t,price,resolution_seconds});
const history=(...data)=>({data,pagination:{has_more:false}});
const capture=(req,body)=>captureArchive(req,async()=>response(body));
test("Kalshi GET route, bounded time window, omit credentials and redirects",async()=>{
  const cap=await captureArchive(kalshi,async(url,opt)=>{
    const u=new URL(url);
    assert.equal(u.hostname,"external-api.kalshi.com");
    assert.equal(u.pathname,"/trade-api/v2/series/KXNBAGAME/markets/"+kalshi.marketId+"/candlesticks");
    assert.equal(u.searchParams.get("period_interval"),"1");
    assert.equal(u.searchParams.get("end_ts"),String(freeze-1));
    assert.equal(opt.method,"GET");assert.equal(opt.credentials,"omit");assert.equal(opt.redirect,"error");
    return response(recent(candle(freeze-120)));
  });
  assert.equal(cap.candidate.price,.71);
  assert.equal(auditArchive(cap).integrityVerified,true);
  assert.equal(auditArchive(cap).sourceAuthenticityVerified,false);
});
test("Kalshi historical schema differs from recent schema",async()=>{
  const {series,...req}={...kalshi,route:"historical"};
  assert.match(archiveUrl(req),/historical\/markets\//);
  const cap=await capture(req,{ticker:req.marketId,candlesticks:[{end_period_ts:freeze-120,price:{close:"0.44"},volume:"2"}]});
  assert.equal(cap.candidate.price,.44);
});
test("zero-volume and previous-only candles are not observations",async()=>{
  const cap=await capture(kalshi,recent(candle(freeze-120,"0.94","0"),{end_period_ts:freeze-180,price:{previous_dollars:"0.99"},volume_fp:"10"},candle(freeze-240,"0.61")));
  assert.equal(cap.candidate.price,.61);
});
test("no usable archive is explicit, not a fabricated estimate",async()=>{
  const cap=await capture(kalshi,recent(candle(freeze-120,"0.2","0")));
  assert.equal(cap.candidate,null);assert.equal(cap.status,"no-usable-observation");
});
test("refuse wrong ticker, duplicated timestamps and outside-window points",async()=>{
  for(const body of [{...recent(candle(freeze-120)),ticker:"WRONG"},recent(candle(freeze-120),candle(freeze-120)),recent(candle(freeze)),recent(candle(freeze-1801))])
    await assert.rejects(capture(kalshi,body));
});
test("Polymarket archive capture is quarantined before any network call",async()=>{
  let calls=0;
  assert.throws(()=>archiveUrl(poly),/quarantined/);
  await assert.rejects(captureArchive(poly,async()=>{calls++;return response(history(point(freeze-120)));}),/quarantined/);
  assert.equal(calls,0);
});
test("even a pre-freeze settled-looking history point is quarantined",async()=>{
  await assert.rejects(capture(poly,history(point(freeze-120,1,0))),/quarantined/);
});
test("previously saved Polymarket envelopes cannot bypass the quarantine",()=>{
  const body=Buffer.from(JSON.stringify(history(point(freeze-120,1,0))));
  const source="https://data-api.polymarket.com/v2/prices-history?token_id="+poly.assetId+"&start="+(freeze-1800)+"&end="+freeze+"&bucket_seconds=60";
  const old={schema:"imd-picks.market-archive/1",request:poly,source,rawBase64:body.toString("base64"),rawSha256:createHash("sha256").update(body).digest("hex"),
    candidate:{observedAt:new Date((freeze-120)*1000).toISOString(),price:1,resolutionSeconds:0,semantics:"explicit-asset-history-point"}};
  assert.throws(()=>auditArchive(old),/quarantined/);
});
test("reject route injection and numeric or unreviewable token IDs",()=>{
  for(const req of [{...kalshi,marketId:"../secret"},{...kalshi,series:"OTHER"},{...poly,assetId:123},{...poly,assetId:"123&other=1"},{...poly,route:"recent"},{...kalshi,freezeAt:eventStart},{...kalshi,freezeAt:"2025-02-30T23:30:00Z"}])
    assert.throws(()=>archiveUrl(req));
});
test("refuse HTTP errors, non-JSON and excessive content",async()=>{
  for(const res of [new Response("",{status:429}),new Response("{}",{headers:{"content-type":"text/html"}}),new Response("{}",{headers:{"content-type":"application/json","content-length":String(2097153)}}),new Response(" ".repeat(2097153),{headers:{"content-type":"application/json"}})])
    await assert.rejects(captureArchive(kalshi,async()=>res));
});
test("integrity audit detects byte, digest, source and selected-price tampering",async()=>{
  const cap=await capture(kalshi,recent(candle(freeze-120)));
  for(const changed of [{...cap,rawBase64:Buffer.from("{}").toString("base64")},{...cap,rawSha256:"0".repeat(64)},{...cap,source:"https://example.com"},{...cap,candidate:{...cap.candidate,price:.99}}])
    assert.throws(()=>auditArchive(changed));
});
