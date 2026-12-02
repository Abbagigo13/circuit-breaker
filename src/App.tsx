/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ArrowRight } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ControlConsole } from './components/ControlConsole.tsx';
import { DocsAndReference } from './components/DocsAndReference.tsx';
import { OverviewAndMechanism } from './components/OverviewAndMechanism.tsx';
import { TopBar } from './components/TopBar.tsx';
import type { DeploymentConfig, GasSummary, GuardRule, NetworkStatus } from './types.ts';

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('circuit-breaker-theme');
      if (saved === 'dark' || saved === 'light') return saved;
    }
    return 'dark';
  });

  const [networks, setNetworks] = useState<NetworkStatus[]>([]);
  const [networksLoading, setNetworksLoading] = useState(true);
  const [networksError, setNetworksError] = useState<string | null>(null);

  const [gasSummary, setGasSummary] = useState<GasSummary | null>(null);
  const [gasLoading, setGasLoading] = useState(true);
  const [gasError, setGasError] = useState<string | null>(null);
  const [autoPollGas, setAutoPollGas] = useState(true);

  const [guards, setGuards] = useState<GuardRule[]>([]);
  const [deploymentConfig, setDeploymentConfig] = useState<DeploymentConfig | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem('circuit-breaker-theme', theme);
  }, [theme]);

  const loadNetworks = useCallback(async () => {
    setNetworksLoading(true);
    setNetworksError(null);
    try {
      const res = await fetch('/api/networks');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { networks: NetworkStatus[] };
      setNetworks(data.networks);
    } catch (err) {
      setNetworksError(err instanceof Error ? err.message : 'Unable to probe networks');
    } finally {
      setNetworksLoading(false);
    }
  }, []);

  const loadGasHistory = useCallback(async () => {
    setGasLoading(true);
    setGasError(null);
    try {
      const res = await fetch('/api/gas-history');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as GasSummary;
      setGasSummary(data);
    } catch (err) {
      setGasError(err instanceof Error ? err.message : 'Unable to sample gas price');
    } finally {
      setGasLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/config')
      .then((res) => (res.ok ? (res.json() as Promise<DeploymentConfig>) : null))
      .then((cfg) => {
        if (active && cfg) setDeploymentConfig(cfg);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    void loadNetworks();
    void loadGasHistory();
  }, [loadNetworks, loadGasHistory]);

  useEffect(() => {
    const netTimer = setInterval(() => {
      void loadNetworks();
    }, 10000);
    return () => clearInterval(netTimer);
  }, [loadNetworks]);

  useEffect(() => {
    if (!autoPollGas) return;
    const timer = setInterval(() => {
      void loadGasHistory();
    }, 8000);
    return () => clearInterval(timer);
  }, [autoPollGas, loadGasHistory]);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-screen bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <TopBar
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onNavigate={scrollToSection}
      />

      <main>
        <OverviewAndMechanism
          networks={networks}
          networksLoading={networksLoading}
          networksError={networksError}
          gasSummary={gasSummary}
          gasLoading={gasLoading}
          gasError={gasError}
          guards={guards}
          deploymentConfig={deploymentConfig}
          theme={theme}
          autoPollGas={autoPollGas}
          onToggleAutoPollGas={() => setAutoPollGas((prev) => !prev)}
          onRefreshGas={() => void loadGasHistory()}
          onRefreshNetworks={() => void loadNetworks()}
          onJumpToConsole={() => scrollToSection('console')}
        />

        <ControlConsole
          networks={networks}
          networksLoading={networksLoading}
          deploymentConfig={deploymentConfig}
          onRefreshNetworks={() => void loadNetworks()}
          onGuardsSync={setGuards}
        />

        <DocsAndReference deploymentConfig={deploymentConfig} />

        {/* Clean High-Contrast CTA Band */}
        <section className="border-t border-zinc-200 bg-zinc-950 text-white dark:border-zinc-800">
          <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 py-14 sm:px-6 md:flex-row md:items-center lg:px-8">
            <div>
              <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
                Protect your Reactive contracts today.
              </h2>
              <p className="mt-2 text-sm text-zinc-400">
                Deploy the Circuit Breaker controller on Lasna (5318007) and DestinationVaultGuard on Base or Unichain Sepolia.
              </p>
            </div>
            <button
              type="button"
              onClick={() => scrollToSection('console')}
              className="inline-flex items-center gap-2 bg-white px-5 py-3 text-sm font-medium text-zinc-950 hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0"
            >
              Open Console
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      </main>

      {/* Structured Multi-Column Footer */}
      <footer className="border-t border-zinc-800 bg-zinc-950 text-zinc-400">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
            <div className="md:col-span-5">
              <p className="font-display text-base font-bold text-white">Circuit Breaker</p>
              <p className="mt-2 max-w-xs text-xs leading-relaxed text-zinc-400">
                Auto-Fuel gas continuity and cross-chain emergency circuit breaker control plane built on Reactive Omni.
              </p>
            </div>

            <div className="md:col-span-3 space-y-2.5 text-xs">
              <p className="font-medium text-zinc-200">Product</p>
              <ul className="space-y-2">
                <li>
                  <a href="#overview" className="hover:text-white transition-colors">
                    Overview &amp; Gas Telemetry
                  </a>
                </li>
                <li>
                  <a href="#capabilities" className="hover:text-white transition-colors">
                    Capabilities
                  </a>
                </li>
                <li>
                  <a href="#console" className="hover:text-white transition-colors">
                    Control Console
                  </a>
                </li>
              </ul>
            </div>

            <div className="md:col-span-4 space-y-2.5 text-xs">
              <p className="font-medium text-zinc-200">Resources</p>
              <ul className="space-y-2">
                <li>
                  <a href="#architecture" className="hover:text-white transition-colors">
                    Reactive Omni Architecture
                  </a>
                </li>
                <li>
                  <a href="#docs" className="hover:text-white transition-colors">
                    Solidity Contracts &amp; CLI
                  </a>
                </li>
                <li>
                  <a href="#api-faq" className="hover:text-white transition-colors">
                    API Reference &amp; FAQ
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col justify-between gap-2 border-t border-zinc-800 pt-6 text-xs text-zinc-500 sm:flex-row">
            <span>© 2026 Circuit Breaker · Reactive Omni Buildathon</span>
            <span>Reactive Lasna (5318007) · Base Sepolia (84532) · Unichain Sepolia (1301)</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
