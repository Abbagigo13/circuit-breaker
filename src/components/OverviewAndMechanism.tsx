import {
  Activity,
  ArrowRight,
  Cpu,
  Fuel,
  Layers,
  Lock,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Zap,
} from 'lucide-react';
import type { DeploymentConfig, GasSummary, GuardRule, NetworkStatus } from '../types.ts';
import { ConnectivityDot } from './ChainConnectivityDot.tsx';
import { GasPriceChart } from './GasPriceChart.tsx';

function shortAddr(addr: string): string {
  if (addr.length <= 16) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

interface OverviewAndMechanismProps {
  networks: NetworkStatus[];
  networksLoading: boolean;
  networksError: string | null;
  gasSummary: GasSummary | null;
  gasLoading: boolean;
  gasError: string | null;
  guards: GuardRule[];
  deploymentConfig?: DeploymentConfig | null;
  theme: 'light' | 'dark';
  autoPollGas: boolean;
  onToggleAutoPollGas: () => void;
  onRefreshGas: () => void;
  onRefreshNetworks: () => void;
  onJumpToConsole: () => void;
}

const CAPABILITIES = [
  {
    icon: Layers,
    title: 'Unified Omni state',
    desc: 'Targets Reactive Omni’s single Solidity environment without RVM split-brain, so rule edits apply on the next ~1s block.',
  },
  {
    icon: Fuel,
    title: 'Auto-Fuel reserve sweeps',
    desc: 'Checks registered contract lREACT balances on CRON and reactive ticks, topping up reserves before subscriptions starve.',
  },
  {
    icon: Lock,
    title: 'Proxy-enforced callbacks',
    desc: 'Destination vaults verify msg.sender against the chain Callback Proxy (0x476F...3585 on Base Sepolia) and controller ID.',
  },
  {
    icon: ShieldCheck,
    title: 'Instant-finality tripping',
    desc: 'CometBFT consensus commits blocks permanently in ~1 second, preventing false-positive circuit trips on orphaned blocks.',
  },
  {
    icon: Activity,
    title: 'Cooldown drain protection',
    desc: 'Per-policy cooldownSec windows prevent rapid repeated refills or consecutive trip callbacks during congestion.',
  },
  {
    icon: Cpu,
    title: 'Live RPC & ABI verification',
    desc: 'Query eth_getBalance, verify bytecode presence, encode emergencyTrip calldata, and inspect real testnet receipts.',
  },
];

export function OverviewAndMechanism({
  networks,
  networksLoading,
  networksError,
  gasSummary,
  gasLoading,
  gasError,
  guards,
  deploymentConfig,
  theme,
  autoPollGas,
  onToggleAutoPollGas,
  onRefreshGas,
  onRefreshNetworks,
  onJumpToConsole,
}: OverviewAndMechanismProps) {
  const activeCount = guards.length;
  const lowFuelCount = guards.filter((g) => g.status === 'Low Fuel').length;
  const trippedCount = guards.filter((g) => g.status === 'Tripped').length;
  const pooledReserve = guards
    .reduce((acc, g) => acc + (Number.isFinite(Number(g.currentFuelReact)) ? Number(g.currentFuelReact) : 0), 0)
    .toFixed(2);
  const reachableNetworks = networks.filter((n) => n.reachable).length;

  return (
    <>
      {/* 1. OVERVIEW HERO + LIVE TOPOLOGY STRIP + KPI STRIP + RECHARTS GAS */}
      <section id="overview" className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto max-w-7xl px-4 pt-14 pb-12 sm:px-6 lg:px-8 lg:pt-20">
          <div className="max-w-3xl">
            <p className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
              Reactive Omni · Lasna Chain 5318007 · Base &amp; Unichain Sepolia
            </p>
            <h1 className="headline-balance mt-4 font-display text-4xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-6xl leading-[1.05]">
              Fail-safe callbacks and gas continuity for Reactive contracts.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-zinc-600 dark:text-zinc-400">
              Circuit Breaker pairs an automated <span className="font-medium text-zinc-950 dark:text-white">lREACT</span>{' '}
              fuel regulator with an instant-finality cross-chain trip controller inside a single Reactive Omni
              Solidity contract.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onJumpToConsole}
                className="inline-flex items-center gap-2 bg-zinc-950 px-5 py-2.5 text-sm font-medium text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0"
              >
                Open Console
                <ArrowRight className="h-4 w-4" />
              </button>
              <a
                href="#docs"
                className="inline-flex items-center border border-zinc-300 bg-white px-5 py-2.5 text-sm font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-900 transition-colors whitespace-nowrap shrink-0"
              >
                Read Contracts
              </a>
            </div>
          </div>

          {/* Render-style Architectural Infrastructure Frame (Hero Live Topology + Terminal Readout) */}
          <div className="mt-12 border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/50">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 px-5 py-3 text-xs dark:border-zinc-800">
              <div className="flex items-center gap-3 font-mono text-zinc-600 dark:text-zinc-400">
                <span>Circuit Breaker</span>
                <span aria-hidden="true">›</span>
                <span className="text-zinc-950 dark:text-white">Reactive Omni Topology</span>
              </div>
              <button
                type="button"
                onClick={onRefreshNetworks}
                disabled={networksLoading}
                className="inline-flex items-center gap-1.5 border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <RefreshCw className={`h-3 w-3 ${networksLoading ? 'animate-spin' : ''}`} />
                Probe RPCs
              </button>
            </div>

            <div className="grid grid-cols-1 divide-y divide-zinc-200 lg:grid-cols-12 lg:divide-x lg:divide-y-0 dark:divide-zinc-800">
              {/* Left 7 cols: Live Connected Nodes */}
              <div className="lg:col-span-7 p-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {networksLoading && networks.length === 0
                    ? [0, 1, 2].map((i) => (
                        <div
                          key={i}
                          className="h-24 border border-zinc-200 bg-white p-3.5 animate-pulse dark:border-zinc-800 dark:bg-zinc-950"
                        />
                      ))
                    : networks.map((net) => (
                        <div
                          key={net.chainId}
                          className="border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-zinc-950 dark:text-white truncate">
                              {net.name}
                            </span>
                            <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
                              {net.chainId}
                            </span>
                          </div>
                          <div className="mt-2.5">
                            <ConnectivityDot syncStatus={net.syncStatus} latencyMs={net.latencyMs} />
                          </div>
                          <div className="mt-3 flex items-baseline justify-between border-t border-zinc-100 pt-2.5 text-xs dark:border-zinc-800/80">
                            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">Block</span>
                            <span className="font-mono font-semibold text-zinc-950 dark:text-white tabular-nums">
                              {net.blockNumber !== null ? `#${net.blockNumber.toLocaleString()}` : '—'}
                            </span>
                          </div>
                        </div>
                      ))}
                </div>
                {networksError && (
                  <p className="mt-3 text-xs text-red-700 dark:text-red-400">RPC probe warning: {networksError}</p>
                )}
              </div>

              {/* Right 5 cols: Deterministic Console Readout */}
              <div className="lg:col-span-5 bg-zinc-950 p-5 font-mono text-xs text-zinc-300">
                <div className="flex items-center justify-between border-b border-zinc-800 pb-2.5 text-zinc-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Terminal className="h-3.5 w-3.5 text-blue-400" />
                    CircuitBreakerController · 5318007
                  </span>
                  <span className="text-emerald-400">CometBFT</span>
                </div>
                <div className="mt-3 space-y-1.5 leading-relaxed">
                  <p>
                    <span className="text-zinc-500">system_contract</span>{' '}
                    <span className="text-zinc-100">
                      {shortAddr(deploymentConfig?.systemContract || '0x8888888888888888888888888888888888888888')}
                    </span>
                  </p>
                  {deploymentConfig?.controllerAddress && (
                    <p>
                      <span className="text-zinc-500">controller     </span>{' '}
                      <span className="text-zinc-100">{shortAddr(deploymentConfig.controllerAddress)}</span>
                    </p>
                  )}
                  <p>
                    <span className="text-zinc-500">callback_proxy </span>{' '}
                    <span className="text-zinc-100">
                      {shortAddr(deploymentConfig?.baseCallbackProxy || '0x476F44b11F5C942c58f4c8E3d0300E5710743585')}{' '}
                      (Base 84532)
                    </span>
                  </p>
                  <p>
                    <span className="text-zinc-500">auto_fuel_sweep</span>{' '}
                    <span className="text-emerald-400">armed ({pooledReserve} lREACT pooled)</span>
                  </p>
                  <p>
                    <span className="text-zinc-500">topic0_watch   </span>{' '}
                    <span className="text-blue-400">Paused(address) → emergencyTrip()</span>
                  </p>
                </div>
              </div>
            </div>

            {/* 4-Column Hairline KPI Row */}
            <div className="grid grid-cols-1 divide-y divide-zinc-200 border-t border-zinc-200 bg-white sm:grid-cols-2 sm:divide-x lg:grid-cols-4 lg:divide-y-0 dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-950">
              <div className="px-6 py-5">
                <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Registered Guards</p>
                <p className="mt-2 font-mono text-2xl font-bold text-zinc-950 dark:text-white tabular-nums">
                  {activeCount}
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  {lowFuelCount} low fuel · {trippedCount} tripped
                </p>
              </div>

              <div className="px-6 py-5">
                <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Pooled Gas Reserve</p>
                <p className="mt-2 font-mono text-2xl font-bold text-zinc-950 dark:text-white tabular-nums">
                  {pooledReserve} <span className="text-sm font-normal text-zinc-500">lREACT</span>
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">Tracked across Lasna policies</p>
              </div>

              <div className="px-6 py-5">
                <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Lasna Callback Est.</p>
                <p className="mt-2 font-mono text-2xl font-bold text-zinc-950 dark:text-white tabular-nums">
                  {gasSummary ? gasSummary.estimatedCallbackCostReact : '—'}{' '}
                  <span className="text-sm font-normal text-zinc-500">lREACT</span>
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">150,000 gas callback at spot Gwei</p>
              </div>

              <div className="px-6 py-5">
                <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Connected Testnets</p>
                <p className="mt-2 font-mono text-2xl font-bold text-zinc-950 dark:text-white tabular-nums">
                  {reachableNetworks} / {networks.length || 3}
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">~1.0s CometBFT finality</p>
              </div>
            </div>

            {/* Dynamic Recharts Gas Price Chart directly integrated */}
            <GasPriceChart
              gasSummary={gasSummary}
              loading={gasLoading}
              error={gasError}
              theme={theme}
              autoPoll={autoPollGas}
              onToggleAutoPoll={onToggleAutoPollGas}
              onRefresh={onRefreshGas}
            />
          </div>
        </div>
      </section>

      {/* 2. RENDER-STYLE 2-COLUMN SPLIT ARCHITECTURAL PANELS (No boxed card-soup) */}
      <section className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto max-w-7xl grid grid-cols-1 divide-y divide-zinc-200 lg:grid-cols-2 lg:divide-x lg:divide-y-0 dark:divide-zinc-800">
          {/* Left Architectural Panel: Auto-Fuel */}
          <div className="px-6 py-14 sm:px-10 lg:py-16">
            <h2 className="headline-balance font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-3xl">
              Autonomous gas reserve sweeps that prevent silent stalls
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              Every <code className="font-mono text-xs">react()</code> and CRON tick invokes{' '}
              <code className="font-mono text-xs">sweepAutoFuel()</code>, checking registered contract balances against{' '}
              <code className="font-mono text-xs">minReserveWei</code> and dispatching top-ups within cooldown limits.
            </p>
            <a
              href="#docs"
              className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
            >
              Auto-Fuel contract docs →
            </a>

            <div className="mt-8 border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center justify-between text-xs font-mono text-zinc-500 dark:text-zinc-400 pb-3 border-b border-zinc-200 dark:border-zinc-800">
                <span>POLICY RESERVE MONITOR</span>
                <span>MIN THRESHOLD</span>
              </div>
              <div className="mt-3 space-y-2.5 text-xs font-mono">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-900 dark:text-zinc-100">Base Vault Guard</span>
                  <span className="text-emerald-700 dark:text-emerald-400 tabular-nums">4.85 / 1.50 lREACT</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-zinc-900 dark:text-zinc-100">Unichain LP Guard</span>
                  <span className="text-amber-700 dark:text-amber-400 tabular-nums">1.18 → Refill +6.00</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right Architectural Panel: Instant-Finality Circuit Breaker */}
          <div className="px-6 py-14 sm:px-10 lg:py-16">
            <h2 className="headline-balance font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-3xl">
              Cross-chain emergency trips authenticated via Callback Proxy
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              Subscribe to <code className="font-mono text-xs">Paused(address)</code> or withdrawal anomalies on Base
              Sepolia and Unichain Sepolia. Reactive Omni evaluates logs in ~1s and calls{' '}
              <code className="font-mono text-xs">DestinationVaultGuard.emergencyTrip()</code>.
            </p>
            <a
              href="#console"
              onClick={(e) => {
                e.preventDefault();
                onJumpToConsole();
              }}
              className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
            >
              Test calldata encoding →
            </a>

            <div className="mt-8 border border-zinc-200 bg-zinc-950 p-4 font-mono text-xs text-zinc-300">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-2.5 text-zinc-500">
                <span>CALLBACK STREAM</span>
                <span className="text-emerald-400">VERIFIED</span>
              </div>
              <div className="mt-3 space-y-1.5">
                <p>
                  <span className="text-zinc-500">origin </span> 84532 · Paused(address)
                </p>
                <p>
                  <span className="text-zinc-500">lasna  </span> 5318007 · react() finality 1.1s
                </p>
                <p>
                  <span className="text-zinc-500">proxy  </span> 0x476F...3585 → emergencyTrip()
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. RENDER-STYLE FLAT CAPABILITY GRID (Icon + Heading + Copy, ZERO cards) */}
      <section id="capabilities" className="border-b border-zinc-200 bg-white py-16 dark:border-zinc-800 dark:bg-zinc-950 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="headline-balance font-display text-3xl font-bold tracking-tight text-zinc-950 dark:text-white sm:text-4xl">
              Intuitive infrastructure designed for Reactive Omni
            </h2>
            <p className="mt-3 text-base text-zinc-600 dark:text-zinc-400">
              Ship resilient cross-chain automations with deterministic primitives instead of brittle off-chain bots.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <div key={cap.title} className="flex flex-col items-start">
                  <Icon className="h-5 w-5 text-blue-700 dark:text-blue-400" />
                  <h3 className="mt-4 font-display text-base font-semibold text-zinc-950 dark:text-white">
                    {cap.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">{cap.desc}</p>
                </div>
              );
            })}
          </div>

          <div className="mt-12 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onJumpToConsole}
              className="inline-flex items-center gap-2 bg-zinc-950 px-4 py-2.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 transition-colors"
            >
              <Zap className="h-3.5 w-3.5" />
              Launch Control Plane
            </button>
            <a
              href="#architecture"
              className="inline-flex items-center border border-zinc-300 px-4 py-2.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-900 transition-colors"
            >
              View Network Constants
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
