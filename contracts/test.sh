#!/usr/bin/env bash
# Contract checks for the DEPLOYED sources (contracts/src = github.com/identity-md-launches/launch-3528-imd-picks src/,
# byte-identical). This repository carries no foundry.toml, so the launch configuration is given here by environment:
# solc 0.8.28, cancun, optimizer 200 runs, bytecode_hash none, fuzz 1000, invariant 128 x 60, fail_on_revert.
# With that configuration the runtime bytecode equals the deployed bytecode (contracts/verify-deployment.sh).
# The Mainnet fork suite is SKIPPED unless FORK_URL is set. Build output stays outside the repository.
set -euo pipefail
cd "$(dirname "$0")"
export FOUNDRY_OUT="${FOUNDRY_OUT:-${TMPDIR:-/tmp}/imd-picks-forge/out}"
export FOUNDRY_CACHE_PATH="${FOUNDRY_CACHE_PATH:-${TMPDIR:-/tmp}/imd-picks-forge/cache}"
export FOUNDRY_SOLC_VERSION="${FOUNDRY_SOLC:-0.8.28}" FOUNDRY_EVM_VERSION=cancun FOUNDRY_OPTIMIZER=true FOUNDRY_OPTIMIZER_RUNS=200 FOUNDRY_BYTECODE_HASH=none
export FOUNDRY_FUZZ_RUNS="${FOUNDRY_FUZZ_RUNS:-1000}"
export FOUNDRY_INVARIANT_RUNS="${FOUNDRY_INVARIANT_RUNS:-128}" FOUNDRY_INVARIANT_DEPTH="${FOUNDRY_INVARIANT_DEPTH:-60}"
export FOUNDRY_INVARIANT_FAIL_ON_REVERT=true
forge build --root "$PWD" --sizes
forge test --root "$PWD" -vv "$@"
for c in ImdPicksEscrow ImdPicksRefundReserve; do
  node -e 'const a=require(process.argv[1]);require("fs").writeFileSync(process.argv[2],JSON.stringify(a.abi,null,2)+"\n")' "$FOUNDRY_OUT/$c.sol/$c.json" "abi/$c.json"
done
