# Circuit Breaker — Auto-Fuel & Cross-Chain Guard for Reactive Omni

**Circuit Breaker** is an autonomous gas-continuity and cross-chain emergency guard built for the **Reactive Omni Buildathon** (Set It and Forget It track).

It eliminates the two failure modes that break unattended cross-chain automations:
1. **Auto-Fuel Reserve Manager:** Monitors `lREACT` gas reserves on Reactive Lasna (`5318007`) and automatically tops up registered contracts before callback subscriptions starve.
2. **Cross-Chain Anomaly Circuit Breaker:** Watches origin protocols on Base Sepolia (`84532`) and Unichain Sepolia (`1301`), evaluates anomaly logs inside Reactive Omni's ~1s instant-finality CometBFT consensus, and dispatches authenticated `Callback` payloads to trip downstream `DestinationVaultGuard` contracts before cascading losses occur.

---

## Project Structure

```text
├── contracts/
│   ├── interfaces/IReactiveOmni.sol     # Reactive Omni SystemContract (0x8888...8888) interfaces
│   ├── RelayGuardController.sol         # Unified single-environment Auto-Fuel + Circuit Breaker RSC
│   └── DestinationVaultGuard.sol        # Callback-Proxy-protected destination emergency guard
├── src/
│   ├── components/                      # Modular UI sections, Control Plane Console, Docs & API Reference
│   ├── data/                            # Contract source snippets & ecosystem specifications
│   └── App.tsx                          # Main application shell
├── server.ts                            # Express API + live EVM JSON-RPC probing (Lasna / Base / Unichain)
├── PRD.md                               # Product requirements
├── DESIGN.md                            # Visual identity & UI architecture guidelines
├── ARCHITECTURE.md                      # Technical topology & contract flows
├── DATABASE_SCHEMA.md                   # Data model for guards & 3-hop traces
├── API_DOCUMENTATION.md                 # REST API endpoints & curl specs
├── USER_FLOWS.md                        # End-to-end operator journeys
├── ACCEPTANCE_CRITERIA.md               # Definition of done
├── TECH_STACK.md                        # Technologies used
└── TASKS.md                             # 6-day hackathon build roadmap
```

---

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment:**
   ```bash
   cp .env.example .env
   ```
3. **Run the full-stack control plane (port 3000):**
   ```bash
   npm run dev
   ```
4. **Build for production:**
   ```bash
   npm run build && npm start
   ```

---

## Key Network Parameters (Reactive Omni Testnet)
* **Reactive Lasna Testnet:** Chain ID `5318007` · RPC `https://lasna-rpc.rnk.dev/` · System Contract `0x8888888888888888888888888888888888888888`
* **Base Sepolia:** Chain ID `84532` · Callback Proxy `0x476F44b11F5C942c58f4c8E3d0300E5710743585` · Faucet `0x2afaFD298b23b62760711756088F75B7409f5967`
* **Unichain Sepolia:** Chain ID `1301`
