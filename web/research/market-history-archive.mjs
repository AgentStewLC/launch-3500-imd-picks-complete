// Offline research evidence capture. Public GET only; no application or trading imports.
import { createHash } from "node:crypto";
import { PILOT } from "./market-data-preview.mjs";
const schema = "imd-picks.market-archive/1";
const limit = 2 * 1024 * 1024;
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const utc = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(v)
  && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v.replace("Z",".000Z") ? Date.parse(v)/1000 : NaN;
const ticker = v => typeof v === "string" && /^[A-Z0-9][A-Z0-9-]{0,119}$/.test(v);
const token = v => typeof v === "string" && /^[0-9]{1,80}$/.test(v);
const decimal = v => typeof v === "number" ? v :
  typeof v === "string" && /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(v) ? Number(v) : NaN;
const iso = t => new Date(t*1000).toISOString();
function requestSpec(input) {
  const { provider, marketId, series, route, assetId, freezeAt, eventStart } = input ?? {};
  const freeze = utc(freezeAt), start = utc(eventStart);
  if (!Number.isSafeInteger(freeze) || !Number.isSafeInteger(start) || freeze >= start || start > Date.now()/1000)
    throw Error("Historical completed-start window required (UTC seconds, freeze before start)");
  const lower = freeze - PILOT.maxAgeMs/1000;
  // End strictly before the frozen forecast; never accept a bucket that crosses the cutoff.
  const end = freeze - 1;
  let url, request;
  if (provider === "kalshi" && ticker(marketId) && ["recent","historical"].includes(route)
      && (route === "historical" ? series === undefined : ticker(series) && marketId.startsWith(series+"-"))) {
    const path = route === "recent" ? `series/${series}/markets/${marketId}` : `historical/markets/${marketId}`;
    url = new URL("https://external-api.kalshi.com/trade-api/v2/"+path+"/candlesticks");
    url.search = new URLSearchParams({start_ts:String(lower),end_ts:String(end),period_interval:"1"});
    request = {provider,marketId,route,...(series ? {series} : {}),freezeAt,eventStart};
  } else if (provider === "polymarket" && typeof marketId === "string" &&
      /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,159}$/.test(marketId) && token(assetId) && route === undefined && series === undefined) {
    url = new URL("https://data-api.polymarket.com/v2/prices-history");
    url.search = new URLSearchParams({token_id:assetId,start:String(lower),end:String(freeze),bucket_seconds:"60"});
    request = {provider,marketId,assetId,freezeAt,eventStart};
  } else throw Error("Invalid provider or explicitly reviewed market/asset identifiers");
  return {request,url:url.href,lower,end,freeze};
}
export function archiveUrl(request) { return requestSpec(request).url; }

function select(spec, payload) {
  const { request,lower,end } = spec;
  let points;
  if (request.provider === "kalshi") {
    if (payload?.ticker !== request.marketId || !Array.isArray(payload.candlesticks))
      throw Error("Mismatched candle identity or malformed response");
    const historical = request.route === "historical";
    points = payload.candlesticks.map(c => ({
      t:c?.end_period_ts, p:decimal(historical ? c?.price?.close : c?.price?.close_dollars),
      eligible:decimal(historical ? c?.volume : c?.volume_fp)>0, resolution:60
    })).map(c=>({...c,eligible:c.eligible && c.t-60>=lower && c.t<=end}));
  } else {
    // A 30-minute request contains at most ~30 minute buckets. Incomplete pages are
    // never silently accepted; a reviewed capture must include the entire window.
    if (!Array.isArray(payload?.data) || payload.pagination?.has_more !== false)
      throw Error("Malformed or incomplete Polymarket history");
    points = payload.data.map(c => ({
      t:c?.timestamp,p:decimal(c?.price),resolution:c?.resolution_seconds,
      // Conservative on bucket alignment: require the entire possible interval
      // around a stamped point to fit inside the original pre-event window.
      eligible:Number.isInteger(c?.resolution_seconds) && c.resolution_seconds>=0 &&
        c.resolution_seconds<=60 && c.timestamp-c.resolution_seconds>=lower &&
        c.timestamp+c.resolution_seconds<=end
    }));
  }
  if (points.length>200) throw Error("Unexpected archive point count");
  const times=new Set();
  for (const c of points) {
    if (!Number.isSafeInteger(c.t) || times.has(c.t)) throw Error("Ambiguous archive timestamps");
    times.add(c.t);
    if(c.t> end || c.t<lower) throw Error("Response outside requested archive window");
  }
  const candidates=points.filter(c=>c.eligible && Number.isFinite(c.p) && c.p>=0 && c.p<=1)
    .sort((a,b)=>b.t-a.t);
  const c=candidates[0];
  return c ? { observedAt:iso(c.t), price:c.p, resolutionSeconds:c.resolution,
    semantics: request.provider==="kalshi" ? "yes-trade-candle-close" : "explicit-asset-history-point" } : null;
}

export async function captureArchive(input, fetcher=fetch) {
  const spec=requestSpec(input);
  const response=await fetcher(spec.url,{method:"GET",redirect:"error",credentials:"omit",
    headers:{Accept:"application/json"},signal:AbortSignal.timeout(8000)});
  if (!response.ok) throw Error("Public archive HTTP "+response.status);
  if (!response.headers.get("content-type")?.toLowerCase().includes("application/json") ||
      Number(response.headers.get("content-length"))>limit || !response.body) throw Error("Invalid archive response");
  const reader=response.body.getReader(), chunks=[];
  let size=0;
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if(done) break;
      size+=value.byteLength;
      if(size>limit) throw Error("Archive response too large");
      chunks.push(Buffer.from(value));
    }
  } finally {
    void reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
  const bytes=Buffer.concat(chunks);
  const candidate=select(spec,JSON.parse(bytes.toString("utf8")));
  return {schema,request:spec.request,source:spec.url,capturedAt:new Date().toISOString(),
    rawSha256:sha(bytes),rawBase64:bytes.toString("base64"),candidate,
    status:candidate ? "identity-and-source-review-required" : "no-usable-observation"};
}

// Recompute the selected point from preserved bytes; never trust a manifest's
// derived price or digest alone. Local integrity is not provider authentication.
export function auditArchive(capture) {
  if(capture?.schema!==schema || typeof capture.rawBase64!=="string" || capture.rawBase64.length>Math.ceil(limit/3)*4)
    throw Error("Invalid archive envelope");
  const bytes=Buffer.from(capture.rawBase64,"base64");
  if(bytes.length>limit || bytes.toString("base64")!==capture.rawBase64 || sha(bytes)!==capture.rawSha256)
    throw Error("Archive bytes do not match digest");
  const spec=requestSpec(capture.request);
  if(spec.url!==capture.source) throw Error("Archive source does not match request");
  const candidate=select(spec,JSON.parse(bytes.toString("utf8")));
  if(JSON.stringify(candidate)!==JSON.stringify(capture.candidate)) throw Error("Archive observation differs from raw evidence");
  return {request:spec.request,source:spec.url,rawSha256:capture.rawSha256,candidate,
    integrityVerified:true, sourceAuthenticityVerified:false, identityReviewed:false, productionEnabled:false};
}
