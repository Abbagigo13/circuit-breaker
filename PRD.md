# Product Requirements Document (PRD): Circuit Breaker

## 1. Product Summary
**Circuit Breaker** is an autonomous operational safety and gas-continuity layer built for **Reactive Omni** (Reactive Network's CometBFT upgrade on Lasna Testnet, Chain ID `5318007`). It solves the two failure modes that break "set it and forget it" cross-chain smart contract automations in production:

1. **Silent Gas Starvation (Auto-Fuel):** Reactive Smart Contracts (RSCs) rely on native `REACT` (`lREACT` on Lasna) balances to pay for event subscriptions and cross-chain callback execution. When a contract's reserve drains, automated workflows halt silently.
2. **Cascading Exploit Execution (Circuit Breaker):** When a monitored origin protocol on Base Sepolia or Unichain Sepolia emits an emergency signal (`Paused`, abnormal outflow, or oracle staleness), downstream automation vaults can continue routing capital into a compromised state unless halted within seconds.

Circuit Breaker uses Reactive Omni's **~1-second block times**, **instant finality**, and **single unified EVM environment (no RVM split-brain)** to combine continuous gas-reserve regulation and deterministic cross-chain circuit breaking inside a single Solidity control loop.

---

## 2. Target Audience & Personas
* **DeFi Protocol Engineers:** Deploying automated vaults, rebalancing hooks, or cross-chain limit-order engines across Base Sepolia and Unichain Sepolia who need uninterrupted callback execution and automated emergency pause propagation.
* **Indie Builders & Automation Users ("Set It and Forget It" Track):** Developers running personal portfolio or treasury automations who want gas reserves topped up automatically without manually checking `lREACT` balances every week.
* **Hackathon Judges & Security Auditors:** Reviewers verifying end-to-end Origin Event → Reactive Omni `react()` → Destination `Callback` transaction traces with transparent state guarantees.

---

## 3. Core Capabilities & Functional Requirements

### FR-1: Auto-Fuel Gas Reserve Controller
* Users register a target Reactive Smart Contract (or monitored wallet/contract address) with a `minReserveWei` threshold and a `refillAmountWei` allocation.
* On Reactive Omni CRON ticks or `FeeCharged` / balance-drop evaluations, the Circuit Breaker controller (`RelayGuardController.sol`) checks the target balance against `minReserveWei`.
* If balance `< minReserveWei` and cooldown has elapsed, the controller transfers `lREACT` from its funded reserve pool (or triggers a refill callback) and logs a verifiable `AutoFuelExecuted` event.

### FR-2: Cross-Chain Anomaly Circuit Breaker
* Users define Event Rules binding an **Origin Chain** (e.g., Base Sepolia `84532` or Unichain Sepolia `1301`), an **Origin Contract**, a **`topic0` Event Signature** (e.g., `Paused(address)`, `EmergencyWithdraw`, or custom threshold event), and a **Destination Guard Contract**.
* When the origin event fires, Reactive Omni's `SystemContract` (`0x8888888888888888888888888888888888888888`) invokes `react(LogRecord calldata log)` in ~1s with instant finality.
* The Circuit Breaker controller verifies rule state in its unified single-environment storage and emits a `Callback` targeting `DestinationVaultGuard.emergencyTrip(...)` authenticated through the chain's official Callback Proxy (e.g., `0x476F44b11F5C942c58f4c8E3d0300E5710743585` on Base Sepolia).

### FR-3: Live Control Plane & 3-Hop Trace Verifier
* Web dashboard connecting directly to Reactive Lasna, Base Sepolia, and Unichain Sepolia public JSON-RPC endpoints.
* Real-time contract balance inspection (`eth_getBalance`), rule registration CRUD, deterministic callback payload simulation, and on-chain transaction hash verification showing the complete 3-hop execution trail.

### FR-4: Developer Documentation & Reference Contracts
* Self-contained interactive documentation covering Overview, How It Works, Features, Architecture, API Reference, Getting Started, and FAQ.
* Copy-ready Solidity `^0.8.29` contracts (`RelayGuardController.sol` and `DestinationVaultGuard.sol`) with Foundry/Hardhat deployment commands.

---

## 4. Non-Functional Requirements
* **Finality Safety:** Zero reliance on off-chain centralized keeper bots; circuit breaker decisions execute inside Reactive Omni's CometBFT instant-finality consensus.
* **Resilient RPC Handling:** Backend network polling degrades gracefully with explicit error states and timeouts if public testnets rate-limit.
* **Accessibility & Responsiveness:** Full WCAG AA contrast, tabular numeric alignment (`tabular-nums`) for all balances/block heights/hashes, and responsive mobile drawers/cards without desktop squeezing.
