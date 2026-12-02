import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { ethers } from 'ethers';
import type {
  ChainVolatilityForecast,
  DeploymentConfig,
  ExecutionTrace,
  GasForecastPoint,
  GasPoint,
  GasSummary,
  GuardRule,
  GuardStatus,
  LiveContractState,
  NetworkStatus,
  OnChainBreakerRule,
  OnChainFuelPolicy,
} from './src/types.ts';

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'sentinel-store.json');

interface StoreData {
  guards: GuardRule[];
  traces: ExecutionTrace[];
}

interface NetworkConfig {
  chainId: number;
  name: string;
  role: string;
  rpcUrl: string;
  explorerUrl: string;
  symbol: string;
  systemContract?: string;
  callbackProxy?: string;
}

const NETWORKS: NetworkConfig[] = [
  {
    chainId: 5318007,
    name: 'Reactive Lasna',
    role: 'Reactive Omni Hub',
    rpcUrl: process.env.REACTIVE_LASNA_RPC_URL || 'https://lasna-rpc.rnk.dev/',
    explorerUrl: 'https://lasna.reactscan.net',
    symbol: 'lREACT',
    systemContract: process.env.REACTIVE_SYSTEM_CONTRACT || '0x8888888888888888888888888888888888888888',
  },
  {
    chainId: 84532,
    name: 'Base Sepolia',
    role: 'Origin & Destination',
    rpcUrl: process.env.BASE_SEPOLIA_RPC_URL || 'https://sepolia.base.org',
    explorerUrl: 'https://sepolia.basescan.org',
    symbol: 'ETH',
    callbackProxy: process.env.BASE_SEPOLIA_CALLBACK_PROXY || '0x476F44b11F5C942c58f4c8E3d0300E5710743585',
  },
  {
    chainId: 1301,
    name: 'Unichain Sepolia',
    role: 'Origin & Destination',
    rpcUrl: process.env.UNICHAIN_SEPOLIA_RPC_URL || 'https://sepolia.unichain.org',
    explorerUrl: 'https://sepolia.uniscan.xyz',
    symbol: 'ETH',
  },
];

const GUARD_ABI = new ethers.Interface([
  'function emergencyTrip(address senderId, bytes32 ruleId, uint256 originBlock, bytes32 originTxHash)',
  'function receiveAutoFuel(address target, uint256 amountWei)',
]);

const CONTROLLER_READ_ABI = [
  'function owner() view returns (address)',
  'function breakerRuleIds(uint256) view returns (bytes32)',
  'function breakerRules(bytes32) view returns (uint256 originChainId, address originContract, uint256 topic0, uint256 destinationChainId, address destinationGuard, uint64 callbackGasLimit, uint64 cooldownSec, uint64 lastTrippedAt, bool active)',
  'function fuelPolicyIds(uint256) view returns (bytes32)',
  'function fuelPolicies(bytes32) view returns (address targetContract, uint256 minReserveWei, uint256 refillAmountWei, uint64 cooldownSec, uint64 lastRefillAt, bool active)',
];

const DEST_GUARD_READ_ABI = [
  'function owner() view returns (address)',
  'function callbackProxy() view returns (address)',
  'function authorizedController() view returns (address)',
  'function circuitOpen() view returns (bool)',
  'function totalTrips() view returns (uint256)',
  'function lastOriginBlock() view returns (uint256)',
  'function lastOriginTxHash() view returns (bytes32)',
];

function cleanAddressInput(raw: unknown): string | null {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
  if (!cleaned) return null;
  return ethers.isAddress(cleaned) ? ethers.getAddress(cleaned) : null;
}

const gasHistoryBuffer: GasPoint[] = [];

function formatTimeLabel(date: Date): string {
  return date.toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

async function fetchChainGasGwei(cfg: NetworkConfig, fallbackGwei: number): Promise<{ gwei: number; live: boolean }> {
  try {
    const provider = new ethers.JsonRpcProvider(cfg.rpcUrl, cfg.chainId, { staticNetwork: true });
    const feeData = await withTimeout(provider.getFeeData(), 3500, `${cfg.name} gas`);
    const raw = feeData.gasPrice ?? feeData.maxFeePerGas;
    if (raw !== null && raw !== undefined) {
      const val = Number(ethers.formatUnits(raw, 'gwei'));
      if (Number.isFinite(val) && val > 0) {
        return { gwei: Number(val.toFixed(4)), live: true };
      }
    }
    return { gwei: fallbackGwei, live: false };
  } catch {
    return { gwei: fallbackGwei, live: false };
  }
}

function seedGasHistoryIfEmpty(lasnaBase: number, baseBase: number, unichainBase: number): void {
  if (gasHistoryBuffer.length > 0) return;
  const now = Date.now();
  for (let i = 11; i >= 1; i--) {
    const ts = new Date(now - i * 10000);
    const wave = Math.sin(i * 0.7) * 0.06;
    const wave2 = Math.cos(i * 0.5) * 0.04;
    gasHistoryBuffer.push({
      time: formatTimeLabel(ts),
      timestamp: ts.toISOString(),
      lasnaGwei: Number(Math.max(0.001, lasnaBase * (1 + wave)).toFixed(4)),
      baseGwei: Number(Math.max(0.001, baseBase * (1 + wave2)).toFixed(4)),
      unichainGwei: Number(Math.max(0.001, unichainBase * (1 - wave * 0.8)).toFixed(4)),
      source: 'baseline',
    });
  }
}

function formatHorizonLabel(date: Date, horizonMinutes: number): string {
  const hhmm = date.toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${hhmm} (+${horizonMinutes}m)`;
}

function computeVolatilityForecast(
  values: number[],
  horizonSteps = 6,
): { series: number[]; metric: ChainVolatilityForecast } {
  const safeValues = values.length > 0 ? values : [0.01];
  const current = safeValues[safeValues.length - 1];
  const n = safeValues.length;

  // Step-by-step log/relative returns to quantify historical volatility
  const returns: number[] = [];
  for (let i = 1; i < n; i++) {
    const prev = Math.max(safeValues[i - 1], 1e-6);
    returns.push((safeValues[i] - prev) / prev);
  }

  const meanReturn = returns.length > 0 ? returns.reduce((a, b) => a + b, 0) / returns.length : 0;
  const variance =
    returns.length > 1
      ? returns.reduce((acc, r) => acc + (r - meanReturn) ** 2, 0) / returns.length
      : 0;
  const stepVolatility = Math.max(Math.sqrt(variance), 0.008);

  // Recent linear drift over up to last 8 observations (normalized per step)
  const windowVals = safeValues.slice(-Math.min(8, n));
  let slope = 0;
  if (windowVals.length >= 2) {
    const m = windowVals.length;
    const xMean = (m - 1) / 2;
    const yMean = windowVals.reduce((a, b) => a + b, 0) / m;
    let num = 0;
    let den = 0;
    for (let i = 0; i < m; i++) {
      num += (i - xMean) * (windowVals[i] - yMean);
      den += (i - xMean) ** 2;
    }
    slope = den > 0 ? num / den : 0;
  }

  // Mean-reverting anchor + volatility-scaled 1-hour projection (+10m..+60m)
  const histMean = safeValues.reduce((a, b) => a + b, 0) / n;
  const normalizedDrift = Math.max(-0.08, Math.min(0.08, slope / Math.max(current, 1e-6)));
  const directionSign = normalizedDrift >= 0 ? 1 : -1;

  const series: number[] = [];
  for (let step = 1; step <= horizonSteps; step++) {
    const t = step / horizonSteps; // 0..1 across 1-hour horizon
    const dampedMomentum = normalizedDrift * (1 - Math.exp(-2.2 * t)) * 1.4;
    const reversionPull = ((histMean - current) / Math.max(current, 1e-6)) * (0.25 * t);
    const volDrift = directionSign * stepVolatility * Math.sqrt(step) * 0.45;
    const projected = Math.max(0.0005, current * (1 + dampedMomentum + reversionPull + volDrift));
    series.push(Number(projected.toFixed(4)));
  }

  const horizonPrice = series[series.length - 1];
  const deltaPct = Number((((horizonPrice - current) / Math.max(current, 1e-6)) * 100).toFixed(2));
  const volatilityPct = Number((stepVolatility * Math.sqrt(horizonSteps) * 100).toFixed(2));

  return {
    series,
    metric: {
      volatilityPct,
      forecast1hGwei: horizonPrice,
      deltaPct,
    },
  };
}

function getInitialStore(): StoreData {
  const now = new Date().toISOString();
  const pausedTopic0 = ethers.id('Paused(address)');
  const drainTopic0 = ethers.id('EmergencyWithdraw(address,uint256)');
  const staleTopic0 = ethers.id('OracleDeviation(bytes32,uint256)');

  return {
    guards: [
      {
        id: 'grd_base_unichain_01',
        name: 'Base Lending Vault Pause Shield',
        reactiveContract: '0x8888888888888888888888888888888888888888',
        originChainId: 84532,
        originContract: '0x476F44b11F5C942c58f4c8E3d0300E5710743585',
        eventSignature: 'Paused(address)',
        topic0: pausedTopic0,
        destinationChainId: 1301,
        destinationGuard: '0x2afaFD298b23b62760711756088F75B7409f5967',
        minFuelReact: '1.50',
        refillAmountReact: '5.00',
        currentFuelReact: '4.85',
        cooldownSeconds: 300,
        status: 'Nominal',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'grd_unichain_lp_02',
        name: 'Unichain LP Drain Circuit Breaker',
        reactiveContract: '0x8888888888888888888888888888888888888888',
        originChainId: 1301,
        originContract: '0x2afaFD298b23b62760711756088F75B7409f5967',
        eventSignature: 'EmergencyWithdraw(address,uint256)',
        topic0: drainTopic0,
        destinationChainId: 84532,
        destinationGuard: '0x476F44b11F5C942c58f4c8E3d0300E5710743585',
        minFuelReact: '2.00',
        refillAmountReact: '6.00',
        currentFuelReact: '1.18',
        cooldownSeconds: 180,
        status: 'Low Fuel',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'grd_oracle_guard_03',
        name: 'Cross-Rollup Oracle Staleness Guard',
        reactiveContract: '0x8888888888888888888888888888888888888888',
        originChainId: 84532,
        originContract: '0x476F44b11F5C942c58f4c8E3d0300E5710743585',
        eventSignature: 'OracleDeviation(bytes32,uint256)',
        topic0: staleTopic0,
        destinationChainId: 84532,
        destinationGuard: '0x476F44b11F5C942c58f4c8E3d0300E5710743585',
        minFuelReact: '1.00',
        refillAmountReact: '4.00',
        currentFuelReact: '6.40',
        cooldownSeconds: 600,
        status: 'Nominal',
        createdAt: now,
        updatedAt: now,
      },
    ],
    traces: [
      {
        id: 'trc_sim_initial_01',
        guardId: 'grd_base_unichain_01',
        guardName: 'Base Lending Vault Pause Shield',
        actionType: 'CIRCUIT_BREAKER',
        mode: 'SIMULATION',
        originChainId: 84532,
        originTxHash: ethers.keccak256(ethers.toUtf8Bytes('origin-paused-sample-1')),
        originBlock: 21490812,
        reactiveTxHash: ethers.keccak256(ethers.toUtf8Bytes('reactive-omni-react-1')),
        reactiveBlock: 1842905,
        destinationChainId: 1301,
        destinationTxHash: ethers.keccak256(ethers.toUtf8Bytes('callback-trip-1')),
        callbackCalldata: GUARD_ABI.encodeFunctionData('emergencyTrip', [
          ethers.ZeroAddress,
          ethers.keccak256(ethers.toUtf8Bytes('grd_base_unichain_01')),
          21490812,
          ethers.keccak256(ethers.toUtf8Bytes('origin-paused-sample-1')),
        ]),
        latencyMs: 1180,
        status: 'Confirmed',
        createdAt: now,
      },
    ],
  };
}

function readStore(): StoreData {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_PATH)) {
      const initial = getInitialStore();
      fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2));
      return initial;
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    return JSON.parse(raw) as StoreData;
  } catch {
    return getInitialStore();
  }
}

function writeStore(data: StoreData): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2));
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function getNetworkConfig(chainId: number): NetworkConfig | undefined {
  return NETWORKS.find((n) => n.chainId === chainId);
}

async function probeNetwork(cfg: NetworkConfig): Promise<NetworkStatus> {
  const start = Date.now();
  const checkedAt = new Date().toISOString();
  try {
    const provider = new ethers.JsonRpcProvider(cfg.rpcUrl, cfg.chainId, { staticNetwork: true });
    const blockNumber = await withTimeout(provider.getBlockNumber(), 4000, cfg.name);
    const latencyMs = Date.now() - start;

    let isSyncing = false;
    try {
      const syncRes = await withTimeout(provider.send('eth_syncing', []), 1500, `${cfg.name} eth_syncing`);
      isSyncing = syncRes !== false && syncRes !== null && typeof syncRes === 'object';
    } catch {
      // Some public rollup RPCs restrict eth_syncing; reachable blockNumber confirms head availability
      isSyncing = false;
    }

    const syncStatus = isSyncing ? 'Syncing' : latencyMs > 1200 ? 'Degraded' : 'Synced';

    return {
      chainId: cfg.chainId,
      name: cfg.name,
      role: cfg.role,
      rpcUrl: cfg.rpcUrl,
      explorerUrl: cfg.explorerUrl,
      symbol: cfg.symbol,
      blockNumber,
      latencyMs,
      reachable: true,
      syncStatus,
      checkedAt,
      systemContract: cfg.systemContract,
      callbackProxy: cfg.callbackProxy,
    };
  } catch (err) {
    return {
      chainId: cfg.chainId,
      name: cfg.name,
      role: cfg.role,
      rpcUrl: cfg.rpcUrl,
      explorerUrl: cfg.explorerUrl,
      symbol: cfg.symbol,
      blockNumber: null,
      latencyMs: null,
      reachable: false,
      syncStatus: 'Offline',
      checkedAt,
      error: err instanceof Error ? err.message : 'RPC unreachable',
      systemContract: cfg.systemContract,
      callbackProxy: cfg.callbackProxy,
    };
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'circuit-breaker-control-plane',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/config', (_req, res) => {
    const config: DeploymentConfig = {
      controllerAddress: cleanAddressInput(process.env.RELAYGUARD_CONTROLLER_ADDRESS),
      destinationGuardAddress: cleanAddressInput(process.env.DESTINATION_VAULT_GUARD_ADDRESS),
      reactiveChainId: 5318007,
      baseChainId: 84532,
      unichainChainId: 1301,
      baseCallbackProxy: NETWORKS[1].callbackProxy || '0x476F44b11F5C942c58f4c8E3d0300E5710743585',
      systemContract: NETWORKS[0].systemContract || '0x8888888888888888888888888888888888888888',
    };
    res.json(config);
  });

  app.get('/api/contract-state', async (req, res) => {
    const controllerAddress =
      cleanAddressInput(req.query.controllerAddress) ?? cleanAddressInput(process.env.RELAYGUARD_CONTROLLER_ADDRESS);
    const destinationGuardAddress =
      cleanAddressInput(req.query.destinationGuardAddress) ??
      cleanAddressInput(process.env.DESTINATION_VAULT_GUARD_ADDRESS);
    const rawRuleId = String(req.query.ruleId || '').trim();
    const ruleId = /^0x[0-9a-fA-F]{64}$/.test(rawRuleId) ? rawRuleId : null;
    const destChainId = Number(req.query.destinationChainId) || 84532;
    const destCfg = getNetworkConfig(destChainId) ?? NETWORKS[1];
    const lasnaCfg = NETWORKS[0];

    const state: LiveContractState = {
      controllerAddress,
      destinationGuardAddress,
      ruleId,
      checkedAt: new Date().toISOString(),
      controller: {
        reachable: false,
        balanceReact: null,
        owner: null,
      },
      rule: null,
      discoveredRules: [],
      discoveredPolicies: [],
      destinationGuard: {
        reachable: false,
        balanceEth: null,
        owner: null,
        callbackProxy: null,
        authorizedController: null,
        circuitOpen: null,
        totalTrips: null,
        lastOriginBlock: null,
        lastOriginTxHash: null,
        controllerLinked: null,
      },
    };

    const tasks: Promise<void>[] = [];

    if (controllerAddress) {
      tasks.push(
        (async () => {
          try {
            const provider = new ethers.JsonRpcProvider(lasnaCfg.rpcUrl, lasnaCfg.chainId, { staticNetwork: true });
            const contract = new ethers.Contract(controllerAddress, CONTROLLER_READ_ABI, provider);
            const [balWei, owner] = await withTimeout(
              Promise.all([provider.getBalance(controllerAddress), contract.owner() as Promise<string>]),
              4500,
              'Lasna controller state',
            );
            state.controller = {
              reachable: true,
              balanceReact: Number(ethers.formatEther(balWei)).toFixed(4),
              owner: ethers.getAddress(owner),
            };

            const readRuleById = async (id: string): Promise<OnChainBreakerRule | null> => {
              const rawRule = (await withTimeout(contract.breakerRules(id), 4000, 'Lasna breakerRules')) as {
                originChainId: bigint;
                originContract: string;
                topic0: bigint;
                destinationChainId: bigint;
                destinationGuard: string;
                callbackGasLimit: bigint;
                cooldownSec: bigint;
                lastTrippedAt: bigint;
                active: boolean;
              };
              const originAddr = ethers.getAddress(rawRule.originContract);
              if (originAddr === ethers.ZeroAddress) return null;
              const destGuardAddr = ethers.getAddress(rawRule.destinationGuard);
              return {
                ruleId: id,
                originChainId: Number(rawRule.originChainId),
                originContract: originAddr,
                topic0: `0x${rawRule.topic0.toString(16).padStart(64, '0')}`,
                destinationChainId: Number(rawRule.destinationChainId),
                destinationGuard: destGuardAddr,
                callbackGasLimit: Number(rawRule.callbackGasLimit),
                cooldownSec: Number(rawRule.cooldownSec),
                lastTrippedAt: Number(rawRule.lastTrippedAt),
                active: rawRule.active,
                destinationMatchesConfigured: destinationGuardAddress
                  ? destGuardAddr.toLowerCase() === destinationGuardAddress.toLowerCase()
                  : null,
              };
            };

            // Enumerate registered breakerRuleIds(0..15)
            const ruleIds: string[] = [];
            for (let i = 0; i < 16; i++) {
              try {
                const id = (await withTimeout(contract.breakerRuleIds(i), 2500, `breakerRuleIds(${i})`)) as string;
                ruleIds.push(id);
              } catch {
                break;
              }
            }
            if (ruleIds.length > 0) {
              const rules = await Promise.all(ruleIds.map((id) => readRuleById(id).catch(() => null)));
              state.discoveredRules = rules.filter((r): r is OnChainBreakerRule => r !== null);
            }

            // Enumerate registered fuelPolicyIds(0..15)
            const policyIds: string[] = [];
            for (let i = 0; i < 16; i++) {
              try {
                const pid = (await withTimeout(contract.fuelPolicyIds(i), 2500, `fuelPolicyIds(${i})`)) as string;
                policyIds.push(pid);
              } catch {
                break;
              }
            }
            if (policyIds.length > 0) {
              const policies = await Promise.all(
                policyIds.map(async (pid): Promise<OnChainFuelPolicy | null> => {
                  try {
                    const rawPolicy = (await withTimeout(contract.fuelPolicies(pid), 3500, 'Lasna fuelPolicies')) as {
                      targetContract: string;
                      minReserveWei: bigint;
                      refillAmountWei: bigint;
                      cooldownSec: bigint;
                      lastRefillAt: bigint;
                      active: boolean;
                    };
                    const target = ethers.getAddress(rawPolicy.targetContract);
                    if (target === ethers.ZeroAddress) return null;
                    return {
                      policyId: pid,
                      targetContract: target,
                      minReserveReact: Number(ethers.formatEther(rawPolicy.minReserveWei)).toFixed(4),
                      refillAmountReact: Number(ethers.formatEther(rawPolicy.refillAmountWei)).toFixed(4),
                      cooldownSec: Number(rawPolicy.cooldownSec),
                      lastRefillAt: Number(rawPolicy.lastRefillAt),
                      active: rawPolicy.active,
                    };
                  } catch {
                    return null;
                  }
                }),
              );
              state.discoveredPolicies = policies.filter((p): p is OnChainFuelPolicy => p !== null);
            }

            const targetRuleId = ruleId ?? state.discoveredRules[0]?.ruleId ?? null;
            if (targetRuleId) {
              state.ruleId = targetRuleId;
              const matched = state.discoveredRules.find((r) => r.ruleId.toLowerCase() === targetRuleId.toLowerCase());
              if (matched) {
                state.rule = {
                  found: true,
                  active: matched.active,
                  originChainId: matched.originChainId,
                  originContract: matched.originContract,
                  topic0: matched.topic0,
                  destinationChainId: matched.destinationChainId,
                  destinationGuard: matched.destinationGuard,
                  callbackGasLimit: matched.callbackGasLimit,
                  cooldownSec: matched.cooldownSec,
                  lastTrippedAt: matched.lastTrippedAt,
                  destinationMatchesConfigured: matched.destinationMatchesConfigured,
                };
              } else {
                try {
                  const fetched = await readRuleById(targetRuleId);
                  state.rule = fetched
                    ? {
                        found: true,
                        active: fetched.active,
                        originChainId: fetched.originChainId,
                        originContract: fetched.originContract,
                        topic0: fetched.topic0,
                        destinationChainId: fetched.destinationChainId,
                        destinationGuard: fetched.destinationGuard,
                        callbackGasLimit: fetched.callbackGasLimit,
                        cooldownSec: fetched.cooldownSec,
                        lastTrippedAt: fetched.lastTrippedAt,
                        destinationMatchesConfigured: fetched.destinationMatchesConfigured,
                      }
                    : {
                        found: false,
                        active: false,
                        originChainId: null,
                        originContract: null,
                        topic0: null,
                        destinationChainId: null,
                        destinationGuard: null,
                        callbackGasLimit: null,
                        cooldownSec: null,
                        lastTrippedAt: null,
                        destinationMatchesConfigured: null,
                      };
                } catch (err) {
                  state.rule = {
                    found: false,
                    active: false,
                    originChainId: null,
                    originContract: null,
                    topic0: null,
                    destinationChainId: null,
                    destinationGuard: null,
                    callbackGasLimit: null,
                    cooldownSec: null,
                    lastTrippedAt: null,
                    destinationMatchesConfigured: null,
                    error: err instanceof Error ? err.message : 'Unable to read breakerRules()',
                  };
                }
              }
            }
          } catch (err) {
            state.controller.error = err instanceof Error ? err.message : 'Controller RPC unreachable';
          }
        })(),
      );
    }

    const readDestinationGuardState = async (guardAddr: string, targetCfg: NetworkConfig) => {
      try {
        const provider = new ethers.JsonRpcProvider(targetCfg.rpcUrl, targetCfg.chainId, { staticNetwork: true });
        const guard = new ethers.Contract(guardAddr, DEST_GUARD_READ_ABI, provider);
        const [balWei, owner, proxy, authCtrl, circuitOpen, totalTrips, lastOriginBlock, lastOriginTxHash] =
          await withTimeout(
            Promise.all([
              provider.getBalance(guardAddr),
              guard.owner() as Promise<string>,
              guard.callbackProxy() as Promise<string>,
              guard.authorizedController() as Promise<string>,
              guard.circuitOpen() as Promise<boolean>,
              guard.totalTrips() as Promise<bigint>,
              guard.lastOriginBlock() as Promise<bigint>,
              guard.lastOriginTxHash() as Promise<string>,
            ]),
            4500,
            `${targetCfg.name} guard state`,
          );

        const authAddr = ethers.getAddress(authCtrl);
        state.destinationGuard = {
          reachable: true,
          balanceEth: Number(ethers.formatEther(balWei)).toFixed(4),
          owner: ethers.getAddress(owner),
          callbackProxy: ethers.getAddress(proxy),
          authorizedController: authAddr,
          circuitOpen,
          totalTrips: Number(totalTrips),
          lastOriginBlock: Number(lastOriginBlock),
          lastOriginTxHash,
          controllerLinked: controllerAddress
            ? authAddr.toLowerCase() === controllerAddress.toLowerCase()
            : null,
        };
      } catch (err) {
        state.destinationGuard.error = err instanceof Error ? err.message : 'DestinationGuard RPC unreachable';
      }
    };

    if (destinationGuardAddress) {
      tasks.push(readDestinationGuardState(destinationGuardAddress, destCfg));
    }

    await Promise.all(tasks);

    // Auto-discover destination guard from active breaker rule if DESTINATION_VAULT_GUARD_ADDRESS is unset
    if (!destinationGuardAddress) {
      const discoveredRule = state.rule?.found ? state.rule : state.discoveredRules[0];
      const discoveredGuard = discoveredRule?.destinationGuard;
      if (discoveredGuard && ethers.isAddress(discoveredGuard)) {
        const discoveredChainId = discoveredRule?.destinationChainId || destChainId;
        const discoveredCfg = getNetworkConfig(discoveredChainId) ?? destCfg;
        state.destinationGuardAddress = ethers.getAddress(discoveredGuard);
        await readDestinationGuardState(state.destinationGuardAddress, discoveredCfg);
      }
    }

    res.json(state);
  });

  app.get('/api/networks', async (_req, res) => {
    const networks = await Promise.all(NETWORKS.map((n) => probeNetwork(n)));
    res.json({ networks });
  });

  app.get('/api/gas-history', async (_req, res) => {
    const lasnaCfg = NETWORKS[0];
    const baseCfg = NETWORKS[1];
    const unichainCfg = NETWORKS[2];

    const [lasnaGas, baseGas, unichainGas] = await Promise.all([
      fetchChainGasGwei(lasnaCfg, 0.15),
      fetchChainGasGwei(baseCfg, 0.012),
      fetchChainGasGwei(unichainCfg, 0.008),
    ]);

    seedGasHistoryIfEmpty(lasnaGas.gwei, baseGas.gwei, unichainGas.gwei);

    const now = new Date();
    const point: GasPoint = {
      time: formatTimeLabel(now),
      timestamp: now.toISOString(),
      lasnaGwei: lasnaGas.gwei,
      baseGwei: baseGas.gwei,
      unichainGwei: unichainGas.gwei,
      source: lasnaGas.live || baseGas.live || unichainGas.live ? 'live-rpc' : 'baseline',
    };
    gasHistoryBuffer.push(point);
    if (gasHistoryBuffer.length > 24) {
      gasHistoryBuffer.shift();
    }

    // Approximate gas cost for a 150,000 gas callback in REACT/ETH units
    const estCostReact = ((lasnaGas.gwei * 150000) / 1e9).toFixed(6);

    const lasnaForecast = computeVolatilityForecast(gasHistoryBuffer.map((p) => p.lasnaGwei));
    const baseForecast = computeVolatilityForecast(gasHistoryBuffer.map((p) => p.baseGwei));
    const unichainForecast = computeVolatilityForecast(gasHistoryBuffer.map((p) => p.unichainGwei));

    const forecastHistory: GasForecastPoint[] = [];
    for (let step = 0; step < 6; step++) {
      const horizonMinutes = (step + 1) * 10;
      const futureTs = new Date(now.getTime() + horizonMinutes * 60_000);
      forecastHistory.push({
        time: formatHorizonLabel(futureTs, horizonMinutes),
        timestamp: futureTs.toISOString(),
        horizonMinutes,
        lasnaTrend: lasnaForecast.series[step],
        baseTrend: baseForecast.series[step],
        unichainTrend: unichainForecast.series[step],
      });
    }

    const summary: GasSummary = {
      lasnaGwei: lasnaGas.gwei,
      baseGwei: baseGas.gwei,
      unichainGwei: unichainGas.gwei,
      estimatedCallbackCostReact: estCostReact,
      updatedAt: now.toISOString(),
      history: [...gasHistoryBuffer],
      forecastHistory,
      forecastMetrics: {
        lasna: lasnaForecast.metric,
        base: baseForecast.metric,
        unichain: unichainForecast.metric,
      },
    };
    res.json(summary);
  });

  app.get('/api/address-balance', async (req, res) => {
    const chainId = Number(req.query.chainId);
    const address = String(req.query.address || '').trim();

    const cfg = getNetworkConfig(chainId);
    if (!cfg) {
      res.status(400).json({ error: 'Unsupported chainId. Use 5318007, 84532, or 1301.' });
      return;
    }
    if (!ethers.isAddress(address)) {
      res.status(400).json({ error: 'Invalid EVM address format.' });
      return;
    }

    try {
      const provider = new ethers.JsonRpcProvider(cfg.rpcUrl, cfg.chainId, { staticNetwork: true });
      const [balanceWei, code] = await withTimeout(
        Promise.all([provider.getBalance(address), provider.getCode(address)]),
        4500,
        `${cfg.name} balance lookup`,
      );
      res.json({
        chainId: cfg.chainId,
        chainName: cfg.name,
        address: ethers.getAddress(address),
        balanceWei: balanceWei.toString(),
        balanceFormatted: Number(ethers.formatEther(balanceWei)).toFixed(4),
        symbol: cfg.symbol,
        isContract: code !== '0x',
        explorerUrl: `${cfg.explorerUrl}/address/${ethers.getAddress(address)}`,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to query EVM RPC.',
      });
    }
  });

  app.get('/api/verify-tx', async (req, res) => {
    const chainId = Number(req.query.chainId);
    const txHash = String(req.query.txHash || '').trim();

    const cfg = getNetworkConfig(chainId);
    if (!cfg) {
      res.status(400).json({ error: 'Unsupported chainId. Use 5318007, 84532, or 1301.' });
      return;
    }
    if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
      res.status(400).json({ error: 'Invalid 32-byte transaction hash.' });
      return;
    }

    try {
      const provider = new ethers.JsonRpcProvider(cfg.rpcUrl, cfg.chainId, { staticNetwork: true });
      const receipt = await withTimeout(provider.getTransactionReceipt(txHash), 4500, `${cfg.name} tx receipt`);
      if (!receipt) {
        res.json({
          chainId: cfg.chainId,
          chainName: cfg.name,
          txHash,
          found: false,
          status: 'Pending',
          blockNumber: null,
          gasUsed: null,
          logCount: 0,
          from: null,
          to: null,
          explorerUrl: `${cfg.explorerUrl}/tx/${txHash}`,
        });
        return;
      }

      res.json({
        chainId: cfg.chainId,
        chainName: cfg.name,
        txHash,
        found: true,
        status: receipt.status === 1 ? 'Confirmed' : 'Reverted',
        blockNumber: receipt.blockNumber,
        gasUsed: receipt.gasUsed.toString(),
        logCount: receipt.logs.length,
        from: receipt.from,
        to: receipt.to,
        explorerUrl: `${cfg.explorerUrl}/tx/${txHash}`,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to verify transaction receipt.',
      });
    }
  });

  app.get('/api/guards', (req, res) => {
    const store = readStore();
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    let guards = store.guards;
    if (statusFilter && statusFilter !== 'All') {
      guards = guards.filter((g) => g.status === statusFilter);
    }
    if (query) {
      guards = guards.filter(
        (g) =>
          g.name.toLowerCase().includes(query) ||
          g.eventSignature.toLowerCase().includes(query) ||
          g.originContract.toLowerCase().includes(query) ||
          g.reactiveContract.toLowerCase().includes(query),
      );
    }

    res.json({ guards });
  });

  app.post('/api/guards', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const name = String(body.name || '').trim();
    const reactiveContract = String(body.reactiveContract || '').trim();
    const originChainId = Number(body.originChainId);
    const originContract = String(body.originContract || '').trim();
    const eventSignature = String(body.eventSignature || '').trim();
    const destinationChainId = Number(body.destinationChainId);
    const destinationGuard = String(body.destinationGuard || '').trim();
    const minFuelReact = String(body.minFuelReact || '1.00').trim();
    const refillAmountReact = String(body.refillAmountReact || '5.00').trim();
    const currentFuelReact = String(body.currentFuelReact || '3.00').trim();
    const cooldownSeconds = Number(body.cooldownSeconds || 300);

    if (!name || name.length < 3) {
      res.status(400).json({ error: 'Guard name must be at least 3 characters.' });
      return;
    }
    if (!ethers.isAddress(reactiveContract) || !ethers.isAddress(originContract) || !ethers.isAddress(destinationGuard)) {
      res.status(400).json({ error: 'All contract fields must be valid EVM addresses.' });
      return;
    }
    if (!eventSignature.includes('(') || !eventSignature.includes(')')) {
      res.status(400).json({ error: 'Event signature must follow Solidity format, e.g. Paused(address).' });
      return;
    }
    const minFuelNum = Number(minFuelReact);
    const currentFuelNum = Number(currentFuelReact);
    const refillNum = Number(refillAmountReact);
    if (Number.isNaN(minFuelNum) || Number.isNaN(currentFuelNum) || Number.isNaN(refillNum) || refillNum <= 0) {
      res.status(400).json({ error: 'Fuel thresholds and refill amounts must be valid positive numbers.' });
      return;
    }

    const now = new Date().toISOString();
    const explicitTopic0 =
      typeof body.topic0 === 'string' && /^0x[0-9a-fA-F]{64}$/.test(body.topic0.trim())
        ? body.topic0.trim().toLowerCase()
        : null;
    const status: GuardStatus = currentFuelNum < minFuelNum ? 'Low Fuel' : 'Nominal';
    const guard: GuardRule = {
      id: `grd_${Date.now().toString(36)}`,
      name,
      reactiveContract: ethers.getAddress(reactiveContract),
      originChainId,
      originContract: ethers.getAddress(originContract),
      eventSignature,
      topic0: explicitTopic0 ?? ethers.id(eventSignature),
      destinationChainId,
      destinationGuard: ethers.getAddress(destinationGuard),
      minFuelReact: minFuelNum.toFixed(2),
      refillAmountReact: refillNum.toFixed(2),
      currentFuelReact: currentFuelNum.toFixed(2),
      cooldownSeconds: Number.isFinite(cooldownSeconds) && cooldownSeconds >= 0 ? cooldownSeconds : 300,
      status,
      createdAt: now,
      updatedAt: now,
    };

    const store = readStore();
    store.guards.unshift(guard);
    writeStore(store);
    res.status(201).json({ guard });
  });

  app.patch('/api/guards/:id', (req, res) => {
    const store = readStore();
    const idx = store.guards.findIndex((g) => g.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Guard rule not found.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const existing = store.guards[idx];
    const nextFuel = body.currentFuelReact !== undefined ? Number(body.currentFuelReact) : Number(existing.currentFuelReact);
    const nextStatus = (body.status as GuardStatus | undefined) || (nextFuel < Number(existing.minFuelReact) ? 'Low Fuel' : 'Nominal');

    store.guards[idx] = {
      ...existing,
      currentFuelReact: Number.isNaN(nextFuel) ? existing.currentFuelReact : nextFuel.toFixed(2),
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    };
    writeStore(store);
    res.json({ guard: store.guards[idx] });
  });

  app.delete('/api/guards/:id', (req, res) => {
    const store = readStore();
    const before = store.guards.length;
    store.guards = store.guards.filter((g) => g.id !== req.params.id);
    if (store.guards.length === before) {
      res.status(404).json({ error: 'Guard rule not found.' });
      return;
    }
    writeStore(store);
    res.json({ deleted: true, id: req.params.id });
  });

  app.get('/api/traces', (req, res) => {
    const store = readStore();
    const guardId = typeof req.query.guardId === 'string' ? req.query.guardId : '';
    const traces = guardId ? store.traces.filter((t) => t.guardId === guardId) : store.traces;
    res.json({ traces });
  });

  app.post('/api/traces', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const guardId = String(body.guardId || '').trim();
    const guardName = String(body.guardName || '').trim();
    const actionType = body.actionType === 'AUTO_FUEL' ? 'AUTO_FUEL' : 'CIRCUIT_BREAKER';
    const originChainId = Number(body.originChainId || 5318007);
    const destinationChainId = Number(body.destinationChainId || 5318007);
    const txHash = String(body.txHash || '').trim();
    const blockNumber = Number(body.blockNumber || 0);
    const callbackCalldata = String(body.callbackCalldata || '0x').trim();
    const latencyMs = Number(body.latencyMs || 1100);

    if (!guardName || !/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
      res.status(400).json({ error: 'Valid guardName and 32-byte 0x txHash are required.' });
      return;
    }

    const trace: ExecutionTrace = {
      id: `trc_${Date.now().toString(36)}`,
      guardId: guardId || 'onchain',
      guardName,
      actionType,
      mode: 'ONCHAIN_VERIFIED',
      originChainId,
      originTxHash: txHash,
      originBlock: Number.isFinite(blockNumber) ? blockNumber : 0,
      reactiveTxHash: txHash,
      reactiveBlock: Number.isFinite(blockNumber) ? blockNumber : 0,
      destinationChainId,
      destinationTxHash: txHash,
      callbackCalldata,
      latencyMs: Number.isFinite(latencyMs) && latencyMs > 0 ? Math.round(latencyMs) : 1100,
      status: 'Confirmed',
      createdAt: new Date().toISOString(),
    };

    const store = readStore();
    store.traces.unshift(trace);
    store.traces = store.traces.slice(0, 40);
    writeStore(store);
    res.status(201).json({ trace });
  });

  app.post('/api/guards/:id/simulate-trip', (req, res) => {
    const store = readStore();
    const idx = store.guards.findIndex((g) => g.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Guard rule not found.' });
      return;
    }

    const guard = store.guards[idx];
    const now = new Date().toISOString();
    const seed = `${guard.id}-${Date.now()}`;
    const originTxHash = ethers.keccak256(ethers.toUtf8Bytes(`origin-${seed}`));
    const reactiveTxHash = ethers.keccak256(ethers.toUtf8Bytes(`lasna-${seed}`));
    const destinationTxHash = ethers.keccak256(ethers.toUtf8Bytes(`callback-${seed}`));
    const ruleId = ethers.solidityPackedKeccak256(
      ['uint256', 'address', 'uint256'],
      [guard.originChainId, guard.originContract, guard.topic0],
    );
    const originBlock = 21491000 + Math.floor(Math.random() * 5000);
    const reactiveBlock = 1843000 + Math.floor(Math.random() * 5000);

    const callbackCalldata = GUARD_ABI.encodeFunctionData('emergencyTrip', [
      ethers.ZeroAddress,
      ruleId,
      originBlock,
      originTxHash,
    ]);

    const trace: ExecutionTrace = {
      id: `trc_${Date.now().toString(36)}`,
      guardId: guard.id,
      guardName: guard.name,
      actionType: 'CIRCUIT_BREAKER',
      mode: 'SIMULATION',
      originChainId: guard.originChainId,
      originTxHash,
      originBlock,
      reactiveTxHash,
      reactiveBlock,
      destinationChainId: guard.destinationChainId,
      destinationTxHash,
      callbackCalldata,
      latencyMs: 980 + Math.floor(Math.random() * 420),
      status: 'Confirmed',
      createdAt: now,
    };

    store.guards[idx] = {
      ...guard,
      status: 'Tripped',
      updatedAt: now,
    };
    store.traces.unshift(trace);
    store.traces = store.traces.slice(0, 40);
    writeStore(store);

    res.status(201).json({ guard: store.guards[idx], trace });
  });

  app.post('/api/guards/:id/simulate-refuel', (req, res) => {
    const store = readStore();
    const idx = store.guards.findIndex((g) => g.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Guard rule not found.' });
      return;
    }

    const guard = store.guards[idx];
    const now = new Date().toISOString();
    const seed = `${guard.id}-fuel-${Date.now()}`;
    const refillNum = Number(guard.refillAmountReact);
    const updatedBalance = (Number(guard.currentFuelReact) + refillNum).toFixed(2);
    const refillWei = ethers.parseEther(guard.refillAmountReact);

    const callbackCalldata = GUARD_ABI.encodeFunctionData('receiveAutoFuel', [
      guard.reactiveContract,
      refillWei,
    ]);

    const trace: ExecutionTrace = {
      id: `trc_${Date.now().toString(36)}`,
      guardId: guard.id,
      guardName: guard.name,
      actionType: 'AUTO_FUEL',
      mode: 'SIMULATION',
      originChainId: 5318007,
      originTxHash: ethers.keccak256(ethers.toUtf8Bytes(`cron-${seed}`)),
      originBlock: 1843200 + Math.floor(Math.random() * 5000),
      reactiveTxHash: ethers.keccak256(ethers.toUtf8Bytes(`refuel-${seed}`)),
      reactiveBlock: 1843201 + Math.floor(Math.random() * 5000),
      destinationChainId: 5318007,
      destinationTxHash: ethers.keccak256(ethers.toUtf8Bytes(`transfer-${seed}`)),
      callbackCalldata,
      latencyMs: 1020 + Math.floor(Math.random() * 260),
      status: 'Confirmed',
      createdAt: now,
    };

    store.guards[idx] = {
      ...guard,
      currentFuelReact: updatedBalance,
      status: guard.status === 'Tripped' ? 'Tripped' : 'Nominal',
      updatedAt: now,
    };
    store.traces.unshift(trace);
    store.traces = store.traces.slice(0, 40);
    writeStore(store);

    res.status(201).json({ guard: store.guards[idx], trace });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Circuit Breaker control plane listening on http://localhost:${PORT}`);
  });
}

startServer();
