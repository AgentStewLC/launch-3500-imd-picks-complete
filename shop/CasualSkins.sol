// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface IMDToken {
    function balanceOf(address account) external view returns (uint256);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// Permanent non-transferable casual skins; no wagers, admin, royalty or pot.
contract CasualSkins {
    IMDToken public constant token = IMDToken(0xD34a99Bc0f67aE1bbd63C660e6d0b0dd03E263B7);
    address public constant beneficiary = 0x83027AD9d0D5374335086c539dADD1db983441B0;
    address public constant burnSink = 0x000000000000000000000000000000000000dEaD;
    uint256 public constant price = 2 ether; // IMD base units, never ETH
    mapping(address => uint256) public owned;
    uint256 public totalBurned;
    bool private busy;
    event Purchased(address indexed buyer, uint8 indexed skin, uint256 sinkAmount, uint256 developerAmount);

    function buy(uint8 skin) external {
        require(block.chainid == 1 && !busy, "unavailable");
        require(skin >= 1 && skin <= 20, "invalid skin");
        require(msg.sender != beneficiary && msg.sender != burnSink, "recipient");
        uint256 bit = uint256(1) << skin;
        require(owned[msg.sender] & bit == 0, "already owned");
        busy = true;
        owned[msg.sender] |= bit;
        uint256 half = price / 2;
        uint256 start = token.balanceOf(msg.sender);
        uint256 sinkBefore = token.balanceOf(burnSink);
        uint256 devBefore = token.balanceOf(beneficiary);
        require(token.transferFrom(msg.sender, burnSink, half), "sink transfer");
        require(token.transferFrom(msg.sender, beneficiary, half), "dev transfer");
        require(token.balanceOf(burnSink) == sinkBefore + half, "sink delta");
        require(token.balanceOf(beneficiary) == devBefore + half, "dev delta");
        require(start == token.balanceOf(msg.sender) + price, "buyer delta");
        totalBurned += half;
        busy = false;
        emit Purchased(msg.sender, skin, half, half);
    }
}
