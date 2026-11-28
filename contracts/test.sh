#!/usr/bin/env bash
# Reproducible contract checks. No foundry.toml: forge defaults (src/, test/, script/) apply.
# Build output goes outside the repository's tracked paths.
set -euo pipefail
cd "$(dirname "$0")"
export FOUNDRY_OUT="${FOUNDRY_OUT:-${TMPDIR:-/tmp}/imd-picks-forge/out}"
export FOUNDRY_CACHE_PATH="${FOUNDRY_CACHE_PATH:-${TMPDIR:-/tmp}/imd-picks-forge/cache}"
export FOUNDRY_SOLC_VERSION="${FOUNDRY_SOLC:-0.8.28}" FOUNDRY_EVM_VERSION=cancun FOUNDRY_OPTIMIZER=true FOUNDRY_OPTIMIZER_RUNS=200
export FOUNDRY_FUZZ_RUNS="${FOUNDRY_FUZZ_RUNS:-1000}"
export FOUNDRY_INVARIANT_RUNS="${FOUNDRY_INVARIANT_RUNS:-128}" FOUNDRY_INVARIANT_DEPTH="${FOUNDRY_INVARIANT_DEPTH:-60}"
export FOUNDRY_INVARIANT_FAIL_ON_REVERT=true
forge build --root "$PWD" --sizes
forge test --root "$PWD" -vv "$@"
# Refresh the committed ABI from the compiled artifact.
node -e 'const a=require(process.argv[1]);require("fs").writeFileSync("abi/ImdPicksEscrow.json",JSON.stringify(a.abi,null,2)+"\n")' "$FOUNDRY_OUT/ImdPicksEscrow.sol/ImdPicksEscrow.json"
