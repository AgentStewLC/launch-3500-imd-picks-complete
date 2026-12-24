// Explicit one-off read / offline audit. Cannot send transactions or call production.
import { readFile,writeFile } from "node:fs/promises";
import { captureArchive,auditArchive } from "./market-history-archive.mjs";
const [command,input,output,...extra]=process.argv.slice(2);
try {
  if(!input || extra.length) throw Error("Use capture REQUEST.json NEW-EVIDENCE.json or audit EVIDENCE.json");
  const data=JSON.parse(await readFile(input,"utf8"));
  if(command==="capture" && output) {
    const capture=await captureArchive(data);
    await writeFile(output,JSON.stringify(capture,null,2)+"\n",{flag:"wx",mode:0o600});
    // Do not dump raw captures in logs.
    console.log(JSON.stringify(auditArchive(capture),null,2));
  } else if(command==="audit" && !output) console.log(JSON.stringify(auditArchive(data),null,2));
  else throw Error("Use capture REQUEST.json NEW-EVIDENCE.json or audit EVIDENCE.json");
} catch(error) {
  console.error("Archive withheld:",error.message);
  process.exitCode=1;
}
