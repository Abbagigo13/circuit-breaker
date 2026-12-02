import { Check, ChevronDown, Copy, Terminal } from 'lucide-react';
import { useState } from 'react';
import {
  API_ENDPOINTS_SPEC,
  CONTROLLER_SOLIDITY_SNIPPET,
  DESTINATION_GUARD_SNIPPET,
  FAQ_ITEMS,
  FOUNDRY_DEPLOY_COMMANDS,
  REACTIVE_OMNI_CONSTANTS,
} from '../data/specs.ts';
import type { DeploymentConfig } from '../types.ts';

function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex items-center gap-1.5 border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-700 transition-colors whitespace-nowrap shrink-0"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? 'Copied' : label}
    </button>
  );
}

export function DocsAndReference({ deploymentConfig }: { deploymentConfig?: DeploymentConfig | null }) {
  const [activeDocTab, setActiveDocTab] = useState<'controller' | 'destination' | 'deploy'>('controller');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const systemContract = deploymentConfig?.systemContract || REACTIVE_OMNI_CONSTANTS.systemContract;
  const baseCallbackProxy = deploymentConfig?.baseCallbackProxy || REACTIVE_OMNI_CONSTANTS.baseSepoliaCallbackProxy;

  const activeSnippet =
    activeDocTab === 'controller'
      ? CONTROLLER_SOLIDITY_SNIPPET
      : activeDocTab === 'destination'
        ? DESTINATION_GUARD_SNIPPET
        : FOUNDRY_DEPLOY_COMMANDS;

  const activeFilename =
    activeDocTab === 'controller'
      ? 'Circuit Breaker Controller (contracts/RelayGuardController.sol)'
      : activeDocTab === 'destination'
        ? 'Destination Vault Guard (contracts/DestinationVaultGuard.sol)'
        : 'Foundry CLI Deployment';

  return (
    <>
      {/* 5. ARCHITECTURE — Hairline-Divided 3-Column Network Matrix */}
      <section
        id="architecture"
        className="border-b border-zinc-200 bg-white py-16 dark:border-zinc-800 dark:bg-zinc-950 lg:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="font-mono text-xs text-blue-700 dark:text-blue-400">Technical Architecture</p>
            <h2 className="headline-balance mt-2 font-display text-3xl font-bold tracking-tight text-zinc-950 dark:text-white">
              Single-environment Omni contracts wired to cross-rollup Callback Proxies
            </h2>
            <p className="mt-3 text-base text-zinc-600 dark:text-zinc-400">
              Verified testnet constants and system boundaries used across Circuit Breaker contracts and the RPC
              control plane.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 divide-y divide-zinc-200 border border-zinc-200 bg-zinc-50 lg:grid-cols-3 lg:divide-x lg:divide-y-0 dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="p-6">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Hub Network · Chain 5318007</p>
              <h3 className="mt-1 font-display text-lg font-semibold text-zinc-950 dark:text-white">
                Reactive Lasna (Omni)
              </h3>
              <dl className="mt-4 space-y-2.5 text-xs">
                <div className="flex flex-col gap-0.5">
                  <dt className="text-zinc-500 dark:text-zinc-400">JSON-RPC Endpoint</dt>
                  <dd className="font-mono text-zinc-900 dark:text-zinc-200 break-all">
                    {REACTIVE_OMNI_CONSTANTS.lasnaRpc}
                  </dd>
                </div>
                <div className="flex flex-col gap-0.5">
                  <dt className="text-zinc-500 dark:text-zinc-400">System Contract</dt>
                  <dd className="font-mono text-zinc-900 dark:text-zinc-200 break-all">
                    {systemContract}
                  </dd>
                </div>
                {deploymentConfig?.controllerAddress && (
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-zinc-500 dark:text-zinc-400">Deployed Controller</dt>
                    <dd className="font-mono text-emerald-700 dark:text-emerald-400 break-all">
                      {deploymentConfig.controllerAddress}
                    </dd>
                  </div>
                )}
                <div className="flex flex-col gap-0.5">
                  <dt className="text-zinc-500 dark:text-zinc-400">Consensus</dt>
                  <dd className="text-zinc-800 dark:text-zinc-300">
                    CometBFT (~1s block, instant finality, no RVM)
                  </dd>
                </div>
              </dl>
            </div>

            <div className="p-6">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Origin &amp; Destination · Chain 84532
              </p>
              <h3 className="mt-1 font-display text-lg font-semibold text-zinc-950 dark:text-white">Base Sepolia</h3>
              <dl className="mt-4 space-y-2.5 text-xs">
                <div className="flex flex-col gap-0.5">
                  <dt className="text-zinc-500 dark:text-zinc-400">Callback Proxy</dt>
                  <dd className="font-mono text-zinc-900 dark:text-zinc-200 break-all">
                    {baseCallbackProxy}
                  </dd>
                </div>
                {deploymentConfig?.destinationGuardAddress ? (
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-zinc-500 dark:text-zinc-400">Deployed DestinationVaultGuard</dt>
                    <dd className="font-mono text-emerald-700 dark:text-emerald-400 break-all">
                      {deploymentConfig.destinationGuardAddress}
                    </dd>
                  </div>
                ) : (
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-zinc-500 dark:text-zinc-400">Lasna lREACT Faucet</dt>
                    <dd className="font-mono text-zinc-900 dark:text-zinc-200 break-all">
                      {REACTIVE_OMNI_CONSTANTS.baseSepoliaFaucet}
                    </dd>
                  </div>
                )}
                <div className="flex flex-col gap-0.5">
                  <dt className="text-zinc-500 dark:text-zinc-400">Guard Target</dt>
                  <dd className="text-zinc-800 dark:text-zinc-300">DestinationVaultGuard.emergencyTrip()</dd>
                </div>
              </dl>
            </div>

            <div className="p-6">
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Origin &amp; Destination · Chain 1301
              </p>
              <h3 className="mt-1 font-display text-lg font-semibold text-zinc-950 dark:text-white">
                Unichain Sepolia
              </h3>
              <dl className="mt-4 space-y-2.5 text-xs">
                <div className="flex flex-col gap-0.5">
                  <dt className="text-zinc-500 dark:text-zinc-400">JSON-RPC Endpoint</dt>
                  <dd className="font-mono text-zinc-900 dark:text-zinc-200 break-all">
                    {REACTIVE_OMNI_CONSTANTS.unichainSepoliaRpc}
                  </dd>
                </div>
                <div className="flex flex-col gap-0.5">
                  <dt className="text-zinc-500 dark:text-zinc-400">Monitored Signals</dt>
                  <dd className="text-zinc-800 dark:text-zinc-300">
                    Paused(address), EmergencyWithdraw, Swap anomalies
                  </dd>
                </div>
                <div className="flex flex-col gap-0.5">
                  <dt className="text-zinc-500 dark:text-zinc-400">Block Explorer</dt>
                  <dd className="font-mono text-zinc-900 dark:text-zinc-200 break-all">
                    {REACTIVE_OMNI_CONSTANTS.unichainSepoliaExplorer}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </section>

      {/* 6. DOCUMENTATION & GETTING STARTED */}
      <section
        id="docs"
        className="border-b border-zinc-200 bg-zinc-50 py-16 dark:border-zinc-800 dark:bg-zinc-950/60 lg:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <p className="font-mono text-xs text-blue-700 dark:text-blue-400">
                Documentation &amp; Getting Started
              </p>
              <h2 className="headline-balance mt-2 font-display text-3xl font-bold tracking-tight text-zinc-950 dark:text-white">
                Integrate and deploy in three steps
              </h2>
              <p className="mt-3 text-base text-zinc-600 dark:text-zinc-400">
                Full Solidity{' '}
                <code className="text-sm bg-zinc-200/70 dark:bg-zinc-800 px-1.5 py-0.5">^0.8.29</code> sources live
                inside <code className="text-sm bg-zinc-200/70 dark:bg-zinc-800 px-1.5 py-0.5">/contracts</code>.
              </p>
            </div>

            <div className="flex items-center gap-1 overflow-x-auto border border-zinc-200 bg-white p-1 self-start dark:border-zinc-800 dark:bg-zinc-900">
              <button
                type="button"
                onClick={() => setActiveDocTab('controller')}
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeDocTab === 'controller'
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                Controller Contract
              </button>
              <button
                type="button"
                onClick={() => setActiveDocTab('destination')}
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeDocTab === 'destination'
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                DestinationVaultGuard.sol
              </button>
              <button
                type="button"
                onClick={() => setActiveDocTab('deploy')}
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeDocTab === 'deploy'
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                Getting Started CLI
              </button>
            </div>
          </div>

          <div className="mt-6 overflow-hidden border border-zinc-800 bg-zinc-950">
            <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
              <div className="flex items-center gap-2 text-xs font-mono text-zinc-300">
                <Terminal className="h-4 w-4 text-blue-400" />
                <span>{activeFilename}</span>
              </div>
              <CopyButton text={activeSnippet} label="Copy snippet" />
            </div>
            <pre className="max-h-[420px] overflow-auto p-5 text-xs leading-relaxed text-zinc-200 font-mono">
              <code>{activeSnippet}</code>
            </pre>
          </div>
        </div>
      </section>

      {/* 7. API REFERENCE & FAQ */}
      <section id="api-faq" className="bg-white py-16 dark:bg-zinc-950 lg:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
            {/* API Reference */}
            <div className="lg:col-span-7">
              <p className="font-mono text-xs text-blue-700 dark:text-blue-400">API Reference</p>
              <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                Control Plane REST Endpoints
              </h2>
              <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                Served by Express on port <span className="font-mono">3000</span>. Full schema specifications live in{' '}
                <code className="text-xs bg-zinc-100 dark:bg-zinc-800 px-1 py-0.5">API_DOCUMENTATION.md</code>.
              </p>

              <div className="mt-6 divide-y divide-zinc-200 border border-zinc-200 bg-zinc-50 dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
                {API_ENDPOINTS_SPEC.map((ep) => (
                  <div key={ep.path} className="p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-400">
                          {ep.method}
                        </span>
                        <code className="font-mono text-xs font-medium text-zinc-950 dark:text-zinc-100 truncate">
                          {ep.path}
                        </code>
                      </div>
                      <CopyButton text={ep.curl} label="Copy curl" />
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">{ep.summary}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* FAQ */}
            <div className="lg:col-span-5">
              <p className="font-mono text-xs text-blue-700 dark:text-blue-400">FAQ</p>
              <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                Common Architecture Questions
              </h2>

              <div className="mt-6 divide-y divide-zinc-200 border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
                {FAQ_ITEMS.map((item, idx) => {
                  const isOpen = openFaq === idx;
                  return (
                    <div key={item.q}>
                      <button
                        type="button"
                        onClick={() => setOpenFaq(isOpen ? null : idx)}
                        aria-expanded={isOpen}
                        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-medium text-zinc-950 hover:bg-zinc-50 dark:text-zinc-100 dark:hover:bg-zinc-800/50 transition-colors"
                      >
                        <span>{item.q}</span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-zinc-500 transition-transform duration-150 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <div className="px-5 pb-4 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                          {item.a}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
