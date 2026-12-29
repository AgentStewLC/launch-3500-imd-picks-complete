// Permissioned local artifacts only. CLI never downloads a report or emits its content in logs.
import {readFile,writeFile,stat} from "node:fs/promises";
import {inspectDelivery} from "./learning-chain-evidence.mjs";
const read=async path=>{const s=await stat(path);if(s.size>2*1024*1024)throw Error("Private file too large");return readFile(path);};
const [requestPath,resultPath,reviewPath,outputPath,reportPath,...extra]=process.argv.slice(2);
try{
  if(!requestPath||!resultPath||!reviewPath||!outputPath||extra.length)throw Error("Use REQUEST.json RESULT.json REVIEW.json NEW-PRIVATE-EVIDENCE.json [REPORT.json]");
  const evidence=await inspectDelivery(JSON.parse(await read(requestPath)),await read(resultPath),reportPath?await read(reportPath):undefined,JSON.parse(await read(reviewPath)));
  await writeFile(outputPath,JSON.stringify(evidence,null,2)+"\n",{flag:"wx",mode:0o600});
  console.log(JSON.stringify({status:evidence.forecast.status,productionEnabled:false},null,2));
}catch(e){// Native parse/IO errors can include original private content or paths. Do not print them.
  console.error("Chain evidence withheld: input, RPC proof, or private output did not pass verification.");process.exitCode=1;}
