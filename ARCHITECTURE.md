# System Architecture (`ARCHITECTURE.md`): Circuit Breaker

## 1. High-Level Topology
Circuit Breaker eliminates off-chain keeper servers by anchoring both **gas continuity** and **emergency circuit breaking** directly inside a single Reactive Omni smart contract on Lasna (`5318007`), paired with a lightweight Express + React observability console.

```text
+-----------------------+          +----------------------------------+          +---------------------------+
|  Origin Chain         |          |  Reactive Omni (Lasna 5318007)   |          |  Destination Chain        |
|  Base Sepolia (84532) |          |  CometBFT (~1s, Instant Finality)|          |  Base / Unichain Sepolia  |
+-----------------------+          +----------------------------------+          +---------------------------+
|                       |          |                                  |          |                           |
| Protected Protocol    |  Event   | SystemContract (0x8888...8888)   | Callback | Callback Proxy            |
| emits Paused() or     | -------> |   -> Controller.react()          | -------> | (0x476F...3585 on Base)   |
| DrainThreshold()      |  Log     |   -> Unified State Check         |  Payload |   -> DestinationVaultGuard|
|                       |          |   -> Auto-Fuel / Trip Dispatch   |          |      .emergencyTrip()     |
+-----------------------+          +----------------------------------+          +---------------------------+
                                                    ^
                                                    | JSON-RPC (ethers v6)
                                                    v
                                   +----------------------------------+
                                   | Circuit Breaker Control Plane    |
                                   | Express API (/api/*) + React UI  |
                                   +----------------------------------+
```

---

## 2. Why Reactive Omni's Upgrade Changes This Architecture
In legacy Reactive Network builds, contracts spanned a split-brain boundary between the main chain and the isolated ReactVM (RVM). Under **Reactive Omni**:
* **Single Unified State:** The Circuit Breaker controller (`RelayGuardController.sol`) stores guard rules, cooldown timestamps, fuel reserves, and tripped status in standard Solidity storage slots accessible to both user admin transactions and `react(LogRecord)` calls.
* **Instant Finality Safety:** Because CometBFT commits blocks permanently in ~1s without reorgs, the Circuit Breaker controller never triggers a false-positive cross-chain `emergencyTrip` callback due to an orphaned origin-side Reactive block.

---

## 3. Core Smart Contract Components
1. **Circuit Breaker Controller (`contracts/RelayGuardController.sol` on Reactive Lasna `5318007`):**
   * Inherits Reactive Omni system interfaces (`0x8888888888888888888888888888888888888888`).
   * **Auto-Fuel Engine:** Tracks registered contract gas reserves; when CRON ticks or balance alerts fire below `minReserveWei`, dispatches `refillAmountWei` up to a per-epoch cap.
   * **Circuit Breaker Engine:** Maps `(originChainId, originContract, topic0)` to a `BreakerPolicy` struct (`destinationChainId`, `destinationGuard`, `gasLimit`, `cooldownSec`, `tripped`). Invokes `Callback` with ABI-encoded `emergencyTrip(bytes32 ruleId, uint256 originBlock, bytes32 originTxHash)`.
2. **`DestinationVaultGuard.sol` (Deployed on Base Sepolia `84532` / Unichain Sepolia `1301`):**
   * Enforces `onlyCallbackProxy` modifier verifying `msg.sender == CALLBACK_PROXY` and validating the embedded `rvmId` / sender address passed by Reactive Omni.
   * Exposes `emergencyTrip(...)` to atomically set `circuitOpen = true` and halt downstream vault deposits/withdrawals until governance explicitly calls `resetBreaker()`.

---

## 4. Control Plane & Verification Backend (`server.ts`)
* Queries live `eth_blockNumber`, `eth_getBalance`, and `eth_getTransactionReceipt` over JSON-RPC using `ethers` v6.
* Stores guard configurations and 3-hop audit traces in `data/sentinel-store.json`.
* Encodes real Solidity calldata via `ethers.Interface` so operators can preview exact callback bytes before deploying rules on-chain.
