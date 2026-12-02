# Technology Stack (`TECH_STACK.md`): Circuit Breaker

## 1. Smart Contracts & Blockchain Layer
* **Language:** Solidity `^0.8.29` (Reactive Omni single-environment specification)
* **Execution Layer:** **Reactive Omni (Lasna Testnet)** — Chain ID `5318007`, CometBFT consensus (~1s blocks, instant finality, unified non-RVM state)
* **System Contract:** `0x8888888888888888888888888888888888888888` (`subscribe`, `unsubscribe`, `requestCallbackV_1_0` / `Callback` event)
* **Origin & Destination Testnets:**
  * **Base Sepolia** — Chain ID `84532`, Callback Proxy `0x476F44b11F5C942c58f4c8E3d0300E5710743585`
  * **Unichain Sepolia** — Chain ID `1301`
* **Contract Tooling:** Foundry (`forge`, `cast`) / Hardhat compatible layout under `/contracts`

## 2. Backend & RPC Indexing Layer
* **Runtime:** Node.js (`v22+`) with TypeScript (`tsx`)
* **Web Framework:** Express `^4.21.2` (`server.ts`)
* **Web3 Client Library:** `ethers` `^6.x` (JSON-RPC providers, ABI `Interface` encoding, Keccak256 topic hashing, balance & receipt verification)
* **Persistence:** Lightweight local JSON/file-backed store (`data/sentinel-store.json`) with deterministic schema matching `DATABASE_SCHEMA.md` (designed for seamless drop-in migration to PostgreSQL/SQLite)

## 3. Frontend Application
* **Framework:** React `^19.0.1` + TypeScript `^7.x`
* **Build Tool:** Vite `^8.3.0` + `@vitejs/plugin-react`
* **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`, `@import "tailwindcss";`)
* **Motion:** `motion` (`motion/react` `^12.23.24`) for compositor-only UI transitions
* **Icons:** `lucide-react` `^0.546.0`
* **Wallet Integration:** Native EIP-1193 (`window.ethereum`) via `ethers.BrowserProvider` for optional Lasna / Base Sepolia wallet inspection and funding

## 4. Infrastructure & Deployment
* **Dev Server:** Single-process Express + Vite middleware listening on port `3000`
* **Production Build:** `vite build` outputting static assets to `dist/`, served by Express
