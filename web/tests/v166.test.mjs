// V16.6 regression inputs with corrected diagnostics: an opaque response cannot establish CORS as the cause of an
// unreadable Worker answer. Payment stays closed either way. Run from web/: node --test tests/v166.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)); const dir = mkdtempSync(join(tmpdir(), "imd-v166-"));
const load = async (rel) => { const out = await build({ entryPoints: [join(here, rel)], bundle: true, format: "esm", platform: "node", write: false, logLevel: "error", define: { "import.meta.env": "{}" }, jsx: "automatic" }); const f = join(dir, rel.replace(/[^a-z0-9]/gi, "_") + ".mjs"); writeFileSync(f, out.outputFiles[0].text); return import(pathToFileURL(f).href); };
const { unreachableReason, parseCapacity, capacityOpen } = await load("../src/capacity.ts");
const { admissionCheck } = await load("../src/orders.ts");
const corsBlocked = async (_u, init) => { if (init?.mode === "no-cors") return new Response(null, { status: 200 }); throw new TypeError("Failed to fetch"); };
const down = async () => { throw new TypeError("Failed to fetch"); };

test("V16.6: an opaque no-cors answer is diagnosed as unreadable without claiming an origin refusal", async () => {
  assert.equal(await unreachableReason("https://w.example/capacity", corsBlocked), "worker-response-unreadable");
  assert.equal(await unreachableReason("https://w.example/capacity", down), "unreachable");
});
test("V16.6: the admission check names the unreadable answer and still refuses payment", async () => {
  const a = await admissionCheck('{"objective":"x"}', "https://w.example", corsBlocked);
  assert.equal(a.ok, false); assert.equal(a.unavailable, true); assert.match(a.reason, /responded, but its admission answer could not be read/);
  const b = await admissionCheck('{"objective":"x"}', "https://w.example", down);
  assert.equal(b.ok, false); assert.match(b.reason, /could not be reached/);
});
test("V16.6: the deployed pre-V16.4 capacity answer stays closed", () => {
  const c = parseCapacity({ accepting: false, reasons: ["payments-switched-off", "verifier-key-not-configured", "keeper-not-running"], queue: 0, maxOpen: 8, lastPassAt: null, verifierEth: null, escrow: "0xa1988b43DaFB75f25aDFaa6752BdC5d966038E98", chainId: 1 });
  assert.equal(capacityOpen(c), false); assert.ok(c.reasons.includes("worker-outdated"));
});
test("V16.6: customers pay only IMD; the Checkout's token is a compile-time constant and Fren Pet appears nowhere in the payment path", () => {
  const sol = readFileSync(join(here, "../../contracts/src/ImdPicksCheckout.sol"), "utf8");
  assert.match(sol, /IImdToken public constant IMD = IImdToken\(0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7\)/);
  assert.doesNotMatch(sol, /function set\w*\(/);
  for (const f of ["../src/config.ts", "../src/engine/checkout.ts", "../src/atomic.tsx", "../src/orders.ts", "../../contracts/src/ImdPicksCheckout.sol"])
    assert.doesNotMatch(readFileSync(join(here, f), "utf8"), /0xFF0C532FDB8Cd566Ae169C1CB157ff2Bdc83E105/i, f);
  assert.match(readFileSync(join(here, "../src/config.ts"), "utf8"), /export const IMD: Address = "0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7"/);
});
