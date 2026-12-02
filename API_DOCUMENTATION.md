# API Documentation (`API_DOCUMENTATION.md`): Circuit Breaker

All API routes are served by the Express backend (`server.ts`) under `/api/*`. Responses return `application/json`. Public testnet RPC queries run server-side without requiring client API keys.

---

## 1. Network Health & Live RPC Endpoints

### `GET /api/health`
Returns server readiness and store health.
```bash
curl -s http://localhost:3000/api/health
```
**Response `200 OK`:**
```json
{
  "ok": true,
  "service": "circuit-breaker-control-plane",
  "timestamp": "2026-11-29T10:30:00.000Z"
}
```

### `GET /api/networks`
Queries live `eth_blockNumber` and measures round-trip RPC latency across **Reactive Lasna (`5318007`)**, **Base Sepolia (`84532`)**, and **Unichain Sepolia (`1301`)**.
```bash
curl -s http://localhost:3000/api/networks
```
**Response `200 OK`:**
```json
{
  "networks": [
    {
      "chainId": 5318007,
      "name": "Reactive Lasna",
      "role": "Reactive Hub",
      "rpcUrl": "https://lasna-rpc.rnk.dev/",
      "blockNumber": 1842910,
      "latencyMs": 142,
      "reachable": true,
      "systemContract": "0x8888888888888888888888888888888888888888"
    }
  ]
}
```

### `GET /api/gas-history`
Samples live `eth_gasPrice` across **Reactive Lasna (`5318007`)**, **Base Sepolia (`84532`)**, and **Unichain Sepolia (`1301`)**, returning current spot Gwei values, estimated `150k` callback gas cost in `lREACT`, and a rolling 24-point time series for the Overview Recharts visualization.
```bash
curl -s http://localhost:3000/api/gas-history
```

### `GET /api/address-balance?chainId={chainId}&address={address}`
Executes a live `eth_getBalance` + `eth_getCode` check on the specified EVM testnet to verify whether an address is a deployed contract and inspect its native gas reserve (`lREACT` or `ETH`).
```bash
curl -s "http://localhost:3000/api/address-balance?chainId=5318007&address=0x8888888888888888888888888888888888888888"
```
**Response `200 OK`:**
```json
{
  "chainId": 5318007,
  "address": "0x8888888888888888888888888888888888888888",
  "balanceWei": "0",
  "balanceFormatted": "0.0000",
  "symbol": "lREACT",
  "isContract": true
}
```

### `GET /api/verify-tx?chainId={chainId}&txHash={txHash}`
Fetches `eth_getTransactionReceipt` on-chain to verify status, block number, gas used, and emitted log count for a submitted DoraHacks proof hash.

---

## 2. Guard Registry & Rules

### `GET /api/guards`
Lists all registered Auto-Fuel & Circuit Breaker guard policies. Optional query params: `status` (`Nominal | Low Fuel | Tripped | Paused`), `q` (search string).

### `POST /api/guards`
Registers a new monitored contract rule and automatically computes the `topic0` Keccak256 hash from `eventSignature`.
```bash
curl -X POST http://localhost:3000/api/guards \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Base Vault Pause Shield",
    "reactiveContract": "0x1111111111111111111111111111111111111111",
    "originChainId": 84532,
    "originContract": "0x2222222222222222222222222222222222222222",
    "eventSignature": "Paused(address)",
    "destinationChainId": 1301,
    "destinationGuard": "0x3333333333333333333333333333333333333333",
    "minFuelReact": "1.50",
    "refillAmountReact": "5.00",
    "currentFuelReact": "3.20",
    "cooldownSeconds": 300
  }'
```

### `PATCH /api/guards/:id`
Updates thresholds or resets a `Tripped` circuit breaker back to `Nominal`.

### `DELETE /api/guards/:id`
Removes a guard rule from the registry.

---

## 3. Execution Traces & Deterministic Simulation

### `GET /api/traces`
Returns recent 3-hop execution traces (`Origin Event → Lasna react() → Destination Callback`), filterable by `guardId` or `actionType`.

### `POST /api/guards/:id/simulate-refuel`
Simulates a low-fuel condition crossing `minFuelReact`, computes the `receiveAutoFuel(address,uint256)` calldata via `ethers.Interface`, tops up the guard reserve, and records a 3-hop trace.

### `POST /api/guards/:id/simulate-trip`
Simulates an origin anomaly event (`topic0`), computes the ABI-encoded `emergencyTrip(bytes32,uint256,bytes32)` callback payload targeting `DestinationVaultGuard`, sets guard status to `Tripped`, and appends a 3-hop trace.
