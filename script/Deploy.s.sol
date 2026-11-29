// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ImdPicksEscrow} from "../src/ImdPicksEscrow.sol";
import {ImdPicksRefundReserve} from "../src/ImdPicksRefundReserve.sol";
import {IERC20Min, IIntake} from "../src/Interfaces.sol";
import {Vm} from "../test/utils/Base.sol";

/// @notice For a FUTURE, separately authorized deployment only. No job in this repository deployed anything.
///
/// V10 distribution: every tier sends exactly 0.5 IMD to the Swarm; the rest splits 50% burn / 25% / 25%.
/// Every address and amount of the escrow is a compile-time constant. Its only constructor argument is the
/// verifier (VERIFIER_ADDRESS, the archive keeper that attests report artifacts; required, no default). The optional
/// reserve takes only the escrow this same script has just deployed.
///
/// Dry run (no broadcast, no key; simulates on a Mainnet fork and prints addresses and gas):
///   cd contracts && VERIFIER_ADDRESS=<keeper address> ./deploy.sh dry
/// Authorized deployment (requester's own keystore account; nothing here holds a key):
///   cd contracts && VERIFIER_ADDRESS=<keeper address> DEPLOYER_ACCOUNT=<keystore name> ./deploy.sh broadcast
/// DEPLOY_REFUND_RESERVE=1 also deploys the optional, separately funded full-refund reserve.
contract Deploy {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    IIntake internal constant INTAKE = IIntake(0xa43e6F75ee006411F79Ac1C84120606C2330DE82);
    IERC20Min internal constant IMD = IERC20Min(0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7);

    event log_named_address(string key, address val);
    event log_named_uint(string key, uint256 val);

    function run() external returns (ImdPicksEscrow esc, ImdPicksRefundReserve reserve) {
        require(block.chainid == 1, "Ethereum Mainnet only");
        require(address(IMD).code.length > 0 && address(INTAKE).code.length > 0, "token/intake missing");
        (bool ok, bytes memory ret) = address(IMD).staticcall(abi.encodeWithSignature("decimals()"));
        require(ok && abi.decode(ret, (uint8)) == 18, "IMD decimals != 18");
        uint256 price = INTAKE.priceOf("job.open@job-1", address(IMD));
        require(price > 0 && price <= 5e17, "Intake price no longer fits the 0.5 IMD Swarm share");
        require(INTAKE.payTo() == 0x4e0fA57Bde726079356537E2F34d671E9F41ADbc, "Intake payTo differs from the pinned Swarm treasury");
        require(INTAKE.callbackGas() >= 100_000, "Intake callback stipend too low for onResult");
        bool withReserve = vm.envOr("DEPLOY_REFUND_RESERVE", uint256(0)) == 1;

        // V8.1 artifact gate: the keeper address that attests verified report artifacts. Required, no default.
        address verifier = vm.envOr("VERIFIER_ADDRESS", address(0));
        require(verifier != address(0), "set VERIFIER_ADDRESS (the archive keeper that attests artifacts)");
        vm.startBroadcast();
        esc = new ImdPicksEscrow(verifier);
        if (withReserve) reserve = new ImdPicksRefundReserve(address(esc));
        vm.stopBroadcast();

        // Read the deployed configuration back: the values a verifier must see on Etherscan/Sourcify.
        require(address(esc.IMD()) == address(IMD) && address(esc.INTAKE()) == address(INTAKE), "token/intake");
        require(esc.BURN() == 0x000000000000000000000000000000000000dEaD, "burn");
        require(esc.WALLET_1() == 0x83027AD9d0D5374335086c539dADD1db983441B0, "wallet 1");
        require(esc.WALLET_2() == 0xA02c46e76283677Ca4cB7cf152474477C0f40A88, "wallet 2");
        require(esc.priceFor(1) == 1e18 && esc.priceFor(4) == 1e18, "tier 1");
        require(esc.priceFor(5) == 15e17 && esc.priceFor(9) == 15e17, "tier 2");
        require(esc.priceFor(10) == 2e18 && esc.priceFor(14) == 2e18, "tier 3");
        _split(esc, 1e18, 25e16, 125e15); // 1-4 events:   0.5 Swarm, 0.25 burn, 0.125 + 0.125
        _split(esc, 15e17, 5e17, 25e16); // 5-9 events:   0.5 Swarm, 0.50 burn, 0.250 + 0.250
        _split(esc, 2e18, 75e16, 375e15); // 10-14 events: 0.5 Swarm, 0.75 burn, 0.375 + 0.375
        require(esc.SWARM_SHARE() == 5e17, "swarm share");
        require(esc.SWARM_TREASURY() == 0x4e0fA57Bde726079356537E2F34d671E9F41ADbc && INTAKE.payTo() == esc.SWARM_TREASURY(), "swarm treasury");
        require(esc.VERIFIER() == verifier, "verifier");
        require(esc.MAX_DELIVERY_WINDOW() == 3 days && esc.MIN_DELIVERY_WINDOW() == 10 minutes && esc.ENGINE_VERSION() == 10 && esc.MAX_EVENTS() == 14, "limits");
        require(esc.ACTION() == bytes32("job.open@job-1"), "action");
        require(esc.totalPaid() == 0 && esc.totalEscrowed() == 0, "fresh");
        if (withReserve) require(address(reserve.ESCROW()) == address(esc) && reserve.TOP_UP() == 5e17, "reserve");

        emit log_named_address("ImdPicksEscrow", address(esc));
        emit log_named_uint("escrow runtime bytes", address(esc).code.length);
        if (withReserve) emit log_named_address("ImdPicksRefundReserve", address(reserve));
        emit log_named_uint("Intake price (wei)", price);
        emit log_named_uint("Intake callbackGas", INTAKE.callbackGas());
        emit log_named_address("Swarm treasury (pinned = Intake.payTo)", esc.SWARM_TREASURY());
    }

    function _split(ImdPicksEscrow esc, uint256 price, uint256 burn, uint256 wallet) private pure {
        (uint256 sw, uint256 bu, uint256 a, uint256 b) = esc.splitOf(price);
        require(sw == 5e17 && bu == burn && a == wallet && b == wallet && sw + bu + a + b == price, "split");
    }
}
