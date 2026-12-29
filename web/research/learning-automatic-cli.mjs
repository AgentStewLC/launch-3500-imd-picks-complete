// Run only on an owner-controlled private host, never GitHub Actions or the web app.
import {readFile,lstat,realpath,mkdir} from "node:fs/promises";
import {resolve,relative,dirname} from "node:path";
import {openDb} from "../server/knowledge/store.ts";
import {collectPass,collectOfficialEvidence,d1Reader,evaluationPass,prospectivePass,initPrivateDb} from "./learning-automatic.mjs";
const fail=()=>{throw Error("Invalid private runner configuration");};
process.umask(0o077);
async function privateFile(base,name,optional=false){
  const p=resolve(base,name);
  if(dirname(p)!==base)fail();
  try{
    const s=await lstat(p);
    if(!s.isFile()||s.isSymbolicLink()||(s.mode&0o077)!==0||s.size>2*1024*1024||await realpath(p)!==p)fail();
    return JSON.parse(await readFile(p,"utf8"));
  }catch(e){if(optional&&e.code==="ENOENT")return null;throw e;}
}
try{
  const args=process.argv.slice(2);
  if(args.length!==2||args[0]!=="--private-dir")fail();
  const dir=resolve(args[1]);
  // Never persist customer data inside the checkout.
  const repo=resolve(new URL("../../",import.meta.url).pathname);
  const rel=relative(repo,dir);
  if(rel!== ".."&&!rel.startsWith("../"))fail();
  await mkdir(dir,{recursive:true,mode:0o700});
  const d=await lstat(dir);
  if(!d.isDirectory()||d.isSymbolicLink()||(d.mode&0o077)!==0||await realpath(dir)!==dir)fail();
  const scope=await privateFile(dir,"scope.json");
  const file=resolve(dir,"learning.sqlite");
  try{const s=await lstat(file);if(!s.isFile()||s.isSymbolicLink()||(s.mode&0o077)!==0)fail();}catch(e){if(e.code!=="ENOENT")throw e;}
  const db=openDb(file);
  try{
    initPrivateDb(db);
    const result=await collectPass(db,d1Reader({account:process.env.LEARNING_D1_ACCOUNT,database:process.env.LEARNING_D1_DATABASE,token:process.env.LEARNING_D1_READ_TOKEN}),scope);
    const sources=await privateFile(dir,"result-sources.json",true);
    const official= sources?await collectOfficialEvidence(db,sources):null;
    const plan=await privateFile(dir,"evaluation.json",true);
    const holdout=await privateFile(dir,"holdout.json",true),trust=await privateFile(dir,"independent-trust.json",true);
    // Private metrics stored only in SQLite; no request identifiers, scores, report bytes or secrets in stdout.
    const evaluation=plan?await evaluationPass(db,plan):null;
    const prospective=holdout&&trust?prospectivePass(holdout,trust):null;
    db.prepare("INSERT INTO automatic_runs(at,summary) VALUES (?,?)").run(Date.now(),JSON.stringify({collection:result,official,evaluation,prospective}));
    console.log(JSON.stringify({status:"completed",collection:result,official,evaluationConfigured:!!plan,prospectiveConfigured:!!(holdout&&trust),productionEnabled:false}));
  }finally{db.close();}
}catch{console.error("Private automatic learning pass withheld: configuration, archive, evidence or evaluation unavailable.");process.exitCode=1;}
