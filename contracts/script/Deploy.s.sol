// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ImdPicksEscrow} from "../src/ImdPicksEscrow.sol";
import {IERC20Min, IIntake} from "../src/Interfaces.sol";
import {Vm} from "../test/utils/Base.sol";

/// @notice For a FUTURE, separately authorized deployment only. This job deployed nothing.
/// Dry run (no broadcast, no key):   forge script script/Deploy.s.sol --fork-url $RPC
/// Authorized deployment (requester): forge script script/Deploy.s.sol --rpc-url $RPC --broadcast --account <their keystore>
/// The script refuses to run on any chain but Ethereum Mainnet (1) unless ALLOW_CHAIN is set
/// to the chain id (for a local anvil fork, which also reports 1).
contract Deploy {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    function run() external returns (ImdPicksEscrow esc) {
        require(block.chainid == 1, "Ethereum Mainnet only");
        IIntake intake = IIntake(0xa43e6F75ee006411F79Ac1C84120606C2330DE82);
        IERC20Min imd = IERC20Min(0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7);
        require(address(imd).code.length > 0 && address(intake).code.length > 0, "token/intake missing");
        (bool ok, bytes memory ret) = address(imd).staticcall(abi.encodeWithSignature("decimals()"));
        require(ok && abi.decode(ret, (uint8)) == 18, "IMD decimals != 18");
        uint256 price = intake.priceOf("job.open@job-1", address(imd));
        require(price > 0 && price <= 5e17, "Intake price no longer fits the 0.5 IMD Swarm share");
        require(intake.callbackGas() >= 100_000, "Intake callback stipend too low for onResult");
        vm.startBroadcast();
        esc = new ImdPicksEscrow();
        vm.stopBroadcast();
    }
}
