import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./helpers/load-ts.mjs";
const { nativeQuote, transferStatus } = await loadTs("src/engine/solanaBridge.ts");
const { ethOrigin, networks, fundingKey } = await loadTs("src/networks.ts");
const buyer = "0x00000000000000000000000000000000000000AA";
const deposit = "0x00000000000000000000000000000000000000BB";

for (const [source, id, asset] of [["base",8453,"nep141:base.omft.near"],["robinhood",4663,"nep141:hood.omft.near"]]) {
  test(source+" quotes and recovers only the exact route, wallet and funded amount", async t => {
    assert.equal(ethOrigin(id),source);
    assert.equal(networks[source].asset,asset);
    let req, q, mutate = () => {};
    t.mock.method(globalThis,"fetch",async (url,opt) => {
      if (!opt.body) return Response.json({quoteResponse:{quote:q,quoteRequest:req},status:"SUCCESS"});
      req = JSON.parse(opt.body);
      assert.equal(req.originAsset,asset); assert.equal(req.destinationAsset,"nep141:eth.omft.near");
      assert.equal(req.swapType,"EXACT_OUTPUT");
      req.recipient = req.recipient.toLowerCase(); req.refundTo = req.refundTo.toLowerCase();
      q = {amountIn:"1100",minAmountOut:req.amount,depositAddress:deposit,deadline:req.deadline,timeEstimate:35};
      mutate(req,q); return Response.json({quote:q,quoteRequest:req});
    });
    const get = ()=> nativeQuote(buyer,buyer,1000n,870n,10n**18n,130n,Date.now()+600000,source);
    const r = await get();
    assert.equal(await transferStatus(r,source),"SUCCESS");
    await assert.rejects(transferStatus(r,source==="base"?"robinhood":"base"));
    for (const fn of [(x)=>x.refundTo=deposit,(x)=>x.recipient=deposit,(x)=>x.originAsset="nep141:eth.omft.near",
      (_,q)=>q.minAmountOut="999",(_,q)=>q.depositAddress=buyer.toLowerCase(),(_,q)=>q.depositAddress="0x"+"0".repeat(40)]) {
      mutate=fn;await assert.rejects(get());
    }
  });
}
test("transfer recovery is isolated by customer and order",()=>{
  assert.equal(fundingKey(buyer,"one"),fundingKey(buyer.toLowerCase(),"one"));
  assert.notEqual(fundingKey(buyer,"one"),fundingKey(buyer,"two"));
  assert.equal(ethOrigin(46630),undefined);
});
