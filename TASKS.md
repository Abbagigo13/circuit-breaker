# Development Roadmap (`TASKS.md`): Circuit Breaker (6-Day Hackathon Sprint)

**Target Submission:** Reactive Omni Buildathon (DoraHacks) — Deadline: **December 5, 2026**

## Phase 1: Architecture, Specs & Contracts (Days 1–2)
- [x] Finalize `PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `API_DOCUMENTATION.md`, and `ACCEPTANCE_CRITERIA.md`
- [x] Implement `contracts/interfaces/IReactiveOmni.sol` targeting System Contract `0x8888888888888888888888888888888888888888`
- [x] Implement `contracts/RelayGuardController.sol` (unified single-environment Auto-Fuel + Anomaly Circuit Breaker)
- [x] Implement `contracts/DestinationVaultGuard.sol` (Callback Proxy authenticated destination receiver)
- [x] Deploy `DestinationVaultGuard` to Base Sepolia (`84532`)
- [x] Fund Lasna wallet via Sepolia Faucet (`0x2afaFD298b23b62760711756088F75B7409f5967`) and deploy Circuit Breaker controller to Reactive Lasna (`5318007`)

## Phase 2: Backend API & Live EVM RPC Integration (Days 2–3)
- [x] Build Express server (`server.ts`) with Vite middleware and `/api/*` REST endpoints
- [x] Integrate `ethers` `JsonRpcProvider` live polling for Reactive Lasna, Base Sepolia, and Unichain Sepolia
- [x] Implement real-time `eth_getBalance` contract fuel checker and `eth_getTransactionReceipt` tx verifier
- [x] Implement deterministic 3-hop ABI calldata encoder for simulation & pre-flight payload verification

## Phase 3: Frontend Control Plane & Documentation Portal (Days 3–5)
- [x] Build top navigation contract (`Circuit Breaker` wordmark, 5 single-line nav links, 1 primary CTA)
- [x] Build Overview Hero, How It Works 3-hop visual narrative, and Asymmetric Features Grid
- [x] Build Interactive Console: Live RPC Balance Checker, Guard Registry Table (filter/search/add/delete), and 3-Hop Execution Trace Inspector
- [x] Build Architecture deep-dive, copyable Solidity Getting Started guide, interactive API Reference, and FAQ
- [x] Verify loading skeletons, empty states, RPC error retry flows, and mobile responsive card reflow

## Phase 4: On-Chain Verification & DoraHacks Submission (Day 6)
- [ ] Execute live Origin `Paused` / `Anomaly` tx on Base Sepolia → verify Lasna `react()` tx → verify Destination `emergencyTrip()` callback tx
- [ ] Execute live Auto-Fuel low-balance threshold trigger on Lasna → verify `AutoFuelExecuted` tx
- [ ] Record 2-minute walkthrough video showing live 3-hop trace in the Circuit Breaker Console
- [ ] Submit GitHub repo, contract addresses, and verified 3-hop tx hashes on DoraHacks
