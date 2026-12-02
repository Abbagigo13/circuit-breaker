// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.29;

/// @title DestinationVaultGuard
/// @notice Destination-chain emergency circuit breaker & auto-fuel receiver authenticated via Reactive Callback Proxy
/// @dev On Base Sepolia (84532), set callbackProxy = 0x476F44b11F5C942c58f4c8E3d0300E5710743585
contract DestinationVaultGuard {
    address public owner;
    address public immutable callbackProxy;
    address public authorizedController;

    bool public circuitOpen;
    uint256 public totalTrips;
    bytes32 public lastTripRuleId;
    uint256 public lastOriginBlock;
    bytes32 public lastOriginTxHash;

    event CircuitBreakerTripped(
        bytes32 indexed ruleId,
        uint256 indexed originBlock,
        bytes32 originTxHash,
        uint256 trippedAt
    );
    event CircuitBreakerReset(address indexed resetBy, uint256 resetAt);
    event AutoFuelReceived(address indexed target, uint256 amountWei);

    modifier onlyOwner() {
        require(msg.sender == owner, "VaultGuard: unauthorized");
        _;
    }

    modifier onlyCallbackProxy(address senderId) {
        require(msg.sender == callbackProxy, "VaultGuard: invalid callback proxy");
        if (authorizedController != address(0)) {
            require(senderId == authorizedController, "VaultGuard: untrusted controller");
        }
        _;
    }

    constructor(address _callbackProxy, address _authorizedController) {
        require(_callbackProxy != address(0), "VaultGuard: zero proxy");
        owner = msg.sender;
        callbackProxy = _callbackProxy;
        authorizedController = _authorizedController;
    }

    /// @notice Invoked automatically by Reactive Omni via the destination Callback Proxy
    function emergencyTrip(
        address senderId,
        bytes32 ruleId,
        uint256 originBlock,
        bytes32 originTxHash
    ) external onlyCallbackProxy(senderId) {
        circuitOpen = true;
        totalTrips += 1;
        lastTripRuleId = ruleId;
        lastOriginBlock = originBlock;
        lastOriginTxHash = originTxHash;

        emit CircuitBreakerTripped(ruleId, originBlock, originTxHash, block.timestamp);
    }

    /// @notice Optional destination gas reserve receiver
    function receiveAutoFuel(address target, uint256 amountWei) external payable {
        require(msg.sender == callbackProxy || msg.sender == owner, "VaultGuard: invalid callback proxy");
        emit AutoFuelReceived(target, amountWei);
    }

    /// @notice Governance action to re-arm the vault after mitigating the upstream anomaly
    function resetBreaker() external onlyOwner {
        circuitOpen = false;
        emit CircuitBreakerReset(msg.sender, block.timestamp);
    }

    function setAuthorizedController(address _controller) external onlyOwner {
        authorizedController = _controller;
    }
}
