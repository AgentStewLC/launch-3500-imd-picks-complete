// Private local input only; no automatic manifest/artifact discovery.
import {readFile,stat} from "node:fs/promises";
import {resolve,dirname} from "node:path";
import {evaluateAuthorizedMarketCohort} from "./learning-market-audit.mjs";
const MAX=2*1024*1024;
async function bounded(path){
  const s=await stat(path);
  if(!s.isFile()||s.size<=0||s.size>MAX)throw Error("Invalid local file");
  const b=await readFile(path);
  if(b.length!==s.size||b.length>MAX)throw Error("Local file changed");
  return b;
}
const sameKeys=(v,fields)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join("|")===[...fields].sort().join("|");
try{
  const [name,...extra]=process.argv.slice(2);
  if(!name||extra.length)throw Error("Usage: node learning-market-audit-cli.mjs PRIVATE-BUNDLE.json");
  const path=resolve(name),base=dirname(path),plan=JSON.parse(await bounded(path));
  if(!sameKeys(plan,["mode","asOf","cohort","deliveries"])||!Array.isArray(plan.deliveries)||plan.deliveries.length>10)throw Error("Invalid local plan");
  const deliveries=[];
  for(const d of plan.deliveries){
    if(!sameKeys(d,["input","resultPath","reportPath","records"])||typeof d.resultPath!=="string"||!d.resultPath||!(d.reportPath===null||typeof d.reportPath==="string"&&d.reportPath))throw Error("Explicit local artifact paths required");
    // Relative paths resolve from the input plan. Caller authorizes exactly these local files.
    deliveries.push({input:d.input,rawResult:await bounded(resolve(base,d.resultPath)),rawReport:d.reportPath===null?undefined:await bounded(resolve(base,d.reportPath)),records:d.records});
  }
  const out=await evaluateAuthorizedMarketCohort({mode:plan.mode,asOf:plan.asOf,cohort:plan.cohort,deliveries});
  console.log(JSON.stringify(out,null,2));
}catch{
  // Avoid printing private filenames, request IDs, raw errors or customer data.
  console.error("Private market audit withheld: invalid local evidence, input or cohort.");process.exitCode=1;
}
