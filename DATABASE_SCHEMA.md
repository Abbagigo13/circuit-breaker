# Database Schema (`DATABASE_SCHEMA.md`): Circuit Breaker

Circuit Breaker persists off-chain guard configurations, cached RPC telemetry, and 3-hop execution traces so operators can inspect historical Auto-Fuel refills and Circuit Breaker trips without re-scanning entire block ranges.

In the standalone hackathon runtime, `server.ts` stores these normalized entities in `data/sentinel-store.json`. Below is the equivalent relational SQL schema (PostgreSQL / SQLite compatible) used by the data access layer.

---

## 1. Entity Relationship Overview
* `monitored_guards` **1 : N** `execution_traces`
* `network_snapshots` stores periodic RPC health & block height observations per Chain ID.

---

## 2. Table Definitions

### `monitored_guards`
Stores registered Reactive contracts, Auto-Fuel thresholds, and Circuit Breaker event subscriptions.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | Unique guard identifier (e.g. `grd_base_vault_01`) |
| `name` | `TEXT` | `NOT NULL` | Human-readable rule name |
| `reactive_contract` | `TEXT` | `NOT NULL` | Target contract address on Reactive Lasna (`0x...`) |
| `origin_chain_id` | `INTEGER` | `NOT NULL` | Origin EVM Chain ID (`84532` Base Sepolia, `1301` Unichain Sepolia) |
| `origin_contract` | `TEXT` | `NOT NULL` | Monitored protocol contract address |
| `event_signature` | `TEXT` | `NOT NULL` | Solidity event signature (e.g. `Paused(address)`) |
| `topic0` | `TEXT` | `NOT NULL` | Keccak256 32-byte event topic hash |
| `destination_chain_id` | `INTEGER` | `NOT NULL` | Target chain ID receiving the emergency callback |
| `destination_guard` | `TEXT` | `NOT NULL` | `DestinationVaultGuard` contract address |
| `min_fuel_react` | `TEXT` | `NOT NULL` | Auto-Fuel trigger threshold in REACT (decimal string) |
| `refill_amount_react` | `TEXT` | `NOT NULL` | Auto-Fuel top-up amount in REACT |
| `current_fuel_react` | `TEXT` | `NOT NULL` | Last observed or simulated REACT reserve |
| `cooldown_seconds` | `INTEGER` | `NOT NULL DEFAULT 300` | Minimum seconds between consecutive trips/refills |
| `status` | `TEXT` | `NOT NULL` | `'Nominal' \| 'Low Fuel' \| 'Tripped' \| 'Paused'` |
| `created_at` | `TEXT` | `NOT NULL` | ISO-8601 UTC timestamp |
| `updated_at` | `TEXT` | `NOT NULL` | ISO-8601 UTC timestamp |

### `execution_traces`
Stores complete 3-hop execution records linking Origin Event → Reactive Omni `react()` → Destination `Callback`.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | Trace ID (e.g. `trc_019a...`) |
| `guard_id` | `TEXT` | `REFERENCES monitored_guards(id)` | Associated guard rule |
| `action_type` | `TEXT` | `NOT NULL` | `'AUTO_FUEL' \| 'CIRCUIT_BREAKER'` |
| `mode` | `TEXT` | `NOT NULL` | `'ONCHAIN_VERIFIED' \| 'SIMULATION'` |
| `origin_chain_id` | `INTEGER` | `NOT NULL` | Origin chain ID |
| `origin_tx_hash` | `TEXT` | `NOT NULL` | Origin transaction hash |
| `origin_block` | `INTEGER` | `NOT NULL` | Origin block number |
| `reactive_tx_hash` | `TEXT` | `NOT NULL` | Lasna `react()` transaction hash |
| `reactive_block` | `INTEGER` | `NOT NULL` | Lasna block number |
| `destination_chain_id` | `INTEGER` | `NOT NULL` | Destination chain ID |
| `destination_tx_hash` | `TEXT` | `NOT NULL` | Callback delivery transaction hash |
| `callback_calldata` | `TEXT` | `NOT NULL` | ABI-encoded destination function payload (`0x...`) |
| `latency_ms` | `INTEGER` | `NOT NULL` | End-to-end reaction latency in milliseconds |
| `status` | `TEXT` | `NOT NULL` | `'Confirmed' \| 'Pending' \| 'Failed'` |
| `created_at` | `TEXT` | `NOT NULL` | ISO-8601 UTC timestamp |

---

## 3. Indexes
* `idx_guards_status` on `monitored_guards(status)`
* `idx_guards_origin` on `monitored_guards(origin_chain_id, origin_contract)`
* `idx_traces_guard_created` on `execution_traces(guard_id, created_at DESC)`
