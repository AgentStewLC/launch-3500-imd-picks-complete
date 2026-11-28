// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Fixture} from "./utils/Fixture.sol";
import {ImdPicksEscrow} from "../src/ImdPicksEscrow.sol";

contract Reenterer {
    ImdPicksEscrow internal esc;
    bytes32 public orderId;

    constructor(ImdPicksEscrow e) {
        esc = e;
    }

    function attackSettle(bytes32 id) external {
        esc.settle(id);
    }
}

contract ImdPicksEscrowTest is Fixture {
    // ------------------------------------------------------------ constants and accounting

    function test_constants_exactSplit() public view {
        assertEq(esc.PRICE(), 1e18, "price");
        assertEq(esc.SWARM_SHARE() + esc.BURN_SHARE() + 2 * esc.WALLET_SHARE(), esc.PRICE(), "sum");
        assertEq(esc.ESCROW_SHARE(), esc.BURN_SHARE() + 2 * esc.WALLET_SHARE(), "escrow covers split");
        assertEq(esc.WALLET_1(), W1, "w1");
        assertEq(esc.WALLET_2(), W2, "w2");
        assertEq(esc.BURN(), BURN, "burn");
        assertEq(esc.ACTION(), bytes32("job.open@job-1"), "action");
    }

    function test_pay_pullsOneImd_fundsSwarm_escrowsHalf() public {
        (bytes32 orderId, bytes32 requestId) = _pay(ALICE, "sel-1");
        assertEq(imd.balanceOf(ALICE), 99e18, "alice paid exactly 1");
        assertEq(imd.balanceOf(TREASURY), 5e17, "swarm got 0.5");
        assertEq(imd.balanceOf(address(esc)), 5e17, "escrow holds 0.5");
        assertEq(esc.totalEscrowed(), 5e17, "totalEscrowed");
        assertEq(imd.allowance(address(esc), address(intake)), 0, "no leftover intake allowance");
        assertEq(imd.allowance(ALICE, address(esc)), 0, "exact approval consumed");
        ImdPicksEscrow.Order memory o = esc.getOrder(orderId);
        assertEq(o.payer, ALICE, "payer");
        assertEq(o.requestId, requestId, "request id stored");
        assertEq(esc.orderOfRequest(requestId), orderId, "reverse index");
        assertEq(o.bodyHash, keccak256(BODY), "body hash");
        assertEq(_status(orderId), 1, "Submitted");
        (address payer,,,) = intake.requests(requestId);
        assertEq(payer, address(esc), "intake payer is escrow");
    }

    function test_settle_exactDistribution() public {
        (bytes32 orderId, bytes32 requestId) = _pay(ALICE, "sel-1");
        _deliver(requestId);
        assertTrue(intake.lastDelivered(), "callback delivered within the 200k stipend");
        assertEq(_status(orderId), 2, "Delivered");
        assertEq(esc.getOrder(orderId).resultHash, keccak256("report"), "result hash");
        vm.prank(BOB); // anyone may settle
        esc.settle(orderId);
        assertEq(imd.balanceOf(BURN), 25e16, "burn 0.25");
        assertEq(imd.balanceOf(W1), 125e15, "w1 0.125");
        assertEq(imd.balanceOf(W2), 125e15, "w2 0.125");
        assertEq(imd.balanceOf(address(esc)), 0, "escrow empty");
        assertEq(_status(orderId), 4, "Settled");
        vm.expectRevert(abi.encodeWithSelector(ImdPicksEscrow.WrongStatus.selector, ImdPicksEscrow.Status.Settled));
        esc.settle(orderId);
    }

    function test_settle_beforeDelivery_reverts() public {
        (bytes32 orderId,) = _pay(ALICE, "sel-1");
        vm.expectRevert(abi.encodeWithSelector(ImdPicksEscrow.WrongStatus.selector, ImdPicksEscrow.Status.Submitted));
        esc.settle(orderId);
    }

    // ------------------------------------------------------------ duplicates, replay, squatting

    function test_duplicateOrder_reverts_noSecondCharge() public {
        (bytes32 orderId,) = _pay(ALICE, "sel-1");
        vm.startPrank(ALICE);
        imd.approve(address(esc), 1e18);
        vm.expectRevert(abi.encodeWithSelector(ImdPicksEscrow.OrderExists.selector, orderId));
        esc.pay("sel-1", 1, BODY);
        vm.stopPrank();
        assertEq(imd.balanceOf(ALICE), 99e18, "charged once");
    }

    function test_orderId_boundToPayer_noSquatting() public {
        (bytes32 a,) = _pay(ALICE, "same");
        (bytes32 b,) = _pay(BOB, "same");
        assertTrue(a != b, "distinct per payer");
        assertEq(a, esc.orderIdOf(ALICE, "same"), "derivation");
    }

    function test_orderId_includesChainAndContract() public {
        bytes32 here = esc.orderIdOf(ALICE, "x");
        ImdPicksEscrow other = new ImdPicksEscrow();
        assertTrue(other.orderIdOf(ALICE, "x") != here, "other deployment differs");
    }

    // ------------------------------------------------------------ malicious and invalid inputs

    function test_badEventCounts_revert() public {
        vm.startPrank(ALICE);
        imd.approve(address(esc), 1e18);
        vm.expectRevert(abi.encodeWithSelector(ImdPicksEscrow.BadEventCount.selector, 0));
        esc.pay("x", 0, BODY);
        vm.expectRevert(abi.encodeWithSelector(ImdPicksEscrow.BadEventCount.selector, 15));
        esc.pay("x", 15, BODY);
        vm.expectRevert(ImdPicksEscrow.EmptyBody.selector);
        esc.pay("x", 1, "");
        vm.expectRevert(abi.encodeWithSelector(ImdPicksEscrow.BodyTooLong.selector, 16_385));
        esc.pay("x", 1, new bytes(16_385));
        esc.pay("x", 14, new bytes(16_384)); // limits are inclusive
        vm.stopPrank();
    }

    function test_insufficientApproval_reverts() public {
        vm.startPrank(ALICE);
        imd.approve(address(esc), 1e18 - 1);
        vm.expectRevert(ImdPicksEscrow.TokenCallFailed.selector);
        esc.pay("x", 1, BODY);
        vm.stopPrank();
        assertEq(imd.balanceOf(ALICE), 100e18, "nothing moved");
    }

    function test_largerApproval_onlyOneImdTaken() public {
        vm.startPrank(ALICE);
        imd.approve(address(esc), 5e18);
        esc.pay("x", 3, BODY);
        vm.stopPrank();
        assertEq(imd.balanceOf(ALICE), 99e18, "exactly 1 IMD");
        assertEq(imd.allowance(ALICE, address(esc)), 4e18, "rest of the approval untouched");
    }

    function test_intakePriceAboveShare_reverts_noCharge() public {
        intake.setPrice(esc.ACTION(), address(imd), 5e17 + 1);
        vm.startPrank(ALICE);
        imd.approve(address(esc), 1e18);
        vm.expectRevert(abi.encodeWithSelector(ImdPicksEscrow.IntakePriceAboveShare.selector, 5e17 + 1));
        esc.pay("x", 1, BODY);
        vm.stopPrank();
        assertEq(imd.balanceOf(ALICE), 100e18, "no charge");
    }

    function test_intakeNotSelling_reverts() public {
        intake.setPrice(esc.ACTION(), address(imd), 0);
        vm.startPrank(ALICE);
        imd.approve(address(esc), 1e18);
        vm.expectRevert(abi.encodeWithSelector(ImdPicksEscrow.IntakePriceAboveShare.selector, 0));
        esc.pay("x", 1, BODY);
        vm.stopPrank();
    }

    function test_intakePriceBelowShare_stillFundsHalf() public {
        intake.setPrice(esc.ACTION(), address(imd), 1e17);
        _pay(ALICE, "x");
        assertEq(imd.balanceOf(TREASURY), 5e17, "always exactly 0.5 to the Swarm");
    }

    function test_feeOnTransferToken_rejected() public {
        imd.setFee(10); // 0.1%
        vm.startPrank(ALICE);
        imd.approve(address(esc), 1e18);
        vm.expectRevert(abi.encodeWithSelector(ImdPicksEscrow.TokenTransferMismatch.selector, 1e18, 1e18 - 1e15));
        esc.pay("x", 1, BODY);
        vm.stopPrank();
    }

    function test_falseReturningToken_rejected() public {
        imd.setReturnFalse(true);
        vm.startPrank(ALICE);
        imd.approve(address(esc), 1e18);
        vm.expectRevert(ImdPicksEscrow.TokenCallFailed.selector);
        esc.pay("x", 1, BODY);
        vm.stopPrank();
    }

    function test_failedTransferToRecipient_revertsWholeSettle() public {
        (bytes32 orderId, bytes32 requestId) = _pay(ALICE, "x");
        _deliver(requestId);
        imd.setBlocked(W2);
        vm.expectRevert(ImdPicksEscrow.TokenCallFailed.selector);
        esc.settle(orderId);
        assertEq(imd.balanceOf(BURN), 0, "atomic: burn rolled back");
        assertEq(imd.balanceOf(address(esc)), 5e17, "escrow intact");
        assertEq(_status(orderId), 2, "still Delivered; settle can be retried");
        imd.setBlocked(address(0));
        esc.settle(orderId);
        assertEq(imd.balanceOf(W2), 125e15, "settled after recovery");
    }

    function test_reentrancy_viaTokenHook_blocked() public {
        (bytes32 orderId, bytes32 requestId) = _pay(ALICE, "x");
        _deliver(requestId);
        // The first transfer inside settle calls back into settle: the guard stops it.
        imd.setHook(address(esc), abi.encodeCall(ImdPicksEscrow.settle, (orderId)));
        esc.settle(orderId);
        assertTrue(!imd.hookResult(), "re-entrant settle failed");
        assertEq(imd.balanceOf(BURN), 25e16, "paid once");
        assertEq(imd.balanceOf(W1) + imd.balanceOf(W2), 25e16, "paid once");
    }

    function test_reentrancy_refundDuringPay_blocked() public {
        imd.setHook(address(esc), abi.encodeCall(ImdPicksEscrow.refund, (bytes32(0))));
        _pay(ALICE, "x");
        assertTrue(!imd.hookResult(), "re-entrant call failed");
    }

    // ------------------------------------------------------------ unauthorized access

    function test_callbacks_onlyIntake() public {
        (, bytes32 requestId) = _pay(ALICE, "x");
        vm.prank(BOB);
        vm.expectRevert(ImdPicksEscrow.NotIntake.selector);
        esc.onResult(requestId, bytes32(uint256(1)), "ipfs://fake");
        vm.prank(W1); // not even a developer wallet
        vm.expectRevert(ImdPicksEscrow.NotIntake.selector);
        esc.onFailure(requestId, 2, bytes32(0), 0, 0, "");
    }

    function test_retry_onlyPayer() public {
        (bytes32 orderId, bytes32 requestId) = _pay(ALICE, "x");
        _fail(requestId, 2);
        vm.startPrank(BOB);
        imd.approve(address(esc), 5e17);
        vm.expectRevert(ImdPicksEscrow.NotPayer.selector);
        esc.retry(orderId, BODY);
        vm.stopPrank();
    }

    function test_noAdminSurface() public view {
        // The contract has no owner and no withdraw/sweep/setter; a direct transfer of IMD to it
        // cannot be taken by anyone, including the developers.
        (bool ok,) = address(esc).staticcall(abi.encodeWithSignature("owner()"));
        assertTrue(!ok, "no owner()");
    }

    // ------------------------------------------------------------ failure, recovery, refunds

    function test_failure_refundToPayer_byAnyone() public {
        (bytes32 orderId, bytes32 requestId) = _pay(ALICE, "x");
        _fail(requestId, 2);
        assertTrue(intake.lastDelivered(), "failure callback delivered");
        assertEq(_status(orderId), 3, "Failed");
        vm.prank(BOB);
        esc.refund(orderId);
        assertEq(imd.balanceOf(ALICE), 99e18 + 5e17, "payer got 0.5 back");
        assertEq(imd.balanceOf(BOB), 100e18, "caller got nothing");
        assertEq(imd.balanceOf(BURN) + imd.balanceOf(W1) + imd.balanceOf(W2), 0, "nothing burned or distributed");
        assertEq(_status(orderId), 5, "Refunded");
        vm.expectRevert(ImdPicksEscrow.NotRefundable.selector);
        esc.refund(orderId);
    }

    function test_refusal_status1_refundable() public {
        (bytes32 orderId, bytes32 requestId) = _pay(ALICE, "x");
        _fail(requestId, 1);
        assertEq(esc.getOrder(orderId).failStatus, 1, "refused");
        esc.refund(orderId);
        assertEq(_status(orderId), 5, "Refunded");
    }

    function test_refund_beforeTimeout_reverts_afterTimeout_ok() public {
        (bytes32 orderId,) = _pay(ALICE, "x");
        vm.expectRevert(ImdPicksEscrow.NotRefundable.selector);
        esc.refund(orderId);
        vm.warp(block.timestamp + 3 days);
        vm.expectRevert(ImdPicksEscrow.NotRefundable.selector);
        esc.refund(orderId);
        vm.warp(block.timestamp + 1);
        (bool ok, bool timedOut) = esc.refundable(orderId);
        assertTrue(ok && timedOut, "timeout refund open");
        esc.refund(orderId);
        assertEq(imd.balanceOf(ALICE), 99e18 + 5e17, "refunded");
    }

    function test_deliveredOrder_notRefundable() public {
        (bytes32 orderId, bytes32 requestId) = _pay(ALICE, "x");
        _deliver(requestId);
        vm.warp(block.timestamp + 30 days);
        vm.expectRevert(ImdPicksEscrow.NotRefundable.selector);
        esc.refund(orderId);
    }

    function test_lateResult_afterTimeoutRefund_ignored() public {
        (bytes32 orderId, bytes32 requestId) = _pay(ALICE, "x");
        vm.warp(block.timestamp + 4 days);
        esc.refund(orderId);
        _deliver(requestId);
        assertTrue(intake.lastDelivered(), "callback did not revert");
        assertEq(_status(orderId), 5, "stays Refunded");
        vm.expectRevert(abi.encodeWithSelector(ImdPicksEscrow.WrongStatus.selector, ImdPicksEscrow.Status.Refunded));
        esc.settle(orderId);
    }

    function test_failureWithoutArgs_noCallback_timeoutRefund() public {
        (bytes32 orderId, bytes32 requestId) = _pay(ALICE, "x");
        vm.prank(WRITER);
        intake.complete(requestId, 2, bytes32(0), "", ""); // Intake skips the failure hook on empty args
        assertEq(_status(orderId), 1, "still Submitted");
        vm.warp(block.timestamp + 3 days + 1);
        esc.refund(orderId);
        assertEq(_status(orderId), 5, "Refunded after timeout");
    }

    function test_callbackStarved_timeoutRefund() public {
        intake.setCallbackGas(1_000); // the Intake owner lowers the stipend
        (bytes32 orderId, bytes32 requestId) = _pay(ALICE, "x");
        _deliver(requestId);
        assertTrue(!intake.lastDelivered(), "callback ran out of gas");
        vm.warp(block.timestamp + 3 days + 1);
        esc.refund(orderId);
        assertEq(imd.balanceOf(ALICE), 99e18 + 5e17, "customer protected");
    }

    function _rerun(address who, bytes32 orderId) internal returns (bytes32 id) {
        vm.startPrank(who);
        imd.approve(address(esc), 5e17);
        id = esc.retry(orderId, BODY);
        vm.stopPrank();
    }

    function test_retry_success_keepsFullAllocation() public {
        (bytes32 orderId, bytes32 first) = _pay(ALICE, "x");
        _fail(first, 2);
        bytes32 second = _rerun(ALICE, orderId);
        assertTrue(second != first, "new request id");
        assertEq(esc.orderOfRequest(second), orderId, "indexed");
        assertEq(imd.balanceOf(TREASURY), 1e18, "two Swarm jobs at 0.5 each");
        assertEq(imd.balanceOf(ALICE), 985e17, "customer paid 1 + 0.5 for the re-run");
        assertEq(esc.totalEscrowed(), 5e17, "escrow untouched by the re-run");
        assertEq(imd.allowance(ALICE, address(esc)), 0, "exact approval consumed");
        _deliver(second);
        assertEq(_status(orderId), 2, "Delivered");
        esc.settle(orderId);
        assertEq(imd.balanceOf(BURN), 25e16, "burn 0.250");
        assertEq(imd.balanceOf(W1), 125e15, "w1 0.125");
        assertEq(imd.balanceOf(W2), 125e15, "w2 0.125");
        assertEq(esc.totalEscrowed(), 0, "no escrow");
        assertEq(esc.totalPaid(), 15e17, "paid");
        assertEq(esc.totalRerunPaid(), 5e17, "rerun paid");
    }

    function test_retry_unfunded_reverts_refundStays() public {
        (bytes32 orderId, bytes32 first) = _pay(ALICE, "x");
        _fail(first, 2);
        vm.prank(ALICE); // no approval for the re-run
        vm.expectRevert(ImdPicksEscrow.TokenCallFailed.selector);
        esc.retry(orderId, BODY);
        assertEq(_status(orderId), 3, "still Failed");
        esc.refund(orderId);
        assertEq(imd.balanceOf(ALICE), 99e18 + 5e17, "half refunded");
    }

    function test_retry_twice_reverts_and_secondFailure_refundable() public {
        (bytes32 orderId, bytes32 first) = _pay(ALICE, "x");
        _fail(first, 2);
        bytes32 second = _rerun(ALICE, orderId);
        _fail(second, 2);
        vm.startPrank(ALICE);
        imd.approve(address(esc), 5e17);
        vm.expectRevert(ImdPicksEscrow.AlreadyRetried.selector);
        esc.retry(orderId, BODY);
        vm.stopPrank();
        esc.refund(orderId);
        assertEq(imd.balanceOf(ALICE), 99e18, "1.5 paid, 0.5 escrow returned after the failed re-run");
    }

    function test_retry_timeout_refundable() public {
        (bytes32 orderId, bytes32 first) = _pay(ALICE, "x");
        _fail(first, 2);
        _rerun(ALICE, orderId);
        vm.warp(block.timestamp + 3 days + 1);
        (bool ok, bool timedOut) = esc.refundable(orderId);
        assertTrue(ok && timedOut, "timeout refund after re-run");
        esc.refund(orderId);
        assertEq(imd.balanceOf(ALICE), 985e17 + 5e17, "escrow half returned");
    }

    function test_staleCallback_forOldRequest_ignored() public {
        (bytes32 orderId, bytes32 first) = _pay(ALICE, "x");
        _fail(first, 2);
        _rerun(ALICE, orderId);
        // A forged/late callback for the first request cannot mark the retried order delivered.
        vm.prank(address(intake));
        esc.onResult(first, bytes32(uint256(7)), "ipfs://late");
        assertEq(_status(orderId), 1, "still Submitted on the second request");
    }

    function test_lateCallback_afterTimeoutRefund_ignored() public {
        (bytes32 orderId, bytes32 requestId) = _pay(ALICE, "x");
        vm.warp(block.timestamp + 3 days + 1);
        esc.refund(orderId);
        vm.prank(address(intake));
        esc.onResult(requestId, bytes32(uint256(7)), "ipfs://late");
        assertEq(_status(orderId), 5, "still Refunded");
    }

    function test_unknownRequestCallback_ignored() public {
        vm.prank(address(intake));
        esc.onResult(bytes32(uint256(123)), bytes32(0), "");
        vm.prank(address(intake));
        esc.onFailure(bytes32(uint256(123)), 2, bytes32(0), 0, 0, "");
    }

    function test_settle_unknownOrder_reverts() public {
        vm.expectRevert(abi.encodeWithSelector(ImdPicksEscrow.UnknownOrder.selector, bytes32(uint256(9))));
        esc.settle(bytes32(uint256(9)));
    }

    // ------------------------------------------------------------ fuzz

    function testFuzz_pay_anyValidInput(bytes32 cid, uint8 events, uint16 len, uint256 approveExtra) public {
        events = uint8(bound(events, 1, 14));
        len = uint16(bound(len, 1, 16_384));
        approveExtra = bound(approveExtra, 0, 50e18);
        vm.startPrank(ALICE);
        imd.approve(address(esc), 1e18 + approveExtra);
        (bytes32 orderId,) = esc.pay(cid, events, new bytes(len));
        vm.stopPrank();
        assertEq(imd.balanceOf(ALICE), 99e18, "exactly 1 IMD");
        assertEq(imd.allowance(ALICE, address(esc)), approveExtra, "allowance math");
        assertEq(esc.getOrder(orderId).events, events, "events");
        assertEq(imd.allowance(address(esc), address(intake)), 0, "no standing intake allowance");
    }

    function testFuzz_invalidEvents_revert(uint8 events) public {
        vm.assume(events == 0 || events > 14);
        vm.startPrank(ALICE);
        imd.approve(address(esc), 1e18);
        vm.expectRevert(abi.encodeWithSelector(ImdPicksEscrow.BadEventCount.selector, events));
        esc.pay("x", events, BODY);
        vm.stopPrank();
    }

    function testFuzz_outcomes_conserveValue(uint8 n, uint256 seed) public {
        n = uint8(bound(n, 1, 20));
        uint256 delivered;
        uint256 refunded;
        for (uint256 i; i < n; i++) {
            uint256 r = uint256(keccak256(abi.encode(seed, i)));
            (bytes32 orderId, bytes32 requestId) = _pay(i % 2 == 0 ? ALICE : BOB, bytes32(i));
            if (r % 3 == 0) {
                _deliver(requestId);
                esc.settle(orderId);
                delivered++;
            } else if (r % 3 == 1) {
                _fail(requestId, uint8(1 + (r >> 8) % 2));
                esc.refund(orderId);
                refunded++;
            }
        }
        assertEq(imd.balanceOf(TREASURY), uint256(n) * 5e17, "swarm funded per order");
        assertEq(imd.balanceOf(BURN), delivered * 25e16, "burn");
        assertEq(imd.balanceOf(W1), delivered * 125e15, "w1");
        assertEq(imd.balanceOf(W2), imd.balanceOf(W1), "50/50");
        assertEq(imd.balanceOf(address(esc)), (uint256(n) - delivered - refunded) * 5e17, "escrow");
        assertEq(imd.balanceOf(ALICE) + imd.balanceOf(BOB), 200e18 - uint256(n) * 1e18 + refunded * 5e17, "customers");
    }
}
