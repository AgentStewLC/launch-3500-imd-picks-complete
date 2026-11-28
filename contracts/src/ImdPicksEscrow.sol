// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20Min, IIntake} from "./Interfaces.sol";

/// @title IMD PICKS payment engine: one IMD per analysis, conditional escrow, automatic split
/// @notice A customer pays exactly 1 IMD per analysis of 1 to 14 events. In the same transaction
/// 0.500 IMD buys one real Swarm job through the IdentityMD Intake (action "job.open", version "job-1"). The other
/// 0.500 IMD stays in this contract, conditional on the job's outcome:
///
/// - The Intake reports a result (status 0): anyone may call `settle`, which sends 0.250 IMD to the
///   burn address and 0.125 IMD to each developer wallet, in one call.
/// - The Intake reports a refusal or failure, or nothing at all within `RESULT_TIMEOUT`: the
///   customer gets the 0.500 IMD back (`refund`, callable by anyone, always paid to the payer), or
///   chooses `retry`, which buys one more Swarm job for the same order with 0.500 IMD the customer
///   pays for that re-run. The escrowed 0.500 IMD is never spent on research.
///
/// Nothing irreversible (burn, developer rewards) happens before the Swarm has delivered, and the
/// escrowed 0.500 IMD can only become exactly 0.250 burn + 0.125 + 0.125 (on delivery, whether by
/// the first run or the re-run) or a refund to the payer (after a failure or timeout).
///
/// There is no owner, no admin, no upgrade, no pause, no withdraw and no setter. Recipients,
/// amounts, token, Intake and action are compile-time constants. The only external parties that
/// can change an order's state are the payer (pay, retry, refund after failure or timeout) and the
/// Intake (its two callbacks); `settle` and `refund` are permissionless but can only move escrowed
/// IMD to the fixed recipients or back to the payer.
contract ImdPicksEscrow {
    // ---------------------------------------------------------------- constants

    IERC20Min public constant IMD = IERC20Min(0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7);
    IIntake public constant INTAKE = IIntake(0xa43e6F75ee006411F79Ac1C84120606C2330DE82);
    /// @dev The IMD token has no burn()/burnFrom() and reverts on transfer to address(0), so the
    /// permanent burn is a transfer to the dead address, which no key controls.
    address public constant BURN = 0x000000000000000000000000000000000000dEaD;
    address public constant WALLET_1 = 0x83027AD9d0D5374335086c539dADD1db983441B0;
    address public constant WALLET_2 = 0xA02c46e76283677Ca4cB7cf152474477C0f40A88;
    /// @dev The string job.open + at sign + job-1, right-padded to 32 bytes.
    bytes32 public constant ACTION = "job.open@job-1";

    uint256 public constant PRICE = 1e18; // 1.000 IMD
    uint256 public constant SWARM_SHARE = 5e17; // 0.500 IMD
    uint256 public constant BURN_SHARE = 25e16; // 0.250 IMD
    uint256 public constant WALLET_SHARE = 125e15; // 0.125 IMD each
    uint256 public constant ESCROW_SHARE = PRICE - SWARM_SHARE; // 0.500 IMD held until the outcome

    uint256 public constant MAX_EVENTS = 14;
    uint256 public constant MAX_BODY_BYTES = 16_384; // the Intake's own limit
    /// @dev How long the customer waits for the Intake to report before a refund opens.
    uint256 public constant RESULT_TIMEOUT = 3 days;

    // ---------------------------------------------------------------- state

    enum Status {
        None, // 0: no such order
        Submitted, // 1: paid; Swarm job running; 0.5 IMD escrowed
        Delivered, // 2: Intake reported a result; escrow awaits settle()
        Failed, // 3: Intake reported a refusal/failure; payer may refund or retry
        Settled, // 4: burn + both developer rewards paid (final)
        Refunded // 5: escrow returned to the payer (final)
    }

    struct Order {
        address payer; // who paid; the only refund destination
        uint8 events; // 1..14, as declared at payment
        Status status;
        bool retried; // the customer paid for a second Swarm job
        uint40 submittedAt; // time of the current Swarm request
        uint96 escrow; // IMD still held for this order, in wei (0.5e18 while open, 0 once final)
        bytes32 requestId; // current Intake request id (persistent Swarm task id)
        bytes32 bodyHash; // keccak256 of the job body last submitted
        bytes32 resultHash; // hash of the delivered report (Intake's resultHash)
        uint8 failStatus; // Intake failure status (1 refused, 2 failed), 0 otherwise
    }

    mapping(bytes32 orderId => Order) private _orders;
    /// @notice The order a given Intake request belongs to (both the first and a retry request).
    mapping(bytes32 requestId => bytes32 orderId) public orderOfRequest;

    /// @notice Total IMD this contract owes (escrow of open orders). balanceOf(this) >= totalEscrowed.
    uint256 public totalEscrowed;
    /// @notice Lifetime totals, in wei. They reconcile exactly: see the invariant tests.
    /// totalPaid includes 1 IMD per order plus 0.5 IMD per customer-paid re-run (totalRerunPaid).
    uint256 public totalPaid;
    uint256 public totalSwarmFunded;
    uint256 public totalBurned;
    uint256 public totalWallet1;
    uint256 public totalWallet2;
    uint256 public totalRefunded;
    uint256 public totalRerunPaid;

    uint256 private _lock = 1;

    // ---------------------------------------------------------------- events

    event OrderPaid(
        bytes32 indexed orderId,
        address indexed payer,
        bytes32 indexed requestId,
        bytes32 clientOrderId,
        uint8 events,
        bytes32 bodyHash
    );
    event OrderDelivered(bytes32 indexed orderId, bytes32 indexed requestId, bytes32 resultHash, string uri);
    event OrderFailed(bytes32 indexed orderId, bytes32 indexed requestId, uint8 status, bytes32 reason);
    event OrderRetried(bytes32 indexed orderId, bytes32 indexed oldRequestId, bytes32 indexed newRequestId, bytes32 bodyHash);
    event OrderSettled(bytes32 indexed orderId, uint256 burned, uint256 wallet1, uint256 wallet2);
    event OrderRefunded(bytes32 indexed orderId, address indexed payer, uint256 amount, bool timedOut);
    /// @notice A callback for a request this contract does not know or no longer acts on. Recorded, never reverted.
    event CallbackIgnored(bytes32 indexed requestId, bytes4 selector);

    // ---------------------------------------------------------------- errors

    error Reentrancy();
    error OrderExists(bytes32 orderId);
    error UnknownOrder(bytes32 orderId);
    error BadEventCount(uint256 events);
    error EmptyBody();
    error BodyTooLong(uint256 length);
    error IntakePriceAboveShare(uint256 price);
    error TokenTransferMismatch(uint256 expected, uint256 actual);
    error TokenCallFailed();
    error WrongStatus(Status status);
    error NotPayer();
    error NotIntake();
    error NotRefundable();
    error AlreadyRetried();

    modifier nonReentrant() {
        if (_lock != 1) revert Reentrancy();
        _lock = 2;
        _;
        _lock = 1;
    }

    // ---------------------------------------------------------------- views

    /// @notice The order id for a payer and the client's id. Including the payer means nobody can
    /// occupy another customer's order id; including chain and contract rules out cross-deployment replay.
    function orderIdOf(address payer, bytes32 clientOrderId) public view returns (bytes32) {
        return keccak256(abi.encode(block.chainid, address(this), payer, clientOrderId));
    }

    function getOrder(bytes32 orderId) external view returns (Order memory) {
        return _orders[orderId];
    }

    /// @notice Whether `refund` would succeed now, and whether it would be a timeout refund.
    function refundable(bytes32 orderId) public view returns (bool ok, bool timedOut) {
        Order storage o = _orders[orderId];
        if (o.escrow == 0) return (false, false);
        if (o.status == Status.Failed) return (true, false);
        if (o.status == Status.Submitted && block.timestamp > uint256(o.submittedAt) + RESULT_TIMEOUT) return (true, true);
        return (false, false);
    }

    // ---------------------------------------------------------------- customer

    /// @notice Pays 1 IMD for one analysis and submits the Swarm job, atomically. Approve this
    /// contract for exactly 1 IMD first. Reverts (and charges nothing) if the order id was used,
    /// the input is invalid, or the Intake's price exceeds the 0.5 IMD Swarm share.
    /// @param clientOrderId The client's unique id for this order (the SDK derives it from the
    /// sorted event selection and an attempt number, so the same selection cannot be paid twice).
    /// @param events Number of events in the body, 1 to 14.
    /// @param body The Swarm job body (UTF-8 JSON), emitted whole by the Intake's `Requested` event.
    function pay(bytes32 clientOrderId, uint8 events, bytes calldata body)
        external
        nonReentrant
        returns (bytes32 orderId, bytes32 requestId)
    {
        if (events == 0 || events > MAX_EVENTS) revert BadEventCount(events);
        _checkBody(body);
        orderId = orderIdOf(msg.sender, clientOrderId);
        Order storage o = _orders[orderId];
        if (o.status != Status.None) revert OrderExists(orderId);

        // Effects first: the order exists before any external call.
        bytes32 bodyHash = keccak256(body);
        o.payer = msg.sender;
        o.events = events;
        o.status = Status.Submitted;
        o.submittedAt = uint40(block.timestamp);
        o.escrow = uint96(ESCROW_SHARE);
        o.bodyHash = bodyHash;
        totalPaid += PRICE;
        totalSwarmFunded += SWARM_SHARE;
        totalEscrowed += ESCROW_SHARE;

        // Pull exactly 1 IMD and prove it arrived in full.
        uint256 before = IMD.balanceOf(address(this));
        _call(abi.encodeCall(IERC20Min.transferFrom, (msg.sender, address(this), PRICE)));
        uint256 got = IMD.balanceOf(address(this)) - before;
        if (got != PRICE) revert TokenTransferMismatch(PRICE, got);

        requestId = _submit(orderId, body);
        o.requestId = requestId;
        emit OrderPaid(orderId, msg.sender, requestId, clientOrderId, events, bodyHash);
    }

    /// @notice After a reported failure, buys a second Swarm job for the same order. The payer funds
    /// it with exactly SWARM_SHARE (0.5 IMD, the Swarm's price; approve that amount first). The
    /// escrowed 0.5 IMD is not touched: it is still settled as 0.250 burn + 0.125 + 0.125 if the
    /// re-run delivers, and refunded to the payer if the re-run fails or times out. Reverts (and
    /// charges nothing) without that payment. Only the payer, only once.
    function retry(bytes32 orderId, bytes calldata body) external nonReentrant returns (bytes32 requestId) {
        Order storage o = _orders[orderId];
        if (o.status == Status.None) revert UnknownOrder(orderId);
        if (msg.sender != o.payer) revert NotPayer();
        if (o.status != Status.Failed) revert WrongStatus(o.status);
        if (o.retried) revert AlreadyRetried();
        _checkBody(body);

        bytes32 old = o.requestId;
        bytes32 bodyHash = keccak256(body);
        o.retried = true;
        o.status = Status.Submitted;
        o.failStatus = 0;
        o.submittedAt = uint40(block.timestamp);
        o.bodyHash = bodyHash;
        totalPaid += SWARM_SHARE;
        totalRerunPaid += SWARM_SHARE;
        totalSwarmFunded += SWARM_SHARE;

        // Pull exactly the re-run's 0.5 IMD from the payer; the escrow stays reserved.
        uint256 before = IMD.balanceOf(address(this));
        _call(abi.encodeCall(IERC20Min.transferFrom, (msg.sender, address(this), SWARM_SHARE)));
        uint256 got = IMD.balanceOf(address(this)) - before;
        if (got != SWARM_SHARE) revert TokenTransferMismatch(SWARM_SHARE, got);

        requestId = _submit(orderId, body);
        o.requestId = requestId;
        emit OrderRetried(orderId, old, requestId, bodyHash);
    }

    /// @notice Returns the escrowed 0.5 IMD to the payer after a reported failure, or after
    /// `RESULT_TIMEOUT` without any report. Anyone may call it; the IMD only ever goes to the payer.
    function refund(bytes32 orderId) external nonReentrant {
        Order storage o = _orders[orderId];
        if (o.status == Status.None) revert UnknownOrder(orderId);
        (bool ok, bool timedOut) = refundable(orderId);
        if (!ok) revert NotRefundable();
        uint256 amount = o.escrow;
        o.escrow = 0;
        o.status = Status.Refunded;
        totalEscrowed -= amount;
        totalRefunded += amount;
        _send(o.payer, amount);
        emit OrderRefunded(orderId, o.payer, amount, timedOut);
    }

    /// @notice Pays the burn and both developer rewards for a delivered order. Permissionless and
    /// idempotent: the second call reverts with WrongStatus and moves nothing.
    function settle(bytes32 orderId) external nonReentrant {
        Order storage o = _orders[orderId];
        if (o.status == Status.None) revert UnknownOrder(orderId);
        if (o.status != Status.Delivered) revert WrongStatus(o.status);
        uint256 amount = o.escrow; // ESCROW_SHARE: a Delivered order always still holds its escrow
        o.escrow = 0;
        o.status = Status.Settled;
        totalEscrowed -= amount;
        totalBurned += BURN_SHARE;
        totalWallet1 += WALLET_SHARE;
        totalWallet2 += WALLET_SHARE;
        _send(BURN, BURN_SHARE);
        _send(WALLET_1, WALLET_SHARE);
        _send(WALLET_2, WALLET_SHARE);
        emit OrderSettled(orderId, BURN_SHARE, WALLET_SHARE, WALLET_SHARE);
    }

    // ---------------------------------------------------------------- Intake callbacks

    /// @notice The Intake's result callback: `(requestId, resultHash, uri)` on status 0. Runs under
    /// the Intake's fixed gas stipend, so it only records; `settle` moves the IMD. Never reverts for
    /// the Intake: an unknown or stale request is recorded and ignored.
    function onResult(bytes32 requestId, bytes32 resultHash, string calldata uri) external {
        if (msg.sender != address(INTAKE)) revert NotIntake();
        bytes32 orderId = orderOfRequest[requestId];
        Order storage o = _orders[orderId];
        if (orderId == bytes32(0) || o.requestId != requestId || o.status != Status.Submitted) {
            emit CallbackIgnored(requestId, this.onResult.selector);
            return;
        }
        o.status = Status.Delivered;
        o.resultHash = resultHash;
        emit OrderDelivered(orderId, requestId, resultHash, uri);
    }

    /// @notice The Intake's failure callback: `(requestId, status, reason, agreed, answered, signature)`.
    function onFailure(bytes32 requestId, uint8 status, bytes32 reason, uint16, uint16, bytes calldata) external {
        if (msg.sender != address(INTAKE)) revert NotIntake();
        bytes32 orderId = orderOfRequest[requestId];
        Order storage o = _orders[orderId];
        if (orderId == bytes32(0) || o.requestId != requestId || o.status != Status.Submitted) {
            emit CallbackIgnored(requestId, this.onFailure.selector);
            return;
        }
        o.status = Status.Failed;
        o.failStatus = status == 0 ? 2 : status;
        emit OrderFailed(orderId, requestId, status, reason);
    }

    // ---------------------------------------------------------------- internal

    function _checkBody(bytes calldata body) private pure {
        if (body.length == 0) revert EmptyBody();
        if (body.length > MAX_BODY_BYTES) revert BodyTooLong(body.length);
    }

    /// @dev Buys one Swarm job for exactly SWARM_SHARE, approving exactly that amount and proving
    /// afterwards that exactly that amount left and no allowance remains.
    function _submit(bytes32 orderId, bytes calldata body) private returns (bytes32 requestId) {
        uint256 price = INTAKE.priceOf(ACTION, address(IMD));
        if (price == 0 || price > SWARM_SHARE) revert IntakePriceAboveShare(price);
        uint256 before = IMD.balanceOf(address(this));
        _call(abi.encodeCall(IERC20Min.approve, (address(INTAKE), SWARM_SHARE)));
        requestId = INTAKE.requestWithFailure(
            ACTION, body, IIntake.Callback(address(this), this.onResult.selector), this.onFailure.selector, address(IMD), SWARM_SHARE
        );
        uint256 spent = before - IMD.balanceOf(address(this));
        if (spent != SWARM_SHARE) revert TokenTransferMismatch(SWARM_SHARE, spent);
        if (IMD.allowance(address(this), address(INTAKE)) != 0) {
            _call(abi.encodeCall(IERC20Min.approve, (address(INTAKE), 0)));
        }
        orderOfRequest[requestId] = orderId;
    }

    /// @dev Sends IMD and proves the recipient's balance rose by exactly `amount`.
    function _send(address to, uint256 amount) private {
        uint256 before = IMD.balanceOf(to);
        _call(abi.encodeCall(IERC20Min.transfer, (to, amount)));
        uint256 got = IMD.balanceOf(to) - before;
        if (got != amount) revert TokenTransferMismatch(amount, got);
    }

    /// @dev SafeERC20-style call: reverts on failure or on a `false` return.
    function _call(bytes memory data) private {
        (bool ok, bytes memory ret) = address(IMD).call(data);
        if (!ok || (ret.length != 0 && !abi.decode(ret, (bool))) || (ret.length == 0 && address(IMD).code.length == 0)) {
            revert TokenCallFailed();
        }
    }
}
