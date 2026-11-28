// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice The ERC-20 functions the escrow uses on IMD (OpenZeppelin v5 ERC20 / LayerZero OFT).
interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function allowance(address owner, address spender) external view returns (uint256);
    function approve(address spender, uint256 amount) external returns (bool);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @notice The IdentityMD Intake v2 surface the escrow uses (Sourcify-verified at 0xa43e…de82).
interface IIntake {
    struct Callback {
        address target;
        bytes4 selector;
    }

    function priceOf(bytes32 action, address asset) external view returns (uint256);
    function requestWithFailure(
        bytes32 action,
        bytes calldata body,
        Callback calldata callback,
        bytes4 onFailure,
        address asset,
        uint256 amount
    ) external payable returns (bytes32 requestId);
    function complete(bytes32 requestId, uint8 status, bytes32 resultHash, string calldata uri, bytes calldata args) external;
    function writer() external view returns (address);
    function payTo() external view returns (address);
    function callbackGas() external view returns (uint64);
}
