// Run in a private authorized research environment; never put private records in Git.
import {readFile,writeFile} from "node:fs/promises";
import {sealForecast,witnessRequest,evaluateLedger} from "./learning-ledger.mjs";
const read=async path=>JSON.parse(await readFile(path,"utf8"));
const [cmd,a,b,...rest]=process.argv.slice(2);
try{
  if(rest.length)throw Error("Unexpected arguments");
  if(cmd==="seal"&&a&&b){
    const s=sealForecast(await read(a));
    await writeFile(b,JSON.stringify(s,null,2)+"\n",{flag:"wx",mode:0o600});
    console.log(JSON.stringify(witnessRequest(s),null,2));
  }else if(cmd==="commitment"&&a&&!b)console.log(JSON.stringify(witnessRequest(await read(a)),null,2));
  else if(cmd==="evaluate"&&a&&b)console.log(JSON.stringify(evaluateLedger(await read(a),await read(b)),null,2));
  else throw Error("Use seal FORECAST.json NEW-PRIVATE-SEAL.json | commitment PRIVATE-SEAL.json | evaluate BUNDLE.json PINNED-WITNESS.json");
}catch(e){console.error("Learning ledger withheld:",e.message);process.exitCode=1;}
