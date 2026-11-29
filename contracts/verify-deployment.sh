#!/usr/bin/env bash
# Read-only verification of the deployed IMD PICKS contracts on Ethereum Mainnet (chain 1).
# Builds contracts/src with the launch configuration (solc 0.8.28, cancun, optimizer 200, bytecode_hash none),
# compares the runtime bytecode on chain with the build (immutable slots masked, then checked separately),
# reads every fixed constant, the constructor arguments (immutables), finds the deployment block by bisection
# and the deployment transaction from that block's receipts. Sends no transaction and needs no key.
#   contracts/verify-deployment.sh                 # uses https://ethereum-rpc.publicnode.com
#   ETH_RPC_URL=<rpc> contracts/verify-deployment.sh
# Bisection needs historical eth_getCode; set LOW_BLOCK to a block before the deployment that your RPC serves.
set -euo pipefail
cd "$(dirname "$0")"
RPC="${ETH_RPC_URL:-https://ethereum-rpc.publicnode.com}"
ESCROW=0xa1988b43dafb75f25adfaa6752bdc5d966038e98
RESERVE=0xc93f2cbc2e3c9ef3772af8a6160ef36422772584
VERIFIER=0x3322e6dd06ade8377f1f1bcb766f6133d7b64d69
IMD=0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7
INTAKE=0xa43e6F75ee006411F79Ac1C84120606C2330DE82
TREASURY=0x4e0fA57Bde726079356537E2F34d671E9F41ADbc
W1=0x83027AD9d0D5374335086c539dADD1db983441B0
W2=0xA02c46e76283677Ca4cB7cf152474477C0f40A88
BURN=0x000000000000000000000000000000000000dEaD
LOW_BLOCK="${LOW_BLOCK:-26517900}"
export FOUNDRY_OUT="${FOUNDRY_OUT:-${TMPDIR:-/tmp}/imd-picks-forge/out}"
export FOUNDRY_CACHE_PATH="${FOUNDRY_CACHE_PATH:-${TMPDIR:-/tmp}/imd-picks-forge/cache}"
export FOUNDRY_SOLC_VERSION="${FOUNDRY_SOLC:-0.8.28}" FOUNDRY_EVM_VERSION=cancun FOUNDRY_OPTIMIZER=true FOUNDRY_OPTIMIZER_RUNS=200 FOUNDRY_BYTECODE_HASH=none
FAIL=0
export NODE_NO_WARNINGS=1
ok() { echo "PASS  $*"; }
bad() { echo "FAIL  $*"; FAIL=1; }
eq() { # label actual expected
  if [ "$(echo "$2" | tr A-F a-f)" = "$(echo "$3" | tr A-F a-f)" ]; then ok "$1 = $2"; else bad "$1 = $2 (expected $3)"; fi; }
c() { cast call --rpc-url "$RPC" "$@" | awk '{print $1}'; }

forge build --root "$PWD" --skip test --skip script >/dev/null
HEAD=$(cast block-number --rpc-url "$RPC")
echo "Ethereum Mainnet, chain $(cast chain-id --rpc-url "$RPC"), head block $HEAD, RPC $RPC"
eq "chain id" "$(cast chain-id --rpc-url "$RPC")" 1

echo "== Runtime bytecode against contracts/src (immutables masked) =="
for pair in "ImdPicksEscrow:$ESCROW" "ImdPicksRefundReserve:$RESERVE"; do
  name=${pair%%:*}; addr=${pair#*:}
  onchain=$(cast code "$addr" --rpc-url "$RPC")
  node -e '
    const [art, onchain, name] = process.argv.slice(1);
    const a = require(art); let built = a.deployedBytecode.object.slice(2), live = onchain.slice(2).toLowerCase();
    const imm = new Set();
    for (const refs of Object.values(a.deployedBytecode.immutableReferences || {})) for (const r of refs) {
      const s = r.start * 2, e = s + r.length * 2; imm.add(live.slice(s, e));
      built = built.slice(0, s) + "0".repeat(e - s) + built.slice(e); live = live.slice(0, s) + "0".repeat(e - s) + live.slice(e);
    }
    const same = built === live;
    console.log((same ? "PASS  " : "FAIL  ") + name + " runtime " + live.length / 2 + " bytes, build " + built.length / 2 + " bytes, " + (same ? "identical outside immutables" : "DIFFERENT"));
    console.log("      immutable value(s): " + [...imm].map((v) => "0x" + v.slice(24)).join(", "));
    if (!same) process.exitCode = 1;
  ' "$FOUNDRY_OUT/$name.sol/$name.json" "$onchain" "$name" || FAIL=1
done
eq "verifier code (EIP-7702 delegation, 23 bytes)" "$(cast codesize $VERIFIER --rpc-url "$RPC")" 23

echo "== Constructor arguments (stored as immutables) =="
eq "ImdPicksEscrow.VERIFIER() (constructor arg 1)" "$(c $ESCROW 'VERIFIER()(address)')" $VERIFIER
eq "ImdPicksRefundReserve.ESCROW() (constructor arg 1)" "$(c $RESERVE 'ESCROW()(address)')" $ESCROW
eq "ImdPicksRefundReserve.VERIFIER()" "$(c $RESERVE 'VERIFIER()(address)')" $VERIFIER

echo "== Token, treasury and immutable recipients =="
eq "escrow IMD()" "$(c $ESCROW 'IMD()(address)')" $IMD
eq "reserve IMD()" "$(c $RESERVE 'IMD()(address)')" $IMD
eq "IMD symbol()" "$(cast call --rpc-url "$RPC" $IMD 'symbol()(string)' | tr -d '"')" IMD
eq "IMD decimals()" "$(c $IMD 'decimals()(uint8)')" 18
eq "escrow INTAKE()" "$(c $ESCROW 'INTAKE()(address)')" $INTAKE
eq "escrow SWARM_TREASURY()" "$(c $ESCROW 'SWARM_TREASURY()(address)')" $TREASURY
eq "Intake payTo() (must equal the pinned treasury)" "$(c $INTAKE 'payTo()(address)')" $TREASURY
eq "Intake priceOf(job.open@job-1, IMD)" "$(c $INTAKE 'priceOf(bytes32,address)(uint256)' "$(cast format-bytes32-string job.open@job-1)" $IMD)" 500000000000000000
eq "escrow WALLET_1()" "$(c $ESCROW 'WALLET_1()(address)')" $W1
eq "escrow WALLET_2()" "$(c $ESCROW 'WALLET_2()(address)')" $W2
eq "escrow BURN()" "$(c $ESCROW 'BURN()(address)')" $BURN
eq "escrow ENGINE_VERSION()" "$(c $ESCROW 'ENGINE_VERSION()(uint256)')" 10
eq "escrow SWARM_SHARE()" "$(c $ESCROW 'SWARM_SHARE()(uint256)')" 500000000000000000
eq "reserve TOP_UP()" "$(c $RESERVE 'TOP_UP()(uint256)')" 500000000000000000
eq "reserve TOPUP_GRACE()" "$(c $RESERVE 'TOPUP_GRACE()(uint256)')" 86400
if cast call --rpc-url "$RPC" $RESERVE 'checkEscrow()' >/dev/null 2>&1; then ok "reserve checkEscrow() accepts the escrow"; else bad "reserve checkEscrow() reverted"; fi

echo "== Prices, distributions and minimum delivery windows for every event count =="
for n in 1 2 3 4 5 6 7 8 9 10 11 12 13 14; do
  if [ $n -le 4 ]; then P=1000000000000000000; B=250000000000000000; D=125000000000000000
  elif [ $n -le 9 ]; then P=1500000000000000000; B=500000000000000000; D=250000000000000000
  else P=2000000000000000000; B=750000000000000000; D=375000000000000000; fi
  if [ $n -le 3 ]; then W=900; elif [ $n -le 7 ]; then W=1500; else W=2400; fi
  got=$(cast call --rpc-url "$RPC" $ESCROW 'distributionOf(uint256)(uint256,uint256,uint256,uint256,uint256)' $n | awk '{print $1}' | paste -sd' ')
  eq "distributionOf($n) price swarm burn w1 w2" "$got" "$P 500000000000000000 $B $D $D"
  eq "minDeliveryWindowFor($n)" "$(c $ESCROW 'minDeliveryWindowFor(uint256)(uint256)' $n)" $W
done
for n in 0 15; do
  if cast call --rpc-url "$RPC" $ESCROW 'priceFor(uint256)(uint256)' $n >/dev/null 2>&1; then bad "priceFor($n) should revert"; else ok "priceFor($n) reverts"; fi
done
eq "MAX_DELIVERY_WINDOW()" "$(c $ESCROW 'MAX_DELIVERY_WINDOW()(uint256)')" 259200
eq "VERIFY_WINDOW()" "$(c $ESCROW 'VERIFY_WINDOW()(uint256)')" 21600

echo "== Deployment blocks and transactions =="
find_block() { # bisect the first block with code at $1
  local lo=$LOW_BLOCK hi=$HEAD mid
  [ "$(cast code "$1" --block $lo --rpc-url "$RPC")" = "0x" ] || { echo "LOW_BLOCK $lo already has code" >&2; return 1; }
  while [ $((hi - lo)) -gt 1 ]; do mid=$(((lo + hi) / 2)); if [ "$(cast code "$1" --block $mid --rpc-url "$RPC")" = "0x" ]; then lo=$mid; else hi=$mid; fi; done
  echo $hi
}
for pair in "ImdPicksEscrow:$ESCROW" "ImdPicksRefundReserve:$RESERVE"; do
  name=${pair%%:*}; addr=${pair#*:}
  blk=$(find_block "$addr") || { bad "$name deployment block not found from LOW_BLOCK=$LOW_BLOCK"; continue; }
  ok "$name first has code at block $blk ($(cast block $blk -f timestamp --rpc-url "$RPC" | xargs -I{} date -u -d @{} +%FT%TZ))"
  out=$(node -e '
    const [rpc, blk, addr] = process.argv.slice(1); let id = 0;
    const call = async (method, params) => { const r = await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) }); const j = await r.json(); if (j.error) throw new Error(j.error.message); return j.result; };
    (async () => {
      const b = await call("eth_getBlockByNumber", ["0x" + Number(blk).toString(16), false]);
      const needle = addr.slice(2).toLowerCase();
      for (const h of b.transactions) { const r = await call("eth_getTransactionReceipt", [h]);
        if (JSON.stringify(r).toLowerCase().includes(needle)) { console.log(h + " (status " + Number(r.status) + ", from " + r.from + " to " + r.to + ", gas used " + Number(r.gasUsed) + ")"); return; } }
      console.log("");
    })().catch((e) => { console.error(e.message); console.log(""); });
  ' "$RPC" "$blk" "$addr")
  if [ -n "$out" ]; then ok "$name deployment tx $out"; else bad "$name deployment tx not identified in block $blk"; fi
done
echo
[ $FAIL = 0 ] && echo "RESULT: all checks passed" || { echo "RESULT: at least one check FAILED"; exit 1; }
