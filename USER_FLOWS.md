# User Flows (`USER_FLOWS.md`): Circuit Breaker

## Flow 1: Registering an Auto-Fuel & Circuit Breaker Guard
1. **Entry:** User opens the Circuit Breaker Control Plane (`/console` or `#console` section) and clicks **Register Guard**.
2. **Configuration:** User fills in:
   * Guard Name (e.g., `Unichain LP Emergency Shield`)
   * Reactive Contract Address on Lasna (`5318007`)
   * Origin Chain (`Base Sepolia 84532`) + Origin Contract + Event Signature (`Paused(address)`)
   * Destination Chain (`Unichain Sepolia 1301`) + `DestinationVaultGuard` Address
   * Auto-Fuel Minimum Threshold (`1.5 lREACT`) & Refill Allocation (`5.0 lREACT`)
3. **Validation:** Frontend validates EVM `0x` checksum/40-hex addresses and positive numeric fuel values before enabling submission.
4. **Result:** Backend computes `topic0 = keccak256(eventSignature)`, persists the rule, and renders it in the Guard Registry table with `Nominal` status.

---

## Flow 2: Live On-Chain Fuel Balance Inspection
1. **Entry:** User selects a chain (`Reactive Lasna`, `Base Sepolia`, or `Unichain Sepolia`) in the **Live On-Chain Inspector** panel and pastes a contract or deployer address (or clicks a quick-select address from an existing guard).
2. **Execution:** Backend queries live JSON-RPC `eth_getBalance` and `eth_getCode`.
3. **Result:** UI displays the exact native token balance (`lREACT` or `ETH`) using `tabular-nums`, confirms whether bytecode is deployed (`Contract` vs `EOA`), and highlights if the reserve is below the guard's configured `minFuelReact` threshold.

---

## Flow 3: Simulating & Verifying a 3-Hop Circuit Breaker Trip
1. **Entry:** Operator clicks **Test Trip** on an armed guard row.
2. **Execution:** Backend encodes real `DestinationVaultGuard.emergencyTrip(bytes32 ruleId, uint256 originBlock, bytes32 originTxHash)` calldata via `ethers.Interface`, transitions the guard state to `Tripped`, and appends a 3-hop trace record.
3. **Inspection:** The **3-Hop Trace Inspector** opens showing:
   * **Hop 1 (Origin):** Chain ID, Origin Contract, `topic0`, Block Height
   * **Hop 2 (Reactive Omni):** Circuit Breaker controller `react()` evaluation & instant-finality confirmation
   * **Hop 3 (Destination Callback):** Callback Proxy target & copyable ABI calldata
4. **Recovery:** Operator verifies the trip and clicks **Reset Breaker** to restore the guard to `Nominal`.

---

## Flow 4: Verifying Real DoraHacks Proof Transaction Hashes
1. **Entry:** Builder pastes a real testnet transaction hash (from Base Sepolia, Unichain Sepolia, or Reactive Lasna) into the **On-Chain Tx Verifier**.
2. **Execution:** Server fetches `eth_getTransactionReceipt` from the selected network RPC.
3. **Result:** Displays real block number, gas used, confirmation status (`Confirmed` / `Reverted`), and direct block explorer link.
