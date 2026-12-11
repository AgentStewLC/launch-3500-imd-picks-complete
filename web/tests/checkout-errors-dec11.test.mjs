import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "imd-checkout-errors-"));
const out = path.join(tmp, "config.mjs");
await build({ entryPoints: ["src/config.ts"], bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "silent", define: { "import.meta.env": "{}" } });
const { errText } = await import(pathToFileURL(out).href);

test("explicit wallet rejection is recognized through nested provider errors", () => {
  for (const e of [
    { code: 4001, message: "Provider request failed" },
    { cause: { code: "4001" }, shortMessage: "Contract write failed" },
    { cause: { name: "UserRejectedRequestError" } },
    { code: "ACTION_REJECTED" },
    new Error("User denied transaction signature."),
    new Error("The transaction was rejected by the user."),
  ]) assert.equal(errText(e), "Request declined in the wallet.");
});

test("node rejection, nonce and insufficient-funds errors are not blamed on the customer", () => {
  for (const message of [
    "Transaction rejected by RPC provider: nonce too low.",
    "Transaction rejected: insufficient funds for gas * price + value.",
    "Access denied by RPC provider.",
    "Provider returned HTTP 4001 while reading the receipt.",
  ]) assert.equal(errText({ shortMessage: message, code: -32000 }), message);
});

test("receipt timeout and mined failure remain distinct and error causes cannot loop", () => {
  const pending = new Error("The payment was submitted. Its confirmation is not available yet.");
  pending.cause = pending;
  assert.equal(errText(pending), pending.message);
  assert.equal(errText(new Error("The payment reverted. No IMD was paid; Ethereum network fees still apply.")), "The payment reverted. No IMD was paid; Ethereum network fees still apply.");
  assert.equal(errText(new Error("First line\nPrivate provider detail")), "First line");
});
