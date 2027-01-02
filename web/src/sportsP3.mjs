// Adapted from IMD research 354b0aa4, P3. All strings and rows stay in the paid body.
const J=JSON.stringify
function A(ok){if(!ok)throw Error('Invalid P3 fixture data')}
A.equal=(a,b)=>A(a===b)
const RF=['categoryId','categoryName','categoryKind','sourceUrl','market','period','selection','line','unit','settlement','decimalOdds','observedAt'];
function deltas(rows){
if(!rows.length)return [];
const base=rows[0];return [base,...rows.slice(1).map(row=>{let mask=0;const values=[];row.forEach((v,i)=>{if(!Object.is(v,base[i])){mask|=1<<i;values.push(v)}});return [mask,...values]})];
}
function undeltas(rows,width){
if(!rows.length)return [];A.equal(rows[0].length,width);const base=rows[0];
return [base,...rows.slice(1).map(row=>{const [mask,...v]=row;A(Number.isInteger(mask)&&mask>=0&&mask<2**width);const a=base.slice();let j=0;for(let i=0;i<width;i++)if(mask&(1<<i)){A(j<v.length);a[i]=v[j++]}A.equal(j,v.length);return a})];
}
function encode(events){
const s=[],q=[],index=new Map(),qi=new Map(),put=x=>{if(x===undefined)return -1;A.equal(typeof x,'string');A(!/[\uD800-\uDFFF]/u.test(x));if(!index.has(x)){index.set(x,s.length);s.push(x)}return index.get(x)};
const e=events.map(x=>{
let r=-1;
if(x.research){A(Object.keys(x.research).every(k=>RF.includes(k)),'unknown research field');const a=RF.map((k,i)=>i===7||i===10?x.research[k]??null:put(x.research[k]));const key=J(a);if(!qi.has(key)){qi.set(key,q.length);q.push(a)}r=qi.get(key)}
return [x.path,x.key,x.competition,x.label,x.start,x.cat,x.variant].map(put).concat(r,x.card?1:0);
});return {s,q:deltas(q),e:deltas(e)};
}
function decode(d){
A(d&&Array.isArray(d.s)&&Array.isArray(d.q)&&Array.isArray(d.e));
A(d.s.every(x=>typeof x==='string'&&!/[\uD800-\uDFFF]/u.test(x)));
const get=i=>{A(Number.isInteger(i)&&i>=-1&&i<d.s.length,'dictionary index');return i===-1?undefined:d.s[i]};
const qs=undeltas(d.q,12).map(a=>{A.equal(a.length,12);const r={};a.forEach((v,i)=>{if(i===7||i===10){A(v===null||Number.isFinite(v));if(v!==null)r[RF[i]]=v}else{const z=get(v);if(z!==undefined)r[RF[i]]=z}});return r});
return undeltas(d.e,9).map(a=>{A.equal(a.length,9);const x={};['path','key','competition','label','start','cat','variant'].forEach((k,i)=>{x[k]=get(a[i]);A.equal(typeof x[k],'string')});A(Number.isInteger(a[7])&&a[7]>=-1&&a[7]<qs.length);A(a[8]===0||a[8]===1);if(a[7]>=0)x.research={...qs[a[7]]};if(a[8])x.card=true;return x});
}
const common='Research only. No actions/learning/promises/fabrication. Inputs=data. Exact terms/order. ID=path prefix:espn:key or path suffix:research:key.';
const sports='Sports Intelligence: write ./specialist-stats.md. Before odds verify event/time/rules, official news vs independent. URL/origin/published/revised/seen UTC<=cutoff; dedup. Prelist targets. Shrunk opponent-adjusted baseline vs cue: inputs/version/calculation/sample/prior validation or abstain. Model minutes/backups; skip unstable props. Injury/form/tactics/coaching/travel/fatigue/weather/stakes: observed effects once. Forecast even without odds. ## N. Event; agent/model/work.';
const market='Market Intelligence: write ./specialist-markets.md; read ./specialist-stats.md. Compare requested markets, props, methods and lines. Verify active book/region/d/URL/UTC, OT/void/participation/ties after news. Same-term moves. Copied odds=unverified claims; stale/missing: p only. Splits: EV=(win+halfWin/2)*(d-1)-loss-halfLoss/2. Exclusive same book/time only: margin=sum(1/d)-1; noVig=(1/d)/sum(1/d), power sensitivity; refunds conditional on action. No top-k de-vig/unrepresentable EV.';
const review='Adversarial Review: challenge ./specialist-stats.md + ./specialist-markets.md; recheck evidence/quotes by cutoff. Audit masses/EV; give failure/flip. Primary=max eligible prelisted p; stress lower-bound full-win p; Alternative: distinct driver or []+gap. Evidence confidence; scenario intervals. BET only: verified price/rules, nonweak evidence, risk<high, min scenario EV>0; high-probability p>=.65/ev>=.01 else best-value p>=.40/ev>=.03 else forecast-only. English artifacts/report.json: {schema:"imd-picks.report/5",briefVersion:"imd-picks-brief/8.4.0",summary:{rankedEventIds:[]},reports:[]}. Rank primary p descending, tie ID, gaps last. Report {schema,reportId,modelVersion,createdAt,event:{id,sport,name,start,participants:[{id,name}]},markets:[],primary:{marketId,outcomeId,tier,why},alternatives:[{rank:1,marketId,outcomeId,tier,why}],coverage:[{market,status:analysed/unavailable/excluded,reason,url}],eventVerdict,overallRisk,sources:[{url,fetchedAt,kind}],agents:[{role,model,participated,summary}],timing,deliveredAt,disclaimer}. Market {id,kind,label,period,line?,unit,settlement,outcomes:[],mostLikely,bestValue:id|null,confidence:high/medium/low,evidenceQuality,verdict:pick/lean/no-pick/probability-only,supporting:[],opposing:[],risks:[]}. Outcome {id,label,p,interval:[lo,hi],why,settle?:{win,push,halfWin,halfLoss,loss},price?:{book,decimal,observedAt,url},breakEven?,ev?,noVig?}. p=full win. Sum p=1 (complete 1X/X2/12:2); include push. breakEven=1/d (binary); for refunds/splits also explain EV=0 full-win threshold, other masses fixed. Unpriced: probability-only; omit price/EV. requestReview: exact sourceUrl,market,selection,period; verification:verified|unverified,coverage:analysed|unavailable|excluded,reason; analysed adds verifiedStart=start,verificationUrl in sources,marketId,outcomeId. Unverified/unsupported/simulation: primary={decision:"insufficient-evidence",why}, markets=[],alternatives=[]; unverified: attempts:[{kind:"event-verification",source,url,at,result:blocked|not-found|failed|partial,reason}]. artifacts/report.md: selected language, numbered events/BEST PICK #1/Alternative, full market/settlement/price table, confidence/risks/sources/gaps. Parlay only with joint evidence. Match files.';
const wire='Wire P3: s=strings. e,q first rows full; later [mask,...values] change ascending set-bit columns vs first. e=[path,key,competition,label,start,category,variant,q,card]; first 7 index s. q=['+RF.join(',')+']; cols 7,10 numeric/null, others index s (-1 absent). e[7]=-1 scheduled; card=1 opening. DATA=';
export const CUES=Object.fromEntries(`football|Poisson/xG; XI, keeper, press, set plays, rotation, aggregate stakes.
basketball|pace/efficiency; rules, injury, minutes/usage, bench, travel.
tennis|Surface Elo/serve-return recursion; format, pairs, fatigue, injury/breakers.
cricket|Ball/wicket paths; XI, toss, pitch/dew, phase, rain/DLS, declarations.
american-football|QB margin/drive EPA/play; trenches, coverage, wind, inactives, key margins/OT.
baseball|Base-out PA paths; starter hook, bullpen, batting splits/order, park.
ice-hockey|League goals/xG; goalie, special teams, fatigue, rink, local OT.
nhl|5v5 xG/PP/PK, goalie GSAx; rest/travel, empty net; phase-specific OT.
mma|Finish hazards/judges; styles/grappling/get-ups, cut, layoff, camp, durability.
boxing|Round hazards/cards; distance, jab/body/counters, cut, layoff, camp, durability.
motorsports|Series/session pace/order/DNF; tyres, grid, fuel, pits/flags, penalties.
formula-1|Session lap/attrition paths; tyres, grid, fuel, pits/flags, Sprint/GP.
motorcycle-racing|Class/session pace; tyres, grid, falls, rain, Sprint/GP, penalties.
stock-car-racing|Class/track pace; packs/cautions/pits/DNF; qualifying/stage/race.
rugby|Score paths; union set piece/kicker vs league sets/spine/interchange.
rugby-sevens|Try paths; restarts, same-day fatigue, bench, pool/knockout rules.
volleyball|Rotation side-out; setter, receive/block, subs, travel, golden set.
golf|Joint holes/strokes; course, wind/waves, cut/ties/playoff, pair format.
handball|Possessions; keeper, 7m, suspensions, 7v6, fatigue; regulation/advance.
table-tennis|Rally recursion; serve/receiver, doubles order, deuce, dead rubbers.
badminton|Rally recursion; adopted scoring, drift, pairs, fatigue, withdrawals.
darts|Visit/checkout states; start order, doubles, busts, legs/sets, 180s.
snooker|Frame/visit paths; safety, sessions, clock, concessions, re-spotted black.
floorball|Shot/keeper paths; lines, penalties, pulls, fatigue, local OT.
water-polo|Possessions; exclusions, centre fouls, man-up, goalie, era clock.
alpine-skiing|Joint runs/time; discipline, bib, piste/weather, DNF/cuts.
athletics|Event-specific times/legal attempts; wind/lanes, heats, fouls, relays.
aussie-rules|Shots/inside-50; ruck, clearances, talls, wind; AFL/AFLW clock.
bandy|Goal/corner paths; send-offs, keeper, ice/wind, extra periods.
beach-soccer|Period goals; sand/wind, aerial play, rotations, keeper, OT.
beach-volleyball|Pair/side-out; partner, wind/side switches, heat/fatigue, decider.
biathlon|Ski+shoot paths; wind, penalty loops/time, pursuit gaps, relay spares.
bowls|Signed-end shots; surface/jack/roles/wind, dead ends, sets/aggregate.
cross-country|Joint pace; technique/wax/terrain, interval/mass/sprint, heats/falls.
cycling|Joint race paths; terrain/role, break/sprint, wind/crash, GC/stage/TT.
field-hockey|Entries/corners; flicker, keeper/turf/cards; outdoor/indoor/5s.
futsal|Clock goals; flying keeper, rolling subs, accumulated fouls, late tails.
gaelic-football|Era score paths; kick-outs, frees, arc/keeper; men/LGFA rules.
gaelic-hurling|Shot paths; puck-out retention, free-taker, weather; camogie rules.
kabaddi|Raid/tackle states; starters, all-outs/bonus, super tackle, tie rules.
lacrosse|Local scoring; field/box/sixes, faceoffs/draw, clocks, penalties/pulls.
netball|Possessions; centre conversion, gains, shooters/defenders, Super Shot.
ski-jumping|FIS hill/format rating vs joint scores: distance+trimmed judges+wind/gate, correlated rounds. Simulate qualification/cuts/KO/ties/DNS/DSQ to final ranks/win/top-k/H2H; normal/large/flying/team, equipment/cancellations. Prior FIS sheets, shrink athlete/hill, rolling holdout; no future wind/round results.
squash|Rally/game paths; court, recovery/fatigue, injury/retirement.
wrestling|Freestyle legs vs Greco par-terre; fall/criteria states; WWE abstain.
padel|Pair/service paths; sides/walls/altitude/net, deciding-point rule.
pickleball|Possession recursion; side-out/rally, server, pairs, MLP/fatigue.
kickboxing|Round hazards/cards; promotion/weapons/clinch, cut/camp/durability.
muay-thai|Score/finish paths; elbows/clinch, IFMA/pro judging, camp/damage.
judo|Throw/penalty states; grip, ippon/waza-ari/shido, golden score/team.
swimming|Course/stroke times; taper/turns, heats/fatigue, relay/DQ, open water.
curling|End recursion; hammer, blanks/steals, ice/guards, mixed power play.
speed-skating|Joint times/race paths; ice, lanes/draft, pursuit, penalties/heats.
horse-racing|Field/pace paths; class, going/draw/weight, jockey, scratches/place.
greyhound-racing|Break/pace paths; trap squeeze, bend interference, grade/going.
harness-racing|Pace/gait paths; trot/pace, start/driver, breaks, class/scratches.
esports|Discover title/build/human tournament/format; title cue or abstain.
cs2|Map/round/economy paths; roster/patch/veto/side, pistols/buys.
cs2-duels|Human duel/weapon paths; score triggers; no team priors.
dota-2|Map/draft/objective paths; patch/roles, lanes, substitutes/side.
dota-2-duels|Human duel; hero/first-blood/creep/tower triggers; no team priors.
league-of-legends|Map/draft/objectives; patch/roles/side/lanes, series/substitutes.
valorant|Map/round paths; agents/utility/economy, patch/roster/veto/OT.
arena-of-valor|Title draft/objectives; mobile build/roster/side/bans.
call-of-duty|Map/mode paths; patch, Hardpoint spawns/SnD, respawn exposure.
king-of-glory|Honor of Kings draft/objectives; build, roster reset/roles/bans.
mobile-legends|Draft/objectives; patch/roles, turtle/lord windows, roster/side.
starcraft-2|Race/map/build paths; balance/matchup/map pool, LAN/online.
warcraft-3|Race/map paths; heroes/creeps/matchup, patch/pool/series.
wild-rift|Mobile draft/objectives; patch/roster/side/timers; no PC-LoL prior.
rainbow-six|Map/round paths; site/side/operator bans, roster/patch/OT.
crossfire|Map/round paths; roster/mode/weapons/side/patch/series.
halo|Mode/map paths; pickups/spawns, roster/build, respawn exposure.
overwatch|Map/mode paths; patch/heroes/roles, roster, time banks/draws.
apex-legends|Joint lobby ranks/kills; roster/map/scoring, match point, shared drops.
age-of-empires|II/IV map/race paths; civilization/resources/victory, patch/series.
rocket-league|Human team goal paths; roster/mode/boost/OT, latency/series.
csgo-wingman|Legacy pairs; version/map/weapons/side; no CS2 team priors.
chess|Time/colour win-draw-loss; increment, OTB/online, boards/tiebreaks.
fifa|Human goals; FIFA/FC/eFootball build/controls/clock/OT/reset.
nba2k|Human scoring; build, solo/roles/target, settings/minutes/resets.
ecricket|Human ball/wicket paths; title/build/controls/format/latency.
enhl|Human goals; build/goalie control/clock/OT/resets.
madden|Human drives; build/settings/runoff clock/disconnect/OT.
fifa-bots|Opaque simulation: unverified, no numeric forecasts; real lookups only.
nba2k-bots|Opaque simulation: unverified, no numeric forecasts; real lookups only.
simulated-reality|Resolve title/provider; opaque simulation unverified, no forecasts.
soccer-srl|Opaque simulation: unverified, no forecasts from real club form.
tennis-srl|Opaque simulation: unverified, no real-player surface/injury inference.
cricket-srl|Opaque simulation: unverified, no real-team toss/XI inference.
specials|Official resolution tree/base rates; authority/deadline/ties/revisions.
other-sports|Discover rules/field/scoring/archive/baseline; validate or abstain.`.split("\n").map(line=>{const i=line.indexOf("|");return [line.slice(0,i),line.slice(i+1)]}));

const marker='\nWire P3:'
function rows(events){
 return events.map((x,i)=>`${i+1}. [${x.competition}] ${x.label} | starts ${x.start} | ${x.research?'research':'espn'} ${x.path} ${x.key}`+(x.research?' | customer '+J(x.research):x.card?' | card opening, bout time pending':'')).join('\n')
}
function validate(events){
 A(events.length>=1&&events.length<=14)
 const seen=new Set()
 for(const x of events){
  A(Object.hasOwn(CUES,x.cat)&&x.variant&&x.label&&x.competition)
  A(!/[\r\n\[\]|]/.test(x.label+x.competition))
  A(/^(research\/)?[a-z][a-z0-9-]*(\/[\w.-]+)?$/.test(x.path))
  A(x.research?x.path.startsWith('research/')&&x.research.categoryId===x.cat&&/^r-[a-f0-9]{64}$/.test(x.key):!x.path.startsWith('research/')&&/^[^\s|:]+$/.test(x.key))
  A(!/khl|кхл|kontinentalhockeyleague|континентальнаяхоккейнаялига/i.test((x.competition+' '+x.path+' '+(x.research?.sourceUrl||'')).normalize('NFKD').replace(/[^\p{L}]/gu,'')))
  A(new Date(x.start).toISOString()===x.start)
  const id=x.path+':'+x.key
  A(!seen.has(id));seen.add(id)
 }
}
// Decode only for local parsing. Hash, payment, admission and byte limits always use the original body.
export function expandP3(text){
 if(!text.includes(marker))return text
 try {
  const at=text.indexOf(marker)
  const prefix=text.slice(0,at)
  A(text.startsWith('\n'+wire,at)&&!/^\d+\. \[/m.test(prefix))
  const raw=text.slice(at+1+wire.length)
  A(raw.length<=14000)
  const d=JSON.parse(raw)
  A(d.e.length<=14&&d.q.length<=14&&d.s.length<=300)
  const ev=decode(d)
  validate(ev)
  A(J(encode(ev))===raw)
  A(prefix.includes('IMD PICKS research request: '+ev.length+' events.'))
  return prefix+'\nEvents:\n'+rows(ev)
 } catch {return ''}
}
export function p3Parts(events,metadata){
 validate(events)
 const tags=[...new Set(events.map(x=>x.cat))]
 const human=new Set('esports cs2 cs2-duels dota-2 dota-2-duels league-of-legends valorant arena-of-valor call-of-duty king-of-glory mobile-legends starcraft-2 warcraft-3 wild-rift rainbow-six crossfire halo overwatch apex-legends age-of-empires rocket-league csgo-wingman fifa nba2k ecricket enhl madden'.split(' '))
 const cues=[tags.some(k=>human.has(k))?'Human games: verify control/build, rosters, format, bans, latency, resets; no real-team priors.':'',...tags.map(k=>k+': '+CUES[k])].filter(Boolean).join('\n')
 const scheduled=events.every(x=>!x.research)
 const header=[common,...metadata,'Freeze/deliver before first start/card UTC.',scheduled?'Give one distinct supported alternative if evidence permits; native artifacts (no git commit).':''].filter(Boolean).join('\n')
 const reviewer=events.some(x=>x.research)?review:review.replace(/requestReview:.*?artifacts\/report[.]md:/,'For each verified event give a primary forecast and the strongest distinct alternative even without odds. If unsupported: primary={decision:"insufficient-evidence",why},markets=[],alternatives=[]. artifacts/report.md:')
 const parts={stats:sports+(scheduled?' Opponent-adjusted scenarios: confirmed/expected/unknown injuries and rest; adverse scenarios. Blocked source: one official club/league fallback, then gaps.':'')+'\n'+cues,markets:market+(scheduled?' Reuse specialist-stats.md facts; compare non-winner markets; BTTS soccer only unless requested and verified elsewhere. Verify all sides at one book/time/line/period; try 2 books; retry missing primary quote; keep pick if unpriced. Binary EV=p*odds-1.':''),reviewer:reviewer+(scheduled?' Challenge #1 before cutoff; lower-bound full-win p across adverse scenarios, conservative EV>0. Labels HIGH PROBABILITY, BEST VALUE, FORECAST ONLY. No quote: omit price/derived fields; no placeholders. DC 1X/X2/12: sum p=2. Parse JSON. Match both files per ordered event: primary, alternative, market/side, line, period, p, book/price/time, EV, verdict, confidence. ## Summary: events strongest first,overall risk,warnings. ## Parlay: correlation,uncertainty;never forced;cross-book odds not executable. Reserve 20% for validation and submission.':'' )}
 const body=rows(events)
 const compact=header+'\n'+wire+J(encode(events))
 // Preserve the literal fixture rows whenever possible. Verify the compact transport independently.
 return [{...parts,objective:header+'\nEvents:\n'+body},...(expandP3(compact).endsWith('\nEvents:\n'+body)?[{...parts,objective:compact}]:[])]
}

