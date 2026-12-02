# Acceptance Criteria (`ACCEPTANCE_CRITERIA.md`): Circuit Breaker

## 1. Smart Contract Criteria
- [ ] `contracts/RelayGuardController.sol` compiles under Solidity `^0.8.29` without warnings using Reactive Omni's `0x8888888888888888888888888888888888888888` System Contract.
- [ ] The Circuit Breaker controller runs in a single unified environment (zero legacy RVM split-state dependencies) and supports both Auto-Fuel threshold refills and `react(LogRecord)` circuit breaking.
- [ ] `contracts/DestinationVaultGuard.sol` restricts `emergencyTrip()` and `receiveAutoFuel()` strictly to the configured Callback Proxy (`onlyCallbackProxy`) and prevents unauthorized external trips.
- [ ] Cooldown enforcement prevents duplicate rapid-fire callbacks on consecutive origin blocks.

## 2. Backend & RPC Integration Criteria
- [ ] `GET /api/networks` queries real Reactive Lasna (`5318007`), Base Sepolia (`84532`), and Unichain Sepolia (`1301`) JSON-RPCs with explicit timeout protection (`<= 4000ms` per provider) and graceful error reporting.
- [ ] `GET /api/address-balance` returns real `eth_getBalance` and bytecode presence (`isContract`) for valid EVM addresses and returns HTTP `400` on malformed addresses.
- [ ] `POST /api/guards` validates all EVM addresses, computes accurate `topic0` hashes via `ethers.id(eventSignature)`, and persists records across server restarts.
- [ ] `POST /api/guards/:id/simulate-trip` and `simulate-refuel` produce valid ABI-encoded EVM calldata matching `DestinationVaultGuard.sol`.

## 3. Frontend UI & Craft Criteria
- [ ] Top navigation bar strictly adheres to 3 zones (`Circuit Breaker` wordmark, 5 single-line nav links, 1 primary CTA) with zero badge/subtitle clutter.
- [ ] Zero pill badges on static metadata; statuses always pair semantic color with explicit text (`Nominal`, `Low Fuel`, `Tripped`, `Paused`).
- [ ] All numeric telemetry, addresses, gas figures, and block numbers render in `JetBrains Mono` with `tabular-nums`.
- [ ] All 8 required documentation/product sections (`Overview`, `How It Works`, `Features`, `Architecture`, `Documentation`, `API Reference`, `Getting Started`, `FAQ`) plus the live interactive `Console` are accessible, responsive on 375px mobile and 1440px desktop, and free of horizontal overflow.
- [ ] Production build (`npm run build`) and TypeScript check (`npm run lint`) pass with zero errors.
