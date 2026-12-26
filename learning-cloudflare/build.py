from pathlib import Path
root=Path(__file__).resolve().parent
up=root/'upstream'
chain=(up/'chain.mjs').read_text()
ledger=(up/'ledger.mjs').read_text()
cal=(up/'cal.mjs').read_text()
# Retain the upstream exact identity, contract and chronology implementation in
# separate scopes; only the runtime-specific byte/crypto code is replaced.
chain_rules=chain[chain.index('const leaguePeriod='):chain.index('/** Real path:')]
chain_rules=chain_rules.replace('export ','')
chain_id=chain[chain.index('const id=v=>'):chain.index('function hashMatches')].replace('export ','')
# exact() plus the original event identities are included above.
ledger_defs=ledger[ledger.index('const VERSION='):ledger.index('function validateForecast')].replace('export ','')
ledger_defs=ledger_defs.replace('const digest=s=>createHash("sha256").update(s).digest("hex");','')
ledger_rules=ledger[ledger.index('function validateReviewedResult'):ledger.index('export function aggregateForecastMetrics')].replace('export ','')
prelude="""// IMD PICKS private Cloudflare Free Worker. No production binding nor paid calls.
// Derived from PR #61, commit 666de944da25f45f2e98c41ea9ea241efeba1f37.
const ForecastRules=(()=>{
const RULE="completed-full-game-winner-including-overtime-if-applicable";
const must=(c,m)=>{if(!c)throw Error(m);};
const eq=(a,b)=>typeof a==="string"&&typeof b==="string"&&a.toLowerCase()===b.toLowerCase();
const iso=v=>typeof v==="string"&&/^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,3})?Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,19)===v.slice(0,19)?Date.parse(v):NaN;
"""
# chain_id contains id(), reviewedEventId(), exact()
out=prelude+chain_id+chain_rules+"\nreturn {extractOriginalForecast,extractOriginalNFLForecast,extractReviewedScoreMarket,pushDistribution};\n})();\n"
out+="const ResultRules=(()=>{\n"+ledger_defs+ledger_rules+"\nreturn {gradeReviewedForecast,gradeReviewedNFLForecast,reviewedResultSourceKey};\n})();\n"
out+=cal.replace('export ','')+'\n'
out+=(root/'runner.mjs').read_text()
(root/'worker.mjs').write_text(out)
