import test from "node:test";
import assert from "node:assert/strict";
import { gasBudget, solQuote, readTransfer, transferKey, transferStatus } from "../src/engine/solanaBridge.ts";

const buyer = "0x0000000000000000000000000000000000000001";
const sender = "9WzDXwBbmkg8ZTbNdB6NUvC6B5fB4NBi1KtF8YbkaBrR";
const deposit = "yoSWdBCf1EvTxeg5qTbcpVx2sm4i8SrFDfS5ezxVr88";
const get = (cutoff = Date.now() + 3600000) => solQuote(buyer,sender,420n,200n,30n,220n,cutoff);
function quoted(req) {
  return { quote: { amountIn: "12000", minAmountOut: "420", depositAddress: deposit, deadline: req.deadline, timeEstimate: 30 }, quoteRequest: req };
}

test("SOL quotes bind both chains, accounts, amounts and the selection cutoff", async (t) => {
  let transform = v => v;
  t.mock.method(globalThis, "fetch", async (url, opt) => {
    assert.equal(url,"https://1click.chaindefuser.com/v0/quote");
    const req = JSON.parse(opt.body); assert.equal(req.amount,"420"); assert.equal(req.refundTo,sender);
    assert.equal(req.originAsset,"nep141:sol.omft.near"); assert.equal(req.destinationAsset,"nep141:eth.omft.near");
    return Response.json(transform(quoted(req)));
  });
  assert.equal((await get()).customer,buyer);
  for (const mutate of [v=>{v.quoteRequest.recipient="0x02";},v=>{v.quoteRequest.originAsset="other";},
    v=>{v.quoteRequest.refundTo=deposit;},v=>{v.quote.minAmountOut="419";},v=>{v.quote.depositMemo="extra";},
    v=>{v.quote.deadline="yesterday";},v=>{v.quote.amountIn="-4";}]) {
    transform = v => { mutate(v); return v; }; await assert.rejects(get());
  }
  transform = v=>v;
  await assert.rejects(get(Date.now()+90_000), /too little time/);
});
test("transfer recovery is scoped to customer and order and verifies the original bridge intent", async t => {
  const req = {recipient:buyer,refundTo:sender,originAsset:"nep141:sol.omft.near",destinationAsset:"nep141:eth.omft.near",amount:"420"};
  const r={customer:buyer,sender,selection:"order-1",deposit,eth:"420",lamports:"12000",amountIMD:"30",maxSwapWei:"200",signature:"1".repeat(88)};
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:k=>k===transferKey(buyer,"order-1")?JSON.stringify(r):null}});
  t.after(()=>delete globalThis.localStorage);
  assert.deepEqual(readTransfer(buyer,"order-1"),r);
  assert.equal(readTransfer(buyer,"order-2"),null);
  assert.equal(readTransfer("0x02","order-1"),null);
  t.mock.method(globalThis,"fetch",async()=>Response.json({quoteResponse:quoted(req),status:"SUCCESS"}));
  assert.equal(await transferStatus(r),"SUCCESS");
  await assert.rejects(transferStatus({...r,customer:"0x02"}));
  await assert.rejects(transferStatus({...r,eth:"900"}));
});
test("gas reserve covers longer report payloads and rejects invalid estimates",()=>{
  assert.ok(gasBudget(2n,6000)>gasBudget(2n,2000));
  assert.throws(()=>gasBudget(0n,6000)); assert.throws(()=>gasBudget(2n,20000));
});
