// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.29;

import { IReactive, ISystemContract, LogRecord } from "./interfaces/IReactiveOmni.sol";

/// @title RelayGuardController
/// @notice Unified single-environment Reactive Omni contract combining:
///         1) Auto-Fuel reserve management for Reactive contracts
///         2) Cross-chain anomaly circuit breaker dispatching authenticated Callbacks
contract RelayGuardController is IReactive {
    address public constant SYSTEM_CONTRACT = 0x8888888888888888888888888888888888888888;
    uint256 public constant REACTIVE_IGNORE = 0xa65f96fc951c35ead38878e0f0b7a3c744a6f5ccc1476b313353ce31712313ad;

    address public owner;

    struct FuelPolicy {
        address targetContract;
        uint256 minReserveWei;
        uint256 refillAmountWei;
        uint64 cooldownSec;
        uint64 lastRefillAt;
        bool active;
    }

    struct BreakerRule {
        uint256 originChainId;
        address originContract;
        uint256 topic0;
        uint256 destinationChainId;
        address destinationGuard;
        uint64 callbackGasLimit;
        uint64 cooldownSec;
        uint64 lastTrippedAt;
        bool active;
    }

    mapping(bytes32 => FuelPolicy) public fuelPolicies;
    bytes32[] public fuelPolicyIds;

    mapping(bytes32 => BreakerRule) public breakerRules;
    bytes32[] public breakerRuleIds;

    event FuelPolicyRegistered(bytes32 indexed policyId, address indexed targetContract, uint256 minReserveWei, uint256 refillAmountWei);
    event AutoFuelExecuted(bytes32 indexed policyId, address indexed targetContract, uint256 refillAmountWei, uint256 remainingBalance);
    event BreakerRuleRegistered(bytes32 indexed ruleId, uint256 originChainId, address originContract, uint256 topic0, uint256 destinationChainId, address destinationGuard);
    event CircuitBreakerDispatched(bytes32 indexed ruleId, uint256 indexed originChainId, uint256 originBlock, bytes32 originTxHash, address destinationGuard);

    modifier onlyOwner() {
        require(msg.sender == owner, "RelayGuard: unauthorized");
        _;
    }

    modifier onlySystem() {
        require(msg.sender == SYSTEM_CONTRACT || msg.sender == owner, "RelayGuard: system only");
        _;
    }

    constructor() payable {
        owner = msg.sender;
    }

    receive() external payable {}

    /// @notice Register or update an Auto-Fuel reserve threshold for a Reactive contract
    function registerFuelPolicy(
        address targetContract,
        uint256 minReserveWei,
        uint256 refillAmountWei,
        uint64 cooldownSec
    ) external onlyOwner returns (bytes32 policyId) {
        require(targetContract != address(0), "RelayGuard: zero target");
        require(refillAmountWei > 0, "RelayGuard: zero refill");

        policyId = keccak256(abi.encodePacked(targetContract));
        if (fuelPolicies[policyId].targetContract == address(0)) {
            fuelPolicyIds.push(policyId);
        }

        fuelPolicies[policyId] = FuelPolicy({
            targetContract: targetContract,
            minReserveWei: minReserveWei,
            refillAmountWei: refillAmountWei,
            cooldownSec: cooldownSec,
            lastRefillAt: 0,
            active: true
        });

        emit FuelPolicyRegistered(policyId, targetContract, minReserveWei, refillAmountWei);
    }

    /// @notice Register a cross-chain Circuit Breaker subscription on Reactive Omni
    function registerBreakerRule(
        uint256 originChainId,
        address originContract,
        uint256 topic0,
        uint256 destinationChainId,
        address destinationGuard,
        uint64 callbackGasLimit,
        uint64 cooldownSec
    ) external onlyOwner returns (bytes32 ruleId) {
        require(originContract != address(0) && destinationGuard != address(0), "RelayGuard: zero address");

        ruleId = keccak256(abi.encodePacked(originChainId, originContract, topic0));
        if (breakerRules[ruleId].originContract == address(0)) {
            breakerRuleIds.push(ruleId);
        }

        breakerRules[ruleId] = BreakerRule({
            originChainId: originChainId,
            originContract: originContract,
            topic0: topic0,
            destinationChainId: destinationChainId,
            destinationGuard: destinationGuard,
            callbackGasLimit: callbackGasLimit,
            cooldownSec: cooldownSec,
            lastTrippedAt: 0,
            active: true
        });

        ISystemContract(SYSTEM_CONTRACT).subscribe(
            originChainId,
            originContract,
            topic0,
            REACTIVE_IGNORE,
            REACTIVE_IGNORE,
            REACTIVE_IGNORE
        );

        emit BreakerRuleRegistered(ruleId, originChainId, originContract, topic0, destinationChainId, destinationGuard);
    }

    /// @notice Evaluates Auto-Fuel reserves across all active policies (callable via CRON or manual sweep)
    function sweepAutoFuel() public {
        uint256 len = fuelPolicyIds.length;
        for (uint256 i = 0; i < len; i++) {
            bytes32 policyId = fuelPolicyIds[i];
            FuelPolicy storage policy = fuelPolicies[policyId];
            if (!policy.active) continue;
            if (block.timestamp < uint256(policy.lastRefillAt) + uint256(policy.cooldownSec)) continue;

            uint256 currentBal = policy.targetContract.balance;
            if (currentBal < policy.minReserveWei && address(this).balance >= policy.refillAmountWei) {
                policy.lastRefillAt = uint64(block.timestamp);
                (bool sent, ) = payable(policy.targetContract).call{ value: policy.refillAmountWei }("");
                if (sent) {
                    emit AutoFuelExecuted(policyId, policy.targetContract, policy.refillAmountWei, address(this).balance);
                }
            }
        }
    }

    /// @notice Invoked by Reactive Omni SystemContract in ~1s instant finality when a subscribed origin log fires
    function react(LogRecord calldata log) external override onlySystem {
        // 1) Piggyback Auto-Fuel reserve sweep on every reactive execution
        sweepAutoFuel();

        // 2) Match incoming log against unified-state Circuit Breaker rules
        bytes32 ruleId = keccak256(abi.encodePacked(log.chain_id, log._contract, log.topic_0));
        BreakerRule storage rule = breakerRules[ruleId];
        if (!rule.active) return;
        if (block.timestamp < uint256(rule.lastTrippedAt) + uint256(rule.cooldownSec)) return;

        rule.lastTrippedAt = uint64(block.timestamp);

        bytes memory payload = abi.encodeWithSignature(
            "emergencyTrip(address,bytes32,uint256,bytes32)",
            address(this), // authenticates this Reactive controller as senderId on DestinationVaultGuard
            ruleId,
            log.block_number,
            bytes32(log.tx_hash)
        );

        emit Callback(
            rule.destinationChainId,
            rule.destinationGuard,
            rule.callbackGasLimit,
            payload
        );

        emit CircuitBreakerDispatched(
            ruleId,
            log.chain_id,
            log.block_number,
            bytes32(log.tx_hash),
            rule.destinationGuard
        );
    }
}
