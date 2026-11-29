#!/usr/bin/env bash
# The IMD PICKS contracts ARE DEPLOYED on Ethereum Mainnet (escrow 0xa1988b43dafb75f25adfaa6752bdc5d966038e98,
# reserve 0xc93f2cbc2e3c9ef3772af8a6160ef36422772584; see docs/DEPLOYMENT.md). Nothing here deploys a replacement.
# This wrapper keeps only the fork rehearsal of the launch script, for audit reproduction:
#   ./deploy.sh dry    simulate both CREATEs on a local fork of Mainnet: no key, no broadcast
set -euo pipefail
cd "$(dirname "$0")"
MODE="${1:-dry}"
RPC="${ETH_RPC_URL:-https://ethereum-rpc.publicnode.com}"
export FOUNDRY_OUT="${FOUNDRY_OUT:-${TMPDIR:-/tmp}/imd-picks-forge/out}"
export FOUNDRY_CACHE_PATH="${FOUNDRY_CACHE_PATH:-${TMPDIR:-/tmp}/imd-picks-forge/cache}"
export FOUNDRY_SOLC_VERSION="${FOUNDRY_SOLC:-0.8.28}" FOUNDRY_EVM_VERSION=cancun FOUNDRY_OPTIMIZER=true FOUNDRY_OPTIMIZER_RUNS=200 FOUNDRY_BYTECODE_HASH=none
case "$MODE" in
  dry) forge script script/Deploy.s.sol --root "$PWD" --fork-url "$RPC" -vv ;;
  *) echo "usage: $0 dry   (broadcast was removed: the contracts are already deployed)" >&2; exit 2 ;;
esac
