// Usage: node market-data-cli.mjs metadata kalshi TICKER
//        node market-data-cli.mjs metadata polymarket EVENT-SLUG
//        node market-data-cli.mjs evaluate DATASET.json
import { readFile } from "node:fs/promises";
import { compareHistorical, readMetadata } from "./market-data-preview.mjs";
const [command, value, id, ...extra] = process.argv.slice(2);
try {
  if (extra.length) throw Error("Unexpected arguments");
  const result = command === "metadata" && value && id
    ? await readMetadata(value,id)
    : command === "evaluate" && value && id === undefined
      ? compareHistorical(JSON.parse(await readFile(value,"utf8")))
      : (()=>{throw Error("Use metadata PROVIDER ID or evaluate DATASET.json")})();
  console.log(JSON.stringify(result,null,2));
} catch (error) {
  console.error("Research preview withheld:", error.message);
  process.exitCode=1;
}
