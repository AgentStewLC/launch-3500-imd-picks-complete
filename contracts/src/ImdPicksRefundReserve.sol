// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20Min} from "./Interfaces.sol";
import {ImdPicksEscrow} from "./ImdPicksEscrow.sol";
import {IIntake} from "./Interfaces.sol";

/// @title IMD PICKS full-refund reserve (optional, separately funded)
/// @notice The escrow can only return the escrowed half of the price it holds: the other half (V9: 0.5, 0.75 or 1 IMD) is forwarded to the
/// Swarm treasury by the Intake when the job opens, and no contract can take it back. This reserve is
/// the separately funded way to make a customer whole. Anyone may fund it with IMD; for every escrow
/// order that ended in a refund because the Swarm FAILED (Intake status 2) or sent nothing within the
/// escrow's timeout, `topUp` pays the order's payer the missing Swarm half of its tier price (V9: 0.5, 0.75 or
/// 1 IMD), once, from this reserve.
///
/// - It never touches the escrow, the burn share, the developer shares or another order's funds: it
///   spends only IMD sent to this contract.
/// - It pays only the payer recorded in the escrow, at most once per order, exactly the Swarm half of its tier price, so the
///   customer's total refund is exactly the tier price paid, never more.
/// - Refusals (Intake status 1, the plane declined the ask before any work) are not topped up: a caller
///   could otherwise pay with a deliberately invalid body and move reserve IMD to the Swarm treasury for
///   the price of gas. The customer still receives the escrowed half.
/// - There is no owner, no admin, no withdraw, no sweep and no setter. IMD sent here can only ever leave
///   as a top-up to a refunded payer. Fund it in amounts you accept never to recover.
/// - V8: a late report (the Swarm delivered after the order's deadline, before or after the timeout refund) is not
///   topped up: the customer holds the report, labelled late, and gets the escrowed half back. A refund for
///   "no report at all" is topped up only after TOPUP_GRACE, and only while the Intake still records the request as
///   not completed, so a report that is merely slow cannot also collect the full refund.
/// - When the reserve holds less than the order's top-up, `topUp` reverts and the order stays eligible until the
///   reserve is funded again.
contract ImdPicksRefundReserve {
    IERC20Min public constant IMD = IERC20Min(0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7);
    /// @notice V9: the top-up is the order's Swarm half, which the escrow cannot return: price / 2 (0.5, 0.75 or 1 IMD).
    /// The smallest possible top-up (tier 1) is MIN_TOP_UP; the largest MAX_TOP_UP.
    uint256 public constant MIN_TOP_UP = 5e17;
    uint256 public constant MAX_TOP_UP = 1e18;
    /// @notice V8: wait after a no-report timeout refund before a top-up, so a slow report is recorded first.
    uint256 public constant TOPUP_GRACE = 1 days;

    /// @notice The escrow whose refunded orders this reserve tops up (set once, at deployment).
    ImdPicksEscrow public immutable ESCROW;

    mapping(bytes32 orderId => bool) public toppedUp;
    uint256 public totalFunded; // IMD received through fund(); direct transfers count as reserve too
    uint256 public totalToppedUp;
    uint256 public ordersToppedUp;

    uint256 private _lock = 1;

    enum Ineligible {
        None, // eligible
        NotRefunded, // the order is not (yet) refunded by the escrow
        Refused, // Intake status 1: no top-up by design
        AlreadyToppedUp,
        LateReport, // V8: a report was delivered after the deadline; the customer holds it
        GracePending, // V8: no-report refund younger than TOPUP_GRACE
        IntakeCompleted // V8: the Intake completed the request although the escrow saw no outcome
    }

    event ReserveFunded(address indexed from, uint256 amount);
    event RefundToppedUp(bytes32 indexed orderId, address indexed payer, uint256 amount);

    error Reentrancy();
    error NotEscrow();
    error NotEligible(Ineligible why);
    error ReserveTooLow(uint256 available);
    error ZeroAmount();
    error TokenTransferMismatch(uint256 expected, uint256 actual);
    error TokenCallFailed();

    modifier nonReentrant() {
        if (_lock != 1) revert Reentrancy();
        _lock = 2;
        _;
        _lock = 1;
    }

    /// @param escrow The ImdPicksEscrow deployed in the same authorized deployment. Its constants are
    /// read back here, and a contract with any other token or split is refused.
    constructor(address escrow) {
        if (escrow.code.length == 0) revert NotEscrow();
        ImdPicksEscrow e = ImdPicksEscrow(escrow);
        if (
            address(e.IMD()) != address(IMD) || e.ENGINE_VERSION() != 9 || e.priceFor(1) != 1e18 || e.priceFor(4) != 1e18
                || e.priceFor(5) != 15e17 || e.priceFor(9) != 15e17 || e.priceFor(10) != 2e18 || e.priceFor(14) != 2e18
        ) revert NotEscrow();
        ESCROW = e;
    }

    /// @notice IMD this reserve can pay out now.
    function available() public view returns (uint256) {
        return IMD.balanceOf(address(this));
    }

    /// @notice V9: the top-up an eligible order receives: the Swarm half of the tier price it paid.
    function topUpOf(bytes32 orderId) public view returns (uint256) {
        return uint256(ESCROW.getOrder(orderId).price) / 2;
    }

    /// @notice V9 disclosure: how many tier-1 / tier-3 top-ups the reserve can pay right now.
    function coverage() external view returns (uint256 tier1Orders, uint256 tier3Orders) {
        uint256 a = available();
        return (a / MIN_TOP_UP, a / MAX_TOP_UP);
    }

    /// @notice Whether `topUp(orderId)` is allowed by the order's state (the reserve balance aside).
    function eligibility(bytes32 orderId) public view returns (Ineligible why, address payer) {
        ImdPicksEscrow.Order memory o = ESCROW.getOrder(orderId);
        if (toppedUp[orderId]) return (Ineligible.AlreadyToppedUp, o.payer);
        if (o.status != ImdPicksEscrow.Status.Refunded) return (Ineligible.NotRefunded, o.payer);
        if (o.failStatus == 1) return (Ineligible.Refused, o.payer);
        if (o.failStatus >= 2) return (Ineligible.None, o.payer); // Swarm failure or unverifiable artifact
        if (o.lateResultHash != bytes32(0)) return (Ineligible.LateReport, o.payer);
        if (block.timestamp < uint256(o.finalizedAt) + TOPUP_GRACE) return (Ineligible.GracePending, o.payer);
        (,,, bool completed) = IIntake(address(ESCROW.INTAKE())).requests(o.requestId);
        if (completed) return (Ineligible.IntakeCompleted, o.payer);
        return (Ineligible.None, o.payer);
    }

    /// @notice Adds `amount` IMD to the reserve (approve this contract first). Not withdrawable.
    function fund(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        uint256 before = IMD.balanceOf(address(this));
        _call(abi.encodeCall(IERC20Min.transferFrom, (msg.sender, address(this), amount)));
        uint256 got = IMD.balanceOf(address(this)) - before;
        if (got != amount) revert TokenTransferMismatch(amount, got);
        totalFunded += amount;
        emit ReserveFunded(msg.sender, amount);
    }

    /// @notice Pays the payer of a failed or timed-out, refunded order the other half of its price. Anyone
    /// may call it (the indexer's keeper does); the IMD only ever goes to the order's payer.
    function topUp(bytes32 orderId) external nonReentrant {
        (Ineligible why, address payer) = eligibility(orderId);
        if (why != Ineligible.None) revert NotEligible(why);
        uint256 amount = topUpOf(orderId);
        uint256 bal = IMD.balanceOf(address(this));
        if (bal < amount) revert ReserveTooLow(bal);
        toppedUp[orderId] = true;
        totalToppedUp += amount;
        ordersToppedUp += 1;
        uint256 before = IMD.balanceOf(payer);
        _call(abi.encodeCall(IERC20Min.transfer, (payer, amount)));
        uint256 got = IMD.balanceOf(payer) - before;
        if (got != amount) revert TokenTransferMismatch(amount, got);
        emit RefundToppedUp(orderId, payer, amount);
    }

    function _call(bytes memory data) private {
        (bool ok, bytes memory ret) = address(IMD).call(data);
        if (!ok || (ret.length != 0 && !abi.decode(ret, (bool))) || (ret.length == 0 && address(IMD).code.length == 0)) {
            revert TokenCallFailed();
        }
    }
}
