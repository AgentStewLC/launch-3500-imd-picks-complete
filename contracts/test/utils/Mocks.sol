// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IIntake} from "../../src/Interfaces.sol";

/// @notice OpenZeppelin-v5-shaped ERC-20 placed at the IMD address with vm.etch in unit tests.
/// Behaviour switches let tests model hostile or broken tokens: a transfer fee, a `false` return,
/// a hook that re-enters the escrow, and a recipient that refuses.
contract MockIMD {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    uint256 public totalSupply;
    uint256 public feeBps; // fee taken from every transfer, sent nowhere (models fee-on-transfer)
    bool public returnFalse; // transfer/transferFrom return false without moving anything
    address public blocked; // transfers to this address revert
    address public hookTarget; // called on every transfer (models a token with hooks)
    bytes public hookData;
    bool public hookResult;

    error ERC20InvalidReceiver(address);
    error ERC20InsufficientBalance(address, uint256, uint256);
    error ERC20InsufficientAllowance(address, uint256, uint256);

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    function decimals() external pure returns (uint8) {
        return 18;
    }

    function mint(address to, uint256 v) external {
        balanceOf[to] += v;
        totalSupply += v;
        emit Transfer(address(0), to, v);
    }

    function setFee(uint256 bps) external {
        feeBps = bps;
    }

    function setReturnFalse(bool v) external {
        returnFalse = v;
    }

    function setBlocked(address a) external {
        blocked = a;
    }

    function setHook(address t, bytes calldata d) external {
        hookTarget = t;
        hookData = d;
    }

    function approve(address s, uint256 v) external returns (bool) {
        allowance[msg.sender][s] = v;
        emit Approval(msg.sender, s, v);
        return true;
    }

    function transfer(address to, uint256 v) external returns (bool) {
        if (returnFalse) return false;
        _move(msg.sender, to, v);
        return true;
    }

    function transferFrom(address f, address to, uint256 v) external returns (bool) {
        if (returnFalse) return false;
        uint256 a = allowance[f][msg.sender];
        if (a < v) revert ERC20InsufficientAllowance(msg.sender, a, v);
        if (a != type(uint256).max) allowance[f][msg.sender] = a - v;
        _move(f, to, v);
        return true;
    }

    function _move(address f, address to, uint256 v) internal {
        if (to == address(0) || to == blocked) revert ERC20InvalidReceiver(to);
        uint256 b = balanceOf[f];
        if (b < v) revert ERC20InsufficientBalance(f, b, v);
        uint256 fee = (v * feeBps) / 10_000;
        balanceOf[f] = b - v;
        balanceOf[to] += v - fee;
        totalSupply -= fee;
        emit Transfer(f, to, v - fee);
        if (hookTarget != address(0)) {
            address t = hookTarget;
            hookTarget = address(0); // one shot
            (bool ok,) = t.call(hookData);
            hookResult = ok;
        }
    }
}

/// @notice Faithful model of IdentityMD Intake v2's request/complete paths (same checks, same
/// forwarding to payTo, same fixed-stipend callback with the outcome recorded, not trusted).
contract MockIntake {
    struct Request {
        address payer;
        address callbackTarget;
        bytes4 callbackSelector;
        bool completed;
    }

    address public payTo;
    address public writer;
    uint64 public callbackGas;
    uint256 public nonce;
    mapping(bytes32 => mapping(address => uint256)) public priceOf;
    mapping(bytes32 => Request) public requests;
    mapping(bytes32 => bytes4) public failureSelectorOf;
    bool public lastDelivered;

    error ActionNotSold(bytes32 action, address asset);
    error PriceNotMet(uint256 price, uint256 amount);
    error NotWriter();
    error AlreadyCompleted(bytes32);
    error UnknownRequest(bytes32);

    event Requested(
        bytes32 indexed requestId, address indexed payer, bytes32 indexed action, bytes body, address callbackTarget, bytes4 callbackSelector, address asset, uint256 amount
    );
    event Completed(bytes32 indexed requestId, uint8 status, bytes32 resultHash, string uri, bool delivered);

    function init(address payTo_, address writer_) external {
        payTo = payTo_;
        writer = writer_;
        callbackGas = 200_000;
    }

    function setPrice(bytes32 action, address asset, uint256 amount) external {
        priceOf[action][asset] = amount;
    }

    function setCallbackGas(uint64 g) external {
        callbackGas = g;
    }

    function requestWithFailure(bytes32 action, bytes calldata body, IIntake.Callback calldata cb, bytes4 onFailure, address asset, uint256 amount)
        external
        payable
        returns (bytes32 requestId)
    {
        uint256 price = priceOf[action][asset];
        if (price == 0) revert ActionNotSold(action, asset);
        if (amount < price) revert PriceNotMet(price, amount);
        require(body.length > 0 && body.length <= 16_384, "body");
        requestId = keccak256(abi.encode(block.chainid, address(this), ++nonce));
        requests[requestId] = Request(msg.sender, cb.target, cb.selector, false);
        if (onFailure != bytes4(0)) failureSelectorOf[requestId] = onFailure;
        (bool ok, bytes memory ret) = asset.call(abi.encodeWithSignature("transferFrom(address,address,uint256)", msg.sender, payTo, amount));
        require(ok && (ret.length == 0 || abi.decode(ret, (bool))), "SafeERC20FailedOperation");
        emit Requested(requestId, msg.sender, action, body, cb.target, cb.selector, asset, amount);
    }

    function complete(bytes32 requestId, uint8 status, bytes32 resultHash, string calldata uri, bytes calldata args) external {
        if (msg.sender != writer) revert NotWriter();
        Request storage s = requests[requestId];
        if (s.payer == address(0)) revert UnknownRequest(requestId);
        if (s.completed) revert AlreadyCompleted(requestId);
        s.completed = true;
        bytes4 selector = s.callbackSelector;
        if (status != 0) {
            selector = failureSelectorOf[requestId];
            if (selector != bytes4(0) && args.length != 0) {
                require(args.length >= 64 && bytes32(args[0:32]) == requestId && uint256(bytes32(args[32:64])) == status, "FailureArgsMismatch");
            } else {
                selector = bytes4(0);
            }
        }
        bool delivered;
        if ((status == 0 || selector != bytes4(0)) && s.callbackTarget != address(0)) {
            uint256 stipend = callbackGas;
            bytes memory data = bytes.concat(selector, args);
            address target = s.callbackTarget;
            if (target.code.length > 0) {
                assembly ("memory-safe") {
                    delivered := call(stipend, target, 0, add(data, 0x20), mload(data), 0, 0)
                }
            }
        }
        lastDelivered = delivered;
        emit Completed(requestId, status, resultHash, uri, delivered);
    }
}
