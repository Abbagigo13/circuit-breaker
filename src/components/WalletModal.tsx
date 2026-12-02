import { ethers } from 'ethers';
import { ChevronRight, Eye, ShieldCheck, Wallet, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';

interface EIP6963ProviderInfo {
  uuid: string;
  name: string;
  icon: string;
  rdns: string;
}

interface EIP6963ProviderDetail {
  info: EIP6963ProviderInfo;
  provider: ethers.Eip1193Provider;
}

interface WalletModalProps {
  open: boolean;
  onClose: () => void;
  onConnected: (
    address: string,
    chainId: number,
    walletName: string,
    provider: ethers.Eip1193Provider | null,
  ) => void;
}

const KNOWN_WALLETS: { name: string; rdnsHint: string; fallbackLabel: string }[] = [
  { name: 'MetaMask', rdnsHint: 'io.metamask', fallbackLabel: 'Browser extension' },
  { name: 'Rabby Wallet', rdnsHint: 'io.rabby', fallbackLabel: 'Browser extension' },
  { name: 'OKX Wallet', rdnsHint: 'com.okex.wallet', fallbackLabel: 'Browser extension' },
  { name: 'Coinbase Wallet', rdnsHint: 'com.coinbase.wallet', fallbackLabel: 'Browser extension' },
  { name: 'Phantom', rdnsHint: 'app.phantom', fallbackLabel: 'Browser extension' },
  { name: 'Keplr', rdnsHint: 'app.keplr', fallbackLabel: 'Browser extension' },
  { name: 'SubWallet', rdnsHint: 'app.subwallet', fallbackLabel: 'Browser extension' },
];

function withWalletTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out. Check your wallet extension popup.`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function formatWalletError(err: unknown, walletName: string): string {
  let raw = '';
  let code: number | undefined;

  if (err instanceof Error) {
    raw = err.message;
  } else if (err && typeof err === 'object') {
    const obj = err as { message?: unknown; code?: unknown };
    if (typeof obj.message === 'string') raw = obj.message;
    if (typeof obj.code === 'number') code = obj.code;
  }

  if (code === 4001) {
    return `${walletName} connection request was rejected.`;
  }
  if (
    raw.includes('Failed to connect to MetaMask') ||
    raw.includes('Receiving end does not exist') ||
    raw.includes('Could not establish connection')
  ) {
    return `${walletName} extension background port is unreachable in this frame. Unlock or reload ${walletName}, open the app in its own browser tab, or use Watch Address below.`;
  }
  return raw || `Unable to connect ${walletName}.`;
}

function parseChainId(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = raw.startsWith('0x') ? Number.parseInt(raw, 16) : Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 5318007;
}

export function WalletModal({ open, onClose, onConnected }: WalletModalProps) {
  const [discovered, setDiscovered] = useState<EIP6963ProviderDetail[]>([]);
  const [connectingRdns, setConnectingRdns] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [watchAddress, setWatchAddress] = useState('');

  useEffect(() => {
    if (!open) return;
    setError(null);

    const providersMap = new Map<string, EIP6963ProviderDetail>();

    const handleAnnounce = (event: Event) => {
      const custom = event as CustomEvent<EIP6963ProviderDetail>;
      if (custom.detail?.info?.uuid && custom.detail?.provider) {
        providersMap.set(custom.detail.info.rdns || custom.detail.info.name, custom.detail);
        setDiscovered(Array.from(providersMap.values()));
      }
    };

    window.addEventListener('eip6963:announceProvider', handleAnnounce);
    try {
      window.dispatchEvent(new Event('eip6963:requestProvider'));
    } catch {
      // Ignore third-party provider announcement errors
    }

    return () => {
      window.removeEventListener('eip6963:announceProvider', handleAnnounce);
    };
  }, [open]);

  if (!open) return null;

  const hasLegacyWindowEthereum =
    typeof window !== 'undefined' && Boolean((window as unknown as { ethereum?: ethers.Eip1193Provider }).ethereum);

  const connectEip1193 = async (provider: ethers.Eip1193Provider, walletName: string, key: string) => {
    setError(null);
    setConnectingRdns(key);
    try {
      const accounts = (await withWalletTimeout(
        provider.request({ method: 'eth_requestAccounts' }),
        15000,
        walletName,
      )) as string[];

      if (!Array.isArray(accounts) || !accounts[0]) {
        throw new Error(`No account returned by ${walletName}.`);
      }

      let chainId = 5318007;
      try {
        const rawChain = await withWalletTimeout(provider.request({ method: 'eth_chainId' }), 4000, 'Network lookup');
        chainId = parseChainId(rawChain);
      } catch {
        chainId = 5318007;
      }

      onConnected(ethers.getAddress(accounts[0]), chainId, walletName, provider);
      onClose();
    } catch (err) {
      setError(formatWalletError(err, walletName));
    } finally {
      setConnectingRdns(null);
    }
  };

  const handleSelectProvider = async (detail: EIP6963ProviderDetail) => {
    await connectEip1193(detail.provider, detail.info.name, detail.info.rdns || detail.info.name);
  };

  const handleLegacyInjected = async () => {
    const eth = (window as unknown as { ethereum?: ethers.Eip1193Provider }).ethereum;
    if (!eth) {
      setError('No browser wallet extension detected. Install MetaMask or Rabby, or use Watch Address below.');
      return;
    }
    await connectEip1193(eth, 'Browser Wallet', 'injected');
  };

  const handleWatchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = watchAddress.trim();
    if (!ethers.isAddress(trimmed)) {
      setError('Enter a valid 42-character 0x EVM address to watch.');
      return;
    }
    onConnected(ethers.getAddress(trimmed), 5318007, 'Watch Address', null);
    setWatchAddress('');
    onClose();
  };

  // Merge EIP-6963 discovered providers with known catalog so user only connects to their chosen extension
  const discoveredByKey = new Map(discovered.map((d) => [d.info.rdns.toLowerCase(), d]));
  const extraDiscovered = discovered.filter(
    (d) => !KNOWN_WALLETS.some((k) => d.info.rdns.toLowerCase().includes(k.rdnsHint)),
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="choose-wallet-title"
    >
      <div className="w-full max-w-md border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-zinc-200 px-6 py-5 dark:border-zinc-800">
          <div>
            <p className="font-mono text-[11px] font-medium uppercase tracking-wider text-blue-700 dark:text-blue-400">
              Connect Wallet
            </p>
            <h3 id="choose-wallet-title" className="mt-1 font-display text-xl font-bold text-zinc-950 dark:text-white">
              Choose your wallet
            </h3>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Select the exact browser extension you want to connect. Only detected EIP-6963 providers are triggered.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wallet selector"
            className="flex h-8 w-8 items-center justify-center border border-zinc-200 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Error banner */}
        {error && (
          <div className="mx-6 mt-4 border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Wallet list */}
        <div className="max-h-[340px] overflow-y-auto p-6 space-y-2.5">
          {extraDiscovered.map((detail) => {
            const busy = connectingRdns === (detail.info.rdns || detail.info.name);
            return (
              <button
                key={detail.info.uuid}
                type="button"
                disabled={Boolean(connectingRdns)}
                onClick={() => void handleSelectProvider(detail)}
                className="flex w-full items-center justify-between border border-zinc-200 bg-white px-4 py-3 text-left hover:border-zinc-400 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600 dark:hover:bg-zinc-800/70 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={detail.info.icon}
                    alt={detail.info.name}
                    className="h-8 w-8 rounded object-contain shrink-0 bg-zinc-100 dark:bg-zinc-800 p-1"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-950 dark:text-white truncate">{detail.info.name}</p>
                    <p className="text-xs text-emerald-700 dark:text-emerald-400">
                      {busy ? 'Connecting...' : 'Detected · EIP-6963 extension'}
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-zinc-400 shrink-0" />
              </button>
            );
          })}

          {KNOWN_WALLETS.map((item) => {
            const match = Array.from(discoveredByKey.entries()).find(([rdns]) => rdns.includes(item.rdnsHint))?.[1];
            const isDetected = Boolean(match);
            const busy = match && connectingRdns === (match.info.rdns || match.info.name);

            return (
              <button
                key={item.name}
                type="button"
                disabled={Boolean(connectingRdns)}
                onClick={() => {
                  if (match) {
                    void handleSelectProvider(match);
                  } else {
                    setError(`${item.name} browser extension was not detected in this browser.`);
                  }
                }}
                className={`flex w-full items-center justify-between border px-4 py-3 text-left transition-colors ${
                  isDetected
                    ? 'border-zinc-300 bg-white hover:border-zinc-900 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:border-zinc-500 dark:hover:bg-zinc-800/80'
                    : 'border-zinc-200 bg-zinc-50/70 opacity-70 hover:opacity-100 dark:border-zinc-800/80 dark:bg-zinc-950'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {match?.info.icon ? (
                    <img
                      src={match.info.icon}
                      alt={item.name}
                      className="h-8 w-8 rounded object-contain shrink-0 bg-zinc-100 dark:bg-zinc-800 p-1"
                    />
                  ) : (
                    <div className="flex h-8 w-8 items-center justify-center border border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 shrink-0">
                      <Wallet className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-950 dark:text-white truncate">{item.name}</p>
                    <p
                      className={`text-xs ${
                        isDetected ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-500 dark:text-zinc-500'
                      }`}
                    >
                      {busy ? 'Connecting...' : isDetected ? 'Detected · Ready to connect' : item.fallbackLabel}
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-zinc-400 shrink-0" />
              </button>
            );
          })}

          {discovered.length === 0 && hasLegacyWindowEthereum && (
            <button
              type="button"
              disabled={Boolean(connectingRdns)}
              onClick={() => void handleLegacyInjected()}
              className="flex w-full items-center justify-between border border-blue-200 bg-blue-50/50 px-4 py-3 text-left hover:bg-blue-50 dark:border-blue-900/60 dark:bg-blue-950/20 dark:hover:bg-blue-950/40 transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center border border-blue-200 bg-white text-blue-700 dark:border-blue-800 dark:bg-zinc-900 dark:text-blue-400">
                  <Wallet className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-medium text-zinc-950 dark:text-white">Default Injected Wallet</p>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">Connect via window.ethereum fallback</p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-zinc-400" />
            </button>
          )}
        </div>

        {/* Read-only watch address fallback */}
        <form
          onSubmit={handleWatchSubmit}
          className="border-t border-zinc-200 bg-zinc-50/60 px-6 py-4 dark:border-zinc-800 dark:bg-zinc-900/40"
        >
          <label
            htmlFor="watch-address-input"
            className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
          >
            <Eye className="h-3.5 w-3.5" />
            Watch Address (No Extension Required)
          </label>
          <div className="mt-2 flex gap-2">
            <input
              id="watch-address-input"
              type="text"
              value={watchAddress}
              onChange={(e) => setWatchAddress(e.target.value)}
              placeholder="0x... EVM address"
              className="min-w-0 flex-1 border border-zinc-300 bg-white px-3 py-1.5 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-blue-700 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
            <button
              type="submit"
              className="border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap"
            >
              Watch
            </button>
          </div>
        </form>

        {/* Footer */}
        <div className="flex items-center gap-2 border-t border-zinc-200 bg-zinc-50 px-6 py-3.5 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
          <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
          <span>Reactive Lasna (5318007) &amp; Base Sepolia (84532) ready</span>
        </div>
      </div>
    </div>
  );
}
