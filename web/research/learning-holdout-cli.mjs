import {readFile} from "node:fs/promises";
import {holdoutCommitment,evaluateHoldout} from "./learning-holdout.mjs";
const read=async p=>JSON.parse(await readFile(p,"utf8"));
const [cmd,a,b,...extra]=process.argv.slice(2);
try{
  if(extra.length)throw Error();
  if(cmd==="commitment"&&a&&!b)console.log(JSON.stringify(holdoutCommitment(await read(a)),null,2));
  else if(cmd==="evaluate"&&a&&b)console.log(JSON.stringify(evaluateHoldout(await read(a),await read(b)),null,2));
  else throw Error();
}catch{console.error("Holdout withheld: invalid input, proof, or arguments.");process.exitCode=1;}
