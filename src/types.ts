export type GuardStatus = 'Nominal' | 'Low Fuel' | 'Tripped' | 'Paused';
export type SyncStatus = 'Synced' | 'Syncing' | 'Degraded' | 'Offline';

export interface NetworkStatus {
  chainId: number;
  name: string;
  role: string;
  rpcUrl: string;
  explorerUrl: string;
  symbol: string;
  blockNumber: number | null;
  latencyMs: number | null;
  reachable: boolean;
  syncStatus: SyncStatus;
  checkedAt: string;
  error?: string;
  systemContract?: string;
  callbackProxy?: string;
}

export interface GasPoint {
  time: string;
  timestamp: string;
  lasnaGwei: number;
  baseGwei: number;
  unichainGwei: number;
  source: 'live-rpc' | 'baseline';
}

export interface GasForecastPoint {
  time: string;
  timestamp: string;
  horizonMinutes: number;
  lasnaTrend: number;
  baseTrend: number;
  unichainTrend: number;
}

export interface ChainVolatilityForecast {
  volatilityPct: number;
  forecast1hGwei: number;
  deltaPct: number;
}

export interface GasSummary {
  lasnaGwei: number;
  baseGwei: number;
  unichainGwei: number;
  estimatedCallbackCostReact: string;
  updatedAt: string;
  history: GasPoint[];
  forecastHistory: GasForecastPoint[];
  forecastMetrics: {
    lasna: ChainVolatilityForecast;
    base: ChainVolatilityForecast;
    unichain: ChainVolatilityForecast;
  };
}

export interface GuardRule {
  id: string;
  name: string;
  reactiveContract: string;
  originChainId: number;
  originContract: string;
  eventSignature: string;
  topic0: string;
  destinationChainId: number;
  destinationGuard: string;
  minFuelReact: string;
  refillAmountReact: string;
  currentFuelReact: string;
  cooldownSeconds: number;
  status: GuardStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ExecutionTrace {
  id: string;
  guardId: string;
  guardName: string;
  actionType: 'AUTO_FUEL' | 'CIRCUIT_BREAKER';
  mode: 'ONCHAIN_VERIFIED' | 'SIMULATION';
  originChainId: number;
  originTxHash: string;
  originBlock: number;
  reactiveTxHash: string;
  reactiveBlock: number;
  destinationChainId: number;
  destinationTxHash: string;
  callbackCalldata: string;
  latencyMs: number;
  status: 'Confirmed' | 'Pending' | 'Failed';
  createdAt: string;
}

export interface AddressInspection {
  chainId: number;
  chainName: string;
  address: string;
  balanceWei: string;
  balanceFormatted: string;
  symbol: string;
  isContract: boolean;
  explorerUrl: string;
}

export interface TxVerification {
  chainId: number;
  chainName: string;
  txHash: string;
  found: boolean;
  status: 'Confirmed' | 'Reverted' | 'Pending';
  blockNumber: number | null;
  gasUsed: string | null;
  logCount: number;
  from: string | null;
  to: string | null;
  explorerUrl: string;
}

export interface DeploymentConfig {
  controllerAddress: string | null;
  destinationGuardAddress: string | null;
  reactiveChainId: number;
  baseChainId: number;
  unichainChainId: number;
  baseCallbackProxy: string;
  systemContract: string;
}

export interface OnChainBreakerRule {
  ruleId: string;
  originChainId: number;
  originContract: string;
  topic0: string;
  destinationChainId: number;
  destinationGuard: string;
  callbackGasLimit: number;
  cooldownSec: number;
  lastTrippedAt: number;
  active: boolean;
  destinationMatchesConfigured: boolean | null;
}

export interface OnChainFuelPolicy {
  policyId: string;
  targetContract: string;
  minReserveReact: string;
  refillAmountReact: string;
  cooldownSec: number;
  lastRefillAt: number;
  active: boolean;
}

export interface LiveContractState {
  controllerAddress: string | null;
  destinationGuardAddress: string | null;
  ruleId: string | null;
  checkedAt: string;
  controller: {
    reachable: boolean;
    balanceReact: string | null;
    owner: string | null;
    error?: string;
  };
  rule: {
    found: boolean;
    active: boolean;
    originChainId: number | null;
    originContract: string | null;
    topic0: string | null;
    destinationChainId: number | null;
    destinationGuard: string | null;
    callbackGasLimit: number | null;
    cooldownSec: number | null;
    lastTrippedAt: number | null;
    destinationMatchesConfigured: boolean | null;
    error?: string;
  } | null;
  discoveredRules: OnChainBreakerRule[];
  discoveredPolicies: OnChainFuelPolicy[];
  destinationGuard: {
    reachable: boolean;
    balanceEth: string | null;
    owner: string | null;
    callbackProxy: string | null;
    authorizedController: string | null;
    circuitOpen: boolean | null;
    totalTrips: number | null;
    lastOriginBlock: number | null;
    lastOriginTxHash: string | null;
    controllerLinked: boolean | null;
    error?: string;
  };
}
