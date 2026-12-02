# Circuit Breaker

**Deterministic Cross-Chain Emergency Circuit Breaker & Auto-Fuel Control Plane built on Reactive Omni**

Circuit Breaker pairs an automated `lREACT` gas reserve regulator with an instant-finality cross-chain trip controller inside a single Reactive Omni Solidity environment—eliminating off-chain cron bots, centralized keepers, and silent subscription stalls.

---

## Why We Built This

Cross-chain DeFi vaults, lending pools, and liquidity protocols face two critical failure modes when relying on reactive automation:

1. **Delayed Incident Response:** When an anomaly event fires on an origin chain (such as `Paused(address)`, an emergency withdrawal spike, or oracle deviation), waiting for off-chain monitoring scripts or centralized relayers introduces latency and single points of failure during active exploits.
2. **Silent Subscription Starvation:** Reactive contracts depend on continuous `lREACT` gas reserves to evaluate incoming logs and dispatch cross-chain callbacks. If a reactive contract's gas balance runs dry unnoticed, critical safety rules stop firing right when they are needed most.

**Circuit Breaker** solves both problems natively on-chain using **Reactive Omni** (`Lasna Testnet`, Chain ID `5318007`) with CometBFT ~1-second instant finality and single-environment Solidity execution—allowing rule updates, reserve sweeps, and cross-chain `emergencyTrip()` callbacks to execute deterministically without off-chain infrastructure.

---

## How It Works

Circuit Breaker operates across a 3-hop deterministic lifecycle:

1. **Origin Signal Detection (Base Sepolia / Unichain Sepolia):**
   - `CircuitBreaker` subscribes to target contract addresses and `topic0` event signatures via the Reactive System Contract (`0x0000000000000000000000000000000000fffFfF`).
   - When a monitored contract emits a matching event on an origin chain (e.g., Base Sepolia `84532`), Reactive Omni captures the log in ~1 second with CometBFT instant finality.
2. **Controller Evaluation & Auto-Fuel Sweep (Reactive Lasna — Chain `5318007`):**
   - `react()` evaluates the incoming log against active breaker rules (`breakerRules(ruleId)`), verifying origin chain ID, contract address, `topic0`, and per-rule `cooldownSec` to prevent duplicate callback storms.
   - Concurrently, `sweepAutoFuel()` inspects registered `fuelPolicyIds` against `minReserveWei` thresholds and dispatches automated `lREACT` top-ups within cooldown bounds so subscriptions never starve.
   - When a breaker rule triggers, the controller ABI-encodes `emergencyTrip(bytes32 ruleId, uint256 originChainId, address originContract, uint256 originBlockNumber)` and emits a cross-chain `Callback` event.
3. **Authenticated Destination Trip (Base Sepolia — Chain `84532`):**
   - The destination chain's **Callback Proxy** (`0x476F44b11F5C942c58f4c8E3d0300E5710743585`) delivers the payload to `DestinationVaultGuard`.
   - `DestinationVaultGuard` enforces dual authentication (`msg.sender == callbackProxy` and `authorizedController == 0xcd8E285b61437EE0AfDdbD5EBA54c1A3ea6FBFb6`), flips `circuitOpen = true`, increments `totalTrips`, and records `lastOriginBlock`.
   - Once remediated, the guard owner calls `resetBreaker()` to restore `circuitOpen = false` (`Armed` state).

---

## Live Verified Deployments & On-Chain Artifacts

| Component | Network | Chain ID | Address / Identifier |
| :--- | :--- | :--- | :--- |
| **CircuitBreaker Controller** | Reactive Lasna | `5318007` | `0xcd8E285b61437EE0AfDdbD5EBA54c1A3ea6FBFb6` |
| **Reactive System Contract** | Reactive Lasna | `5318007` | `0x0000000000000000000000000000000000fffFfF` |
| **Registered Breaker Rule ID** | Reactive Lasna | `5318007` | `0x9c9eb233d06fb91488f6c99e3a1414b232c22fdade66b5ac62c06e74053cfe9c` |
| **Rule Registration Tx** | Reactive Lasna | `5318007` | `0xc0293169f2954cc9850f3533378e87748a00760d276f3ab7ff9ff8928db279a1` (Block `#9710584`) |
| **Registered Fuel Policy ID** | Reactive Lasna | `5318007` | `0x0a8057ca...9d78a6` (`0.1000` min / `0.0100` refill `lREACT`, `60s` cooldown) |
| **DestinationVaultGuard** | Base Sepolia | `84532` | `0xb0b26f1D6DC8D1DdB7123A13B6B16cE7A2175deC` |
| **Base Sepolia Callback Proxy** | Base Sepolia | `84532` | `0x476F44b11F5C942c58f4c8E3d0300E5710743585` |

---

## Architecture & Full-Stack Features

### Smart Contracts (`/contracts`)
* **`CircuitBreaker.sol` (Reactive Lasna):** Manages `registerBreakerRule`, `registerFuelPolicy`, `react()`, `sweepAutoFuel()`, and `Callback` dispatch with cooldown drain protection.
* **`DestinationVaultGuard.sol` (Base Sepolia):** Vault-level circuit breaker with `onlyCallbackProxy` + `authorizedController` verification, `emergencyTrip()`, `resetBreaker()`, and trip telemetry (`circuitOpen`, `totalTrips`, `lastOriginBlock`).

### Control Plane & Full-Stack Dashboard (`React` + `Vite` + `Express` + `ethers`)
* **Live Multi-Chain RPC Telemetry:** Real-time heartbeat probing, block heights, round-trip latency, and `eth_gasPrice` forecasting across Reactive Lasna (`5318007`), Base Sepolia (`84532`), and Unichain Sepolia (`1301`).
* **On-Chain Auto-Discovery (`/api/contract-state`):** Automatically reads `breakerRuleIds` and `fuelPolicyIds` directly from the deployed Lasna controller, resolves linked destination guards on Base Sepolia, and syncs live `circuitOpen()` and `lREACT` reserve states.
* **Control Console & Guard Registry:** Displays live controller fuel reserves (`0.9900 lREACT`), discovered rules/policies with one-click import, and live guard action controls (`Refuel` / `Reset`).
* **Live Contract Balance & Receipt Verifier:** Queries `eth_getBalance`, verifies contract bytecode presence, encodes `emergencyTrip()` callback calldata via `ethers.Interface`, and verifies real on-chain transaction receipts across testnets.

---

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service health check (`circuit-breaker-control-plane`) |
| `GET` | `/api/config` | Resolves active RPC URLs, system contract, controller, and guard addresses |
| `GET` | `/api/contract-state` | Auto-discovers on-chain breaker rules, fuel policies, Lasna `lREACT` balance, and Base Sepolia guard state |
| `GET` | `/api/networks` | Probes live block heights and RPC latency across Lasna, Base Sepolia, and Unichain Sepolia |
| `GET` | `/api/address-balance` | Queries live native balance (`lREACT` / `ETH`) and contract bytecode status |
| `GET` | `/api/verify-tx` | Fetches `eth_getTransactionReceipt` to verify status, block number, gas used, and logs |
| `POST` | `/api/guards` | Registers a monitored guard configuration and computes Keccak-256 `topic0` |
| `POST` | `/api/guards/:id/simulate-trip` | Encodes deterministic `emergencyTrip()` callback calldata and logs a 3-hop execution trace |
| `POST` | `/api/guards/:id/simulate-refuel` | Simulates low-fuel threshold crossing and `receiveAutoFuel()` top-up calldata |

---

## Environment Configuration

Configure the following variables in your runtime environment (see `.env.example`):

```env
# Reactive Omni (Lasna Testnet - Chain ID 5318007)
REACTIVE_LASNA_RPC_URL="[https://lasna-rpc.rnk.dev/](https://lasna-rpc.rnk.dev/)"
REACTIVE_SYSTEM_CONTRACT="0x0000000000000000000000000000000000fffFfF"

QUICKSTART

# Install dependencies
npm install

# Run full-stack Express + Vite development server
npm run dev

# Type-check and build for production
npx tsc --noEmit
npm run build

License
​MIT
# Base Sepolia (Origin / Destination - Chain ID 84532)
BASE_SEPOLIA_RPC_URL="[https://sepolia.base.org](https://sepolia.base.org)"
BASE_SEPOLIA_CALLBACK_PROXY="0x476F44b11F5C942c58f4c8E3d0300E5710743585"

# Unichain Sepolia (Origin / Destination - Chain ID 1301)
UNICHAIN_SEPOLIA_RPC_URL="[https://sepolia.unichain.org](https://sepolia.unichain.org)"

# Deployed Contract Addresses (Controller key preserved for backward compatibility)
RELAYGUARD_CONTROLLER_ADDRESS="0xcd8E285b61437EE0AfDdbD5EBA54c1A3ea6FBFb6"
DESTINATION_VAULT_GUARD_ADDRESS="0xb0b26f1D6DC8D1DdB7123A13B6B16cE7A2175deC"

