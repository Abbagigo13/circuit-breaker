export const REACTIVE_OMNI_CONSTANTS = {
  lasnaChainId: 5318007,
  lasnaRpc: 'https://lasna-rpc.rnk.dev/',
  lasnaExplorer: 'https://lasna.reactscan.net',
  systemContract: '0x8888888888888888888888888888888888888888',
  baseSepoliaChainId: 84532,
  baseSepoliaRpc: 'https://sepolia.base.org',
  baseSepoliaCallbackProxy: '0x476F44b11F5C942c58f4c8E3d0300E5710743585',
  baseSepoliaFaucet: '0x2afaFD298b23b62760711756088F75B7409f5967',
  baseSepoliaExplorer: 'https://sepolia.basescan.org',
  unichainSepoliaChainId: 1301,
  unichainSepoliaRpc: 'https://sepolia.unichain.org',
  unichainSepoliaExplorer: 'https://sepolia.uniscan.xyz',
} as const;

export const CONTROLLER_SOLIDITY_SNIPPET = `// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.29;

import { IReactive, ISystemContract, LogRecord } from "./interfaces/IReactiveOmni.sol";

contract RelayGuardController is IReactive {
    address public constant SYSTEM_CONTRACT = 0x8888888888888888888888888888888888888888;
    uint256 public constant REACTIVE_IGNORE = 0xa65f96fc951c35ead38878e0f0b7a3c744a6f5ccc1476b313353ce31712313ad;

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

    // Unified Omni state (no RVM split-brain)
    function react(LogRecord calldata log) external override onlySystem {
        sweepAutoFuel();

        bytes32 ruleId = keccak256(abi.encodePacked(log.chain_id, log._contract, log.topic_0));
        BreakerRule storage rule = breakerRules[ruleId];
        if (!rule.active) return;
        if (block.timestamp < uint256(rule.lastTrippedAt) + uint256(rule.cooldownSec)) return;

        rule.lastTrippedAt = uint64(block.timestamp);
        bytes memory payload = abi.encodeWithSignature(
            "emergencyTrip(address,bytes32,uint256,bytes32)",
            address(this),
            ruleId,
            log.block_number,
            bytes32(log.tx_hash)
        );

        emit Callback(rule.destinationChainId, rule.destinationGuard, rule.callbackGasLimit, payload);
    }
}`;

export const DESTINATION_GUARD_SNIPPET = `// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.29;

contract DestinationVaultGuard {
    address public owner;
    address public immutable callbackProxy; // Base Sepolia: 0x476F44b11F5C942c58f4c8E3d0300E5710743585
    address public authorizedController;
    bool public circuitOpen;

    modifier onlyCallbackProxy(address senderId) {
        require(msg.sender == callbackProxy, "VaultGuard: invalid callback proxy");
        if (authorizedController != address(0)) {
            require(senderId == authorizedController, "VaultGuard: untrusted controller");
        }
        _;
    }

    function emergencyTrip(
        address senderId,
        bytes32 ruleId,
        uint256 originBlock,
        bytes32 originTxHash
    ) external onlyCallbackProxy(senderId) {
        circuitOpen = true;
        emit CircuitBreakerTripped(ruleId, originBlock, originTxHash, block.timestamp);
    }
}`;

export const FOUNDRY_DEPLOY_COMMANDS = `# 1. Fund Reactive Lasna address with lREACT via Base/Ethereum Sepolia faucet:
cast send 0x2afaFD298b23b62760711756088F75B7409f5967 --value 0.05ether --rpc-url https://sepolia.base.org --private-key $PRIVATE_KEY

# 2. Deploy DestinationVaultGuard on Base Sepolia (84532):
forge create contracts/DestinationVaultGuard.sol:DestinationVaultGuard \\
  --rpc-url https://sepolia.base.org \\
  --private-key $PRIVATE_KEY \\
  --constructor-args 0x476F44b11F5C942c58f4c8E3d0300E5710743585 0x0000000000000000000000000000000000000000

# 3. Deploy Circuit Breaker Controller on Reactive Lasna (5318007):
forge create contracts/RelayGuardController.sol:RelayGuardController \\
  --rpc-url https://lasna-rpc.rnk.dev/ \\
  --private-key $PRIVATE_KEY \\
  --value 2ether`;

export const API_ENDPOINTS_SPEC = [
  {
    method: 'GET',
    path: '/api/networks',
    summary: 'Probes live block heights and RPC round-trip latency across Reactive Lasna, Base Sepolia, and Unichain Sepolia.',
    curl: 'curl -s http://localhost:3000/api/networks',
  },
  {
    method: 'GET',
    path: '/api/address-balance?chainId=5318007&address=0x8888...8888',
    summary: 'Queries live eth_getBalance and eth_getCode to inspect contract gas reserves in lREACT or ETH.',
    curl: 'curl -s "http://localhost:3000/api/address-balance?chainId=5318007&address=0x8888888888888888888888888888888888888888"',
  },
  {
    method: 'GET',
    path: '/api/verify-tx?chainId=84532&txHash=0x...',
    summary: 'Fetches eth_getTransactionReceipt on-chain to verify status, block height, gas used, and event count.',
    curl: 'curl -s "http://localhost:3000/api/verify-tx?chainId=84532&txHash=0x..."',
  },
  {
    method: 'POST',
    path: '/api/guards',
    summary: 'Registers a monitored contract rule, computes Keccak256 topic0, and stores Auto-Fuel and Circuit Breaker thresholds.',
    curl: `curl -X POST http://localhost:3000/api/guards -H "Content-Type: application/json" -d '{"name":"Base Vault Shield","reactiveContract":"0x1111111111111111111111111111111111111111","originChainId":84532,"originContract":"0x2222222222222222222222222222222222222222","eventSignature":"Paused(address)","destinationChainId":1301,"destinationGuard":"0x3333333333333333333333333333333333333333","minFuelReact":"1.50","refillAmountReact":"5.00","currentFuelReact":"3.20","cooldownSeconds":300}'`,
  },
  {
    method: 'POST',
    path: '/api/guards/:id/simulate-trip',
    summary: 'Encodes deterministic emergencyTrip() callback calldata via ethers.Interface and logs a 3-hop execution trace.',
    curl: 'curl -X POST http://localhost:3000/api/guards/grd_base_unichain_01/simulate-trip',
  },
  {
    method: 'POST',
    path: '/api/guards/:id/simulate-refuel',
    summary: 'Simulates low-fuel threshold crossing, computes receiveAutoFuel() calldata, and tops up the reserve balance.',
    curl: 'curl -X POST http://localhost:3000/api/guards/grd_base_unichain_01/simulate-refuel',
  },
];

export const FAQ_ITEMS = [
  {
    q: 'How is Reactive Omni different from Omni Network?',
    a: 'Reactive Omni is Reactive Network’s own major upgrade running on Lasna Testnet (Chain ID 5318007) with CometBFT consensus, ~1-second blocks, instant finality, and removal of the separate RVM. Circuit Breaker is built specifically for this single-environment Reactive Omni specification.',
  },
  {
    q: 'Why does removing the RVM matter for Auto-Fuel and Circuit Breakers?',
    a: 'Under legacy Reactive Network, user management calls and react() event handlers operated across a split-brain RVM boundary. With Reactive Omni’s single environment, governance updates (cooldowns, fuel thresholds, active toggles) and react(LogRecord) evaluations read and write the exact same contract storage atomically.',
  },
  {
    q: 'How do destination contracts know a Circuit Breaker callback is authentic?',
    a: 'DestinationVaultGuard enforces an onlyCallbackProxy modifier checking msg.sender against the chain’s official Reactive Callback Proxy (for example, 0x476F44b11F5C942c58f4c8E3d0300E5710743585 on Base Sepolia) as well as the authorized Circuit Breaker controller address.',
  },
  {
    q: 'Does Circuit Breaker require an off-chain bot or cron server to trigger trips?',
    a: 'No. On-chain emergency tripping and Auto-Fuel sweeps run inside the Circuit Breaker controller contract on Reactive Omni. The Express backend in this repo serves solely as a developer control plane for live JSON-RPC inspection, guard registry management, and pre-flight calldata verification.',
  },
  {
    q: 'How do I acquire lREACT on Reactive Lasna for testing?',
    a: 'Send Base Sepolia or Ethereum Sepolia ETH to the official Reactive testnet faucet contract (0x2afaFD298b23b62760711756088F75B7409f5967 on Base Sepolia) to receive lREACT on Chain ID 5318007.',
  },
];
