// Run source-level tests on the same bundled TypeScript resolution as the app,
// including on Node 20, which does not natively import TypeScript modules.
import { after } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const dir = mkdtempSync(join(tmpdir(), "imd-source-tests-"));
after(() => rmSync(dir, { recursive: true, force: true }));
let nextModule = 0;
export async function loadTs(entry) {
  const outfile = join(dir, `module-${nextModule++}.mjs`);
  await build({ entryPoints: [entry], outfile, bundle: true, platform: "node", target: "node20", format: "esm", logLevel: "silent", define: { "import.meta.env": "{}" } });
  return import(pathToFileURL(outfile).href);
}
