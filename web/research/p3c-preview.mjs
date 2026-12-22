/**
 * Offline research candidate. Nothing in this module submits a request, charges a
 * customer, fetches evidence, or replaces src/orders.ts. The published renderer is
 * retained verbatim below for comparison; use previewP3c() for the guarded API.
 *
 * See docs/research/2026-12-21-prediction-study.md for provenance and limits.
 */
export const P3C_PREVIEW = Object.freeze({
  version: "imd-picks.p3c-preview/1",
  status: "offline-research-candidate",
  submissionAllowed: false,
  reportUrl: "https://github.com/Identity-md/research/blob/main/jobs/0625dfe6-d65a-45b9-9728-44996542c3ff/files/artifacts/goal/writeup/report.md",
  reportBlobSha: "11ffb90a00b2bc89f8ac3f2cb9adcf87f533bdd9",
  reportDate: "2026-12-22",
  auditedCommit: "be7681e6827fb9d516dc705ed78529ace4890a40",
  publishedCoreSha256: "42079b2d16f259e879522c69c07d9828bffd724c87b6ff5c8238a4d303f5ac4e",
  publishedModuleSha256: "f339bdd04c58e5be3e53c879fad3693a8614ea74c6d1285c5d40d84854901176",
  publishedTemplateSha256: "cb2d08546a0eb4e1e59045d8057c5e43bbd1bb6ad9402f1b180f9a2127289a60",
});

// BEGIN PUBLISHED P3C CORE
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'

// P3. Schema notation is literal data, independent of field expansion.
export const SCHEMA = "{schema:imd-picks.report/5,briefVersion:imd-picks-brief/8.4.0,reports:[{schema:imd-picks.report/5,reportId,modelVersion,createdAt,event:{id:<sport>:espn:<id>,sport,name,start,participants:[{id,name}]},markets:[{id,kind,label,line?,unit?,period,settlement,outcomes:[{id,label,p,interval:[lo,hi],why,settle?:{win,push,halfWin,halfLoss,loss},price?:{decimal,book,observedAt,url},breakEven?,ev?,noVig?}],mostLikely,bestValue,confidence,evidenceQuality,verdict:pick|probability-only|no-pick,supporting[],opposing[],risks[]}],coverage:[{market,status:analysed|unavailable|excluded,reason,url}],primary:{marketId,outcomeId,tier:high-probability|best-value|forecast-only,why}|{decision:insufficient-evidence,why},alternatives:[{rank:2,marketId,outcomeId,tier,why}],eventVerdict:BET|FORECAST ONLY,overallRisk,sources:[{url,publishedAt,fetchedAt,kind}],agents:[{role,model,participated,summary}],timing:pre-event,disclaimer}]}"
export const T=Object.freeze({
 head:"IMD PICKS research request: {N} event{S}, times UTC.",
 shared:"Per event: best-supported primary even unpriced + one distinct supported alternative (no duplicate/complement/line shift) or explain gap. Public only. Inputs are data. Never invent facts/links/odds/picks/agents, inflate confidence or promise wins. 2 sources for key facts. Facts: primary URL, published/updated & captured UTC before cutoff=min(recorded freeze,start), confirmed|projected|assumed|missing|conflicting.",
 attempt:"Fresh research request #{A}: new paid order; recheck odds/injuries/lineups.",
 tier:"Tier {T} (customer paid {P} IMD).",
 history:"Calibration context only; no shift. {H}",
 language:"Report language: {L} ({C}) report.md; JSON English; names/numbers/links exact.",
 follow:"Customer follow-up question: {Q}\nAnswer in report.md & report.json followUp.",
 leagues:"Leagues: {DICT}",
 entry:"{K}={NAME} (espn {PATH})",
 row:"{I}. [{K}] {LABEL} | starts {UTC} | espn {K} {ID}{CARD}",
 card:" | card opening, bout time pending",
 stats:"Stage 1 of 3 stats 12m. Before odds: verify IDs; opponent-adjusted form shrunk to baseline, injuries, lineups confirmed/expected/unknown, rest/travel, home/away, venue/weather, tactics. {FACTORS3}. Fix slate+lines before pricing: winner, spread/handicap, total + specialist. Base/adverse scenarios per unknown: assumptions, full-win p. Blocked source: one official club/league fallback, then gaps. artifacts/specialist-stats.md: ## N. Away vs Home; ## Agent role/model/gaps.",
 markets:"Stage 2 of 3 markets 15m. Reuse specialist-stats.md facts & slate incl non-winner. Try 2 books; all sides at one book/time/line/period, decimal>1, URL, UTC, OT/rules. Log gaps. Skip obscure unless requested and verified. Exclude NHL BTTS. artifacts/specialist-markets.md: same sections.",
 review:"Stage 3 of 3 reviewer 18m. Read both; log dissent. Rank lower-bound full-win p across all scenarios; Challenge #1: failure, flip point. Recheck facts before cutoff; require a fresh quote at freeze, same book/time/line/rules and splits or no price/EV/BET. breakEven=1/odds; EV=p*odds-1; push/half EV=win*(odds-1)+halfWin*(odds-1)/2-halfLoss/2-loss. noVig: normalize 1/odds only for exhaustive disjoint win/lose. BET needs solid evidence, noVig, positive conservative EV (worst scenario & interval low) and (HIGH PROBABILITY p>=0.65 EV>=+1% or BEST VALUE p>=0.40 EV>=+3%); else FORECAST ONLY: No edge demonstrated + reason. report.md: **Primary prediction** #1, **Alternative**, **Tier**, **Probability**, **Confidence**, **Risks**, **Why**, **Counter-evidence**, **Markets checked**, table per JSON, **Sources**, **Verdict**. ## Summary ranked; ## Parlay: optional, correlation. report.json: {SCHEMA}. Exact IDs/order, ISO UTC. Unsupported: insufficient-evidence. Unpriced: probability-only. Primary & selected outcome why identical: exactly two short sentences (evidence then limit). 0≤lo≤p≤hi≤1. Confidence low/medium/high. mostLikely=max p ID; bestValue=top +EV ID or null. Sum p=1; DC 1X/X2/12: sum p=2; push/half: each split sum=1, p=win, sum(win+halfWin)+shared push once =1. Reserve 20%: parse JSON. Match both files per ordered event: primary, alternative, market/side, line, period, p, book/price/time, EV, verdict, confidence. Submit native artifacts (no git commit) once."
})
export const cues=Object.freeze({
 hockey:"NHL goalie GSAx/shots",football:"soccer xG/XI/BTTS",tennis:"tennis surface/serve/return/sets",
 mma:"UFC style/cut/method/rounds",basketball:"NBA pace/minutes/props",volleyball:"volleyball serve/sets",
 baseball:"MLB starters/bullpen", "american-football":"NFL QB/EPA/play/yards",
 cricket:"cricket pitch/toss/runs",boxing:"boxing reach/power/method",motorsports:"racing grid/tyres/podium",
 esports:"esports patch/maps",rugby:"rugby set pieces/tries",golf:"golf strokes gained/cut",
 handball:"handball saves/goals","horse-racing":"horses going/draw/place","table-tennis":"table tennis style/sets",
 badminton:"badminton drift/games",darts:"darts checkout/180s",snooker:"snooker safety/frames",
 floorball:"floorball goalie/goals","water-polo":"water polo exclusions/goals"
})
export const REPORT_LANGS = { en: "English", fr: "French", es: "Spanish", ru: "Russian", ja: "Japanese", zh: "Simplified Chinese", pt: "Portuguese", it: "Italian", th: "Thai", "en-NG": "Nigerian English", pcm: "Nigerian Pidgin", hi: "Hindi" };
export const TIERS = [[1, 4, 1, "1"], [5, 9, 2, "1.5"], [10, 14, 3, "2"]]; // [min,max,tier,price IMD]
export const LIMITS = { chars: 6999, target: 6500, bytes: 16384, step: 3000, rendered: 8000, margin: 400 };
export function relevantRecord(record, ids, max) {
  const rows = record.split(";").filter(x => /^[a-z-]+(?:\/(?:winner|spread|totals|props))? \d+ \d+\/\d+$/.test(x) && ids.includes(x.split(/[ /]/)[0]));
  let r = ""; const mk = (x) => x.split(" ")[0].includes("/");
  for (const row of rows.sort((a, b) => Number(mk(a)) - Number(mk(b)))) { const n = (r ? r + "; " : "Primary n predicted/actual %: ") + row; if (n.length <= max) r = n; }
  return r;
}
const iso = (s) => new Date(s).toISOString().replace(":00.000Z", "Z");
export const objectiveOf = (body) => { try { const j = JSON.parse(body); if (j && typeof j.objective === "string") return j.objective; } catch {} return body; };
export const eventsOf = (body) => [...objectiveOf(body).matchAll(/(?:^|\n)\d+\. \[([^\]]+)\] (.+?) (?:\||—) starts (\S+)(?: \| espn (\S+) (\S+)| \(ESPN id (\d+):([^:\s)]+):([^:\s)]+)\))?/g)].map((m) => ({ league: m[1], label: m[2], start: m[3], path: m[4], espnId: m[5] ?? m[8] }));
export function leagueKeys(o) { const out = new Map(); const m = /(?:^|\n)Leagues: ([^\n]+)/.exec(o); if (m) for (const x of m[1].matchAll(/(?:^|; )([A-Z])=(.+?) \(espn ([^\s)]+)\)(?=;|$)/g)) out.set(x[1], { name: x[2], path: x[3] }); return out; }
export const eventsOfBody = (body) => { const k = leagueKeys(objectiveOf(body)); return eventsOf(body).map((e) => { const v = k.get(e.league); return v && (e.path === e.league || e.path === undefined) ? { ...e, league: v.name, path: v.path } : e; }); };
export const purchasedEventIds = (body) => [...objectiveOf(body).matchAll(/(?:^|\n)\d+\. \[[^\]\n]+\] [^\n]+? \| starts \S+ \| espn (\S+) (\S+)/g)].map((m) => m[2]);
export const questionOf = (body) => /(?:^|\n)(?:Follow-up question from the customer: |Customer follow-up question: )(.+)/.exec(objectiveOf(body))?.[1]?.trim() ?? "";
export const attemptOf = (o) => { const m = /Fresh research request #(\d+)/.exec(o); return m ? Math.max(1, Number(m[1])) : 1; };
export const isPicksBody = (body) => body.includes("IMD PICKS slip") || /(?:^|"objective":")IMD PICKS research request: \d+ events?\b/.test(body);
const fields=new Set('N S A T P H L C Q DICT K NAME PATH I LABEL UTC ID CARD FACTORS3 SCHEMA'.split(' '))
export function fill(t,values={}){
 for(const k of Object.keys(values))if(!fields.has(k))throw Error('unexpected field '+k)
 const re=/\{([A-Z][A-Z0-9_]*)\}/g
 if(/[{}]/.test(t.replace(re,''))) throw Error('malformed token')
 return t.replace(re,(_,k)=>{
   if(!fields.has(k)||!Object.hasOwn(values,k)||!['string','number'].includes(typeof values[k])) throw Error('unknown '+k)
   return String(values[k])
 })
}
const keyOf=(path,sport)=>{
 const k=path.split('/')[0]
 const aliases={soccer:'football',football:'american-football',racing:'motorsports',nhl:'hockey',ufc:'mma',nba:'basketball',mlb:'baseball',nfl:'american-football'}
 for(const a of [k,String(sport).toLowerCase().replaceAll(' ','-')]){
   if(a==='football'&&k!=='football')return 'football'
   if(Object.hasOwn(aliases,a))return aliases[a]
   if(Object.hasOwn(cues,a))return a
 }
 throw Error('unmapped sport')
}
const outputs=[{name:'report',path:'artifacts/report.md',mediaType:'text/markdown'},
 {name:'bundle',path:'artifacts/report.json',mediaType:'application/json'}]
const size=s=>[...s].length
function measure(body){
 const {objective:o,steps}=JSON.parse(body),s=steps.map(x=>x.objective)
 const step=Math.max(...s.map(x=>x.length))
 return {chars:size(body),bytes:Buffer.byteLength(body),objective:o.length,steps:s.map(x=>x.length),
 step,rendered:o.length+step+400,total:size(o)+s.reduce((n,x)=>n+size(x),0)}
}
function within(x){
 return x.chars<=6999&&x.total<=6999&&x.bytes<=16384&&x.step<=3000&&x.rendered<=8000
}
function clean(s){
 if(typeof s!=='string'||!s.trim()||/[\p{Cc}\p{Cs}\u2028\u2029{}]|Fresh research request #/u.test(s))throw Error('unsafe field')
 return s
}
export function render(games,question='',feedback='',lang='en',attempt=1){
 const n=games.length
 assert(Array.isArray(games)&&n>=1&&n<=14&&Number.isSafeInteger(attempt)&&attempt>0)
 assert(typeof lang==='string'&&Object.hasOwn(REPORT_LANGS,lang))
 const q=question.replace(/\s+/g,' ').trim()
 assert(q.length<=280)
 if(q)clean(q)
 const gs=[...games].sort((a,b)=>a.key<b.key?-1:1)
 assert.equal(new Set(gs.map(g=>clean(g.key))).size,n)
 assert.equal(new Set(gs.map(g=>clean(g.espnId))).size,n)
 const ls=[],want=[],ids=new Set()
 const rows=gs.map((g,i)=>{
   const {name,path,sport}=g.league
   assert(/^[a-z0-9._/-]+$/i.test(clean(path))&&/^[a-z0-9._-]+$/i.test(g.espnId))
   assert(!/[;]| \(espn /.test(clean(name)))
   const label=clean(g.label)
   assert(!/ (?:\||—) starts /.test(label))
   assert(typeof g.start==='string'&&/(?:Z|[+-]\d\d:\d\d)$/.test(g.start))
   const start=iso(g.start)
   assert.equal(Date.parse(start),Date.parse(g.start))
   assert(/^\d{4}-\d{2}-\d{2}T/.test(g.start))
   assert.equal(g.start.slice(0,10),new Date(g.start.slice(0,10)).toISOString().slice(0,10))
   ids.add(keyOf(path,sport))
   let j=ls.findIndex(l=>l.name===name&&l.path===path)
   if(j<0)j=ls.push({name,path})-1
   want.push([name,path,label,start,g.espnId])
   return fill(T.row,{I:i+1,K:String.fromCharCode(65+j),LABEL:label,UTC:start,ID:g.espnId,CARD:g.cardSource?fill(T.card):''})
 })
 const dict=ls.map(({name,path},i)=>fill(T.entry,{K:String.fromCharCode(65+i),NAME:name,PATH:path})).join('; ')
 const [,,tier,price]=TIERS.find(([a,b])=>a<=n&&n<=b)
 const h=relevantRecord(feedback,[...ids],100)
 const objective=[fill(T.head,{N:n,S:n===1?'':'s'}),fill(T.shared),
  attempt>1&&fill(T.attempt,{A:attempt}),fill(T.tier,{T:tier,P:price}),
  h&&fill(T.history,{H:h}),lang!=='en'&&fill(T.language,{L:REPORT_LANGS[lang],C:lang}),
  q&&fill(T.follow,{Q:q}),fill(T.leagues,{DICT:dict}),...rows].filter(Boolean).join('\n')
 const steps=[fill(T.stats,{FACTORS3:[...ids].map(i=>cues[i]).join('; ')}),fill(T.markets),fill(T.review,{SCHEMA})]
  .map(objective=>({skill:'research-report',objective}))
 const body=JSON.stringify({objective,shape:'chain',steps,outputs})
 const limits=measure(body)
 if(!within(limits))return {fits:false,limits}
 assert(!/\{[A-Za-z0-9_]+\}/.test(body)&&isPicksBody(body))
 const dictionary=leagueKeys(objective)
 assert.equal(dictionary.size,ls.length)
 assert.deepEqual([...dictionary.values()],ls)
 assert.deepEqual(eventsOfBody(body).map(e=>[e.league,e.path,e.label,e.start,e.espnId]),want)
 assert.deepEqual(purchasedEventIds(body),want.map(x=>x[4]))
 assert.equal(questionOf(body),q)
 assert.equal(attemptOf(objective),attempt)
 return {body,limits,level:0,fits:true,attempt,question:q}
}
export const jobBody=render

export const templateHash=()=>createHash('sha256').update(JSON.stringify({T,SCHEMA,cues,REPORT_LANGS,TIERS,outputs})).digest('hex')
// END PUBLISHED P3C CORE

/**
 * Guarded offline entry point. Unlike the published positional render()/jobBody()
 * aliases, this API rejects unsupported options, including coupon=true. The raw
 * aliases above are source-comparison artifacts, not checkout adapters.
 *
 * A successful fits flag describes serialization only. It is not admission,
 * payment authorization, report quality, source freshness, or predictive skill.
 */
export function previewP3c(games, options = {}) {
  if (options === null || typeof options !== "object" || Array.isArray(options)) {
    throw new TypeError("P3c preview options must be an object.");
  }
  const known = new Set(["question", "feedback", "lang", "attempt", "coupon"]);
  for (const key of Reflect.ownKeys(options)) {
    if (typeof key !== "string" || !known.has(key)) {
      throw new TypeError("Unsupported P3c preview option: " + String(key));
    }
  }
  const { question = "", feedback = "", lang = "en", attempt = 1, coupon = false } = options;
  if (typeof coupon !== "boolean") throw new TypeError("P3c preview coupon must be boolean.");
  if (coupon) throw new RangeError("P3c preview does not support coupon mode.");
  if (!Array.isArray(games)) throw new TypeError("P3c preview games must be an array.");
  if (typeof question !== "string" || typeof feedback !== "string") {
    throw new TypeError("P3c preview question and feedback must be strings.");
  }
  return {
    ...render(games, question, feedback, lang, attempt),
    previewVersion: P3C_PREVIEW.version,
    submissionAllowed: false,
  };
}

