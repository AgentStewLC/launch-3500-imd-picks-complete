import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { decodeFunctionData, parseAbi, parseEther, zeroAddress } from "viem";

const dir = mkdtempSync(join(tmpdir(), "imd-uniswap-test-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const outfile = join(dir, "uniswap.mjs");
await build({ entryPoints: ["src/engine/uniswapOrder.ts"], outfile, bundle: true, platform: "node", format: "esm", logLevel: "silent", define: { "import.meta.env": "{}" } });
const { directQuote, directOrderCalls } = await import(pathToFileURL(outfile));
const wallet = "0x0000000000000000000000000000000000000011";
const reader = { getBlock: async () => ({ number: 123n, timestamp: 1000n }), simulateContract: async ({ args, blockNumber }) => {
  assert.equal(blockNumber, 123n);
  const route = args[0].path;
  assert.equal(route.at(-1).intermediateCurrency, zeroAddress);
  assert.equal(route.at(-1).fee, 10000);
  if (route[0].fee === 100) throw Error("No liquidity");
  return { result: [route[0].fee === 3000 ? 1205n : 1121n, 1n] };
} };
for (const symbol of ["ETH", "USDC", "USDT"]) {
  test(`${symbol} converts only the shortfall and authorizes the exact tier`, async () => {
    const missing = parseEther("1.25");
    const quote = await directQuote(reader, symbol, missing);
    assert.equal(quote.amountOut, missing);
    assert.equal(quote.maxInput, 1127n);
    assert.equal(quote.expires, 1120n);
    if (symbol !== "ETH") assert.equal(quote.path[0].fee, 500);
    const calls = directOrderCalls(quote, wallet, { selectionId: "selection", events: 9, body: '{"test":true}' });
    assert.equal(calls.length, symbol === "ETH" ? 3 : 4);
    assert.equal(calls.at(-3).value, symbol === "ETH" ? 1127n : 0n);
    if (symbol !== "ETH") {
      const transfer = decodeFunctionData({ abi: parseAbi(["function transfer(address,uint256)"]), data: calls[0].data });
      assert.equal(transfer.args[0].toLowerCase(), calls[1].to.toLowerCase());
      assert.equal(transfer.args[1], 1127n);
    }
    const approval = decodeFunctionData({ abi: parseAbi(["function approve(address,uint256)"]), data: calls.at(-2).data });
    assert.equal(approval.args[0].toLowerCase(), calls.at(-1).to.toLowerCase());
    assert.equal(approval.args[1], parseEther("1.5"));
    const buy = decodeFunctionData({ abi: parseAbi(["function buy(bytes32,uint8,uint256,bytes)"]), data: calls.at(-1).data });
    assert.equal(buy.args[1], 9);
    assert.equal(buy.args[2], parseEther("1.5"));
  });
}
test("unavailable routes or an unsupported currency cannot produce an executable quote", async () => {
  await assert.rejects(directQuote(reader, "BTC", 1n));
  await assert.rejects(directQuote(reader, "ETH", 0n));
  await assert.rejects(directQuote({ ...reader, simulateContract: async () => { throw Error("No route"); } }, "USDT", 10n));
});

test("the direct checkout rollout uses the Pages country and never caches across visitors", async () => {
  const { default: edge } = await import("../public/_worker.js");
  const check = async (country, method = "GET") => {
    const req = new Request("https://imdpicks.com/api/checkout/direct-uniswap", { method, headers: { "CF-IPCountry": "CA" } });
    Object.defineProperty(req, "cf", { value: { country } });
    const response = await edge.fetch(req, {});
    assert.match(response.headers.get("cache-control"), /no-store/);
    return [response.status, (await response.json()).available];
  };
  assert.deepEqual(await check("CA"), [200, true]);
  assert.deepEqual(await check("US"), [200, false]);
  assert.deepEqual(await check(undefined), [200, false]);
  assert.deepEqual(await check("CA", "POST"), [405, false]);
});

