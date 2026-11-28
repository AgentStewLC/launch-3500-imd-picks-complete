#!/usr/bin/env bash
# Deployment wrapper with the exact compiler settings of test.sh (solc 0.8.28, cancun, optimizer 200).
#   ./deploy.sh dry         simulate on a fork of Mainnet: no key, no broadcast, prints addresses and gas
#   ./deploy.sh broadcast   SEPARATELY AUTHORIZED deployment only; signs with the requester's keystore account
# Environment:
#   ETH_RPC_URL            Mainnet JSON-RPC (default https://ethereum-rpc.publicnode.com)
#   VERIFIER_ADDRESS       REQUIRED (dry and broadcast): the archive keeper address that attests report artifacts
#   DEPLOYER_ACCOUNT       name of a `cast wallet import` keystore (broadcast only; never a raw key in env)
#   DEPLOY_REFUND_RESERVE  1 to also deploy the optional full-refund reserve (default 0)
#   ETHERSCAN_API_KEY      optional; with it, broadcast also verifies on Etherscan (Sourcify is used otherwise)
set -euo pipefail
cd "$(dirname "$0")"
MODE="${1:-dry}"
RPC="${ETH_RPC_URL:-https://ethereum-rpc.publicnode.com}"
export FOUNDRY_OUT="${FOUNDRY_OUT:-${TMPDIR:-/tmp}/imd-picks-forge/out}"
export FOUNDRY_CACHE_PATH="${FOUNDRY_CACHE_PATH:-${TMPDIR:-/tmp}/imd-picks-forge/cache}"
export FOUNDRY_BROADCAST="${FOUNDRY_BROADCAST:-${TMPDIR:-/tmp}/imd-picks-forge/broadcast}"
export FOUNDRY_SOLC_VERSION="${FOUNDRY_SOLC:-0.8.28}" FOUNDRY_EVM_VERSION=cancun FOUNDRY_OPTIMIZER=true FOUNDRY_OPTIMIZER_RUNS=200
export DEPLOY_REFUND_RESERVE="${DEPLOY_REFUND_RESERVE:-0}"
: "${VERIFIER_ADDRESS:?set VERIFIER_ADDRESS to the archive keeper address that attests report artifacts}"
case "$MODE" in
  dry)
    forge script script/Deploy.s.sol --root "$PWD" --fork-url "$RPC" -vv ;;
  broadcast)
    : "${DEPLOYER_ACCOUNT:?set DEPLOYER_ACCOUNT to the authorized keystore account}"
    VERIFY=(--verify --verifier sourcify)
    if [ -n "${ETHERSCAN_API_KEY:-}" ]; then VERIFY=(--verify --etherscan-api-key "$ETHERSCAN_API_KEY"); fi
    forge script script/Deploy.s.sol --root "$PWD" --rpc-url "$RPC" --account "$DEPLOYER_ACCOUNT" --broadcast "${VERIFY[@]}" -vv ;;
  *) echo "usage: $0 dry|broadcast" >&2; exit 2 ;;
esac
