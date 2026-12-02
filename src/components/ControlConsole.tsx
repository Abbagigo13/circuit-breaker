import { ethers } from 'ethers';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Fuel,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type {
  AddressInspection,
  DeploymentConfig,
  ExecutionTrace,
  GuardRule,
  GuardStatus,
  LiveContractState,
  NetworkStatus,
  OnChainBreakerRule,
  TxVerification,
} from '../types.ts';
import { ConnectivityDot } from './ChainConnectivityDot.tsx';
import { WalletModal } from './WalletModal.tsx';

interface ControlConsoleProps {
  networks: NetworkStatus[];
  networksLoading: boolean;
  deploymentConfig?: DeploymentConfig | null;
  onRefreshNetworks: () => void;
  onGuardsSync?: (guards: GuardRule[]) => void;
}

const CHAIN_LABELS: Record<number, string> = {
  5318007: 'Reactive Lasna',
  84532: 'Base Sepolia',
  1301: 'Unichain Sepolia',
};

const PLACEHOLDER_ADDRESSES = new Set([
  '0x8888888888888888888888888888888888888888',
  '0x476f44b11f5c942c58f4c8e3d0300e5710743585',
  '0x2afafd298b23b62760711756088f75b7409f5967',
  '0x0000000000000000000000000000000000000000',
]);

function isPlaceholderAddress(addr: string): boolean {
  return PLACEHOLDER_ADDRESSES.has(addr.trim().toLowerCase());
}

const CONTROLLER_WRITE_ABI = [
  'function registerBreakerRule(uint256 originChainId, address originContract, uint256 topic0, uint256 destinationChainId, address destinationGuard, uint64 callbackGasLimit, uint64 cooldownSec) returns (bytes32)',
  'function registerFuelPolicy(address targetContract, uint256 minReserveWei, uint256 refillAmountWei, uint64 cooldownSec) returns (bytes32)',
  'function sweepAutoFuel()',
];

const DEST_GUARD_WRITE_ABI = ['function resetBreaker()'];

const CHAIN_ADD_PARAMS: Record<
  number,
  {
    chainId: string;
    chainName: string;
    nativeCurrency: { name: string; symbol: string; decimals: number };
    rpcUrls: string[];
    blockExplorerUrls: string[];
  }
> = {
  5318007: {
    chainId: '0x512577',
    chainName: 'Reactive Lasna Testnet',
    nativeCurrency: { name: 'lREACT', symbol: 'lREACT', decimals: 18 },
    rpcUrls: ['https://lasna-rpc.rnk.dev/'],
    blockExplorerUrls: ['https://lasna.reactscan.net'],
  },
  84532: {
    chainId: '0x14a34',
    chainName: 'Base Sepolia',
    nativeCurrency: { name: 'Sepolia ETH', symbol: 'ETH', decimals: 18 },
    rpcUrls: ['https://sepolia.base.org'],
    blockExplorerUrls: ['https://sepolia.basescan.org'],
  },
  1301: {
    chainId: '0x515',
    chainName: 'Unichain Sepolia',
    nativeCurrency: { name: 'Sepolia ETH', symbol: 'ETH', decimals: 18 },
    rpcUrls: ['https://sepolia.unichain.org'],
    blockExplorerUrls: ['https://sepolia.uniscan.xyz'],
  },
};

function formatTxError(err: unknown): string {
  if (err && typeof err === 'object') {
    const obj = err as { shortMessage?: unknown; reason?: unknown; message?: unknown; code?: unknown };
    if (obj.code === 4001 || obj.code === 'ACTION_REJECTED') {
      return 'Transaction rejected in wallet.';
    }
    if (typeof obj.shortMessage === 'string' && obj.shortMessage) return obj.shortMessage;
    if (typeof obj.reason === 'string' && obj.reason) return obj.reason;
    if (typeof obj.message === 'string' && obj.message) return obj.message;
  }
  return 'Transaction failed.';
}

function shortHex(value: string): string {
  if (value.length <= 16) return value;
  return `${value.slice(0, 8)}...${value.slice(-6)}`;
}

const KNOWN_TOPIC_SIGNATURES: Record<string, string> = {
  [ethers.id('Paused(address)').toLowerCase()]: 'Paused(address)',
  [ethers.id('EmergencyWithdraw(address,uint256)').toLowerCase()]: 'EmergencyWithdraw(address,uint256)',
  [ethers.id('OracleDeviation(bytes32,uint256)').toLowerCase()]: 'OracleDeviation(bytes32,uint256)',
  [ethers.id('CircuitBroken(bytes32,address)').toLowerCase()]: 'CircuitBroken(bytes32,address)',
};

function StatusLabel({ status }: { status: GuardStatus }) {
  if (status === 'Nominal') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        Nominal
      </span>
    );
  }
  if (status === 'Low Fuel') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
        <Fuel className="h-3.5 w-3.5 shrink-0" />
        Low Fuel
      </span>
    );
  }
  if (status === 'Tripped') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400 whitespace-nowrap">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
        Tripped
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
      Paused
    </span>
  );
}

export function ControlConsole({
  networks,
  networksLoading,
  deploymentConfig = null,
  onRefreshNetworks,
  onGuardsSync,
}: ControlConsoleProps) {
  const [guards, setGuards] = useState<GuardRule[]>([]);
  const [traces, setTraces] = useState<ExecutionTrace[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'All' | GuardStatus>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyGuardId, setBusyGuardId] = useState<string | null>(null);
  const [importingRuleId, setImportingRuleId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Explicit user-driven EIP-6963 Wallet Modal state
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [walletChainId, setWalletChainId] = useState<number | null>(null);
  const [walletName, setWalletName] = useState<string | null>(null);
  const [walletProvider, setWalletProvider] = useState<ethers.Eip1193Provider | null>(null);

  const configPrefilledRef = useRef(false);
  const [signOnChain, setSignOnChain] = useState(false);
  const [signingStatus, setSigningStatus] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formState, setFormState] = useState({
    name: '',
    reactiveContract: '0x8888888888888888888888888888888888888888',
    originChainId: 84532,
    originContract: '0x476F44b11F5C942c58f4c8E3d0300E5710743585',
    eventSignature: 'Paused(address)',
    destinationChainId: 1301,
    destinationGuard: '0x2afaFD298b23b62760711756088F75B7409f5967',
    minFuelReact: '1.50',
    refillAmountReact: '5.00',
    currentFuelReact: '4.00',
    cooldownSeconds: 300,
  });

  const [inspectChainId, setInspectChainId] = useState<number>(5318007);
  const [inspectAddress, setInspectAddress] = useState<string>('0x8888888888888888888888888888888888888888');
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [inspectResult, setInspectResult] = useState<AddressInspection | null>(null);

  const [verifyChainId, setVerifyChainId] = useState<number>(84532);
  const [verifyTxHash, setVerifyTxHash] = useState<string>('');
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<TxVerification | null>(null);

  const [expandedTraceId, setExpandedTraceId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [stateControllerAddr, setStateControllerAddr] = useState<string>('');
  const [stateDestGuardAddr, setStateDestGuardAddr] = useState<string>('');
  const [stateRuleId, setStateRuleId] = useState<string>('');
  const [contractState, setContractState] = useState<LiveContractState | null>(null);
  const [contractStateLoading, setContractStateLoading] = useState(false);
  const [contractStateError, setContractStateError] = useState<string | null>(null);

  const loadContractState = useCallback(
    async (opts?: { ctrl?: string; guard?: string; ruleId?: string; autoPrefill?: boolean }) => {
      const ctrl = (opts?.ctrl ?? stateControllerAddr).trim();
      const guard = (opts?.guard ?? stateDestGuardAddr).trim();
      const rule = (opts?.ruleId ?? stateRuleId).trim();
      if (!ctrl && !guard) return;

      setContractStateLoading(true);
      setContractStateError(null);
      try {
        const params = new URLSearchParams();
        if (ctrl) params.set('controllerAddress', ctrl);
        if (guard) params.set('destinationGuardAddress', guard);
        if (rule) params.set('ruleId', rule);
        const res = await fetch(`/api/contract-state?${params.toString()}`);
        const data = (await res.json()) as LiveContractState & { error?: string };
        if (!res.ok) throw new Error(data.error || 'Failed to read contract state.');
        setContractState(data);

        if (opts?.autoPrefill) {
          const firstActiveRule = data.discoveredRules.find((r) => r.active) ?? data.discoveredRules[0];
          const resolvedDestGuard =
            deploymentConfig?.destinationGuardAddress ||
            data.destinationGuardAddress ||
            firstActiveRule?.destinationGuard ||
            '';
          const resolvedRuleId = firstActiveRule?.ruleId || data.ruleId || '';

          if (resolvedDestGuard) {
            setStateDestGuardAddr((curr) => (curr.trim() ? curr : resolvedDestGuard));
            setFormState((prev) =>
              isPlaceholderAddress(prev.destinationGuard)
                ? { ...prev, destinationGuard: resolvedDestGuard }
                : prev,
            );
          }
          if (resolvedRuleId) {
            setStateRuleId((curr) => (curr.trim() ? curr : resolvedRuleId));
          }
        }
      } catch (err) {
        setContractStateError(err instanceof Error ? err.message : 'Unable to query contract views.');
      } finally {
        setContractStateLoading(false);
      }
    },
    [stateControllerAddr, stateDestGuardAddr, stateRuleId, deploymentConfig],
  );

  useEffect(() => {
    if (!deploymentConfig || configPrefilledRef.current) return;
    if (deploymentConfig.controllerAddress || deploymentConfig.destinationGuardAddress) {
      configPrefilledRef.current = true;
      setFormState((prev) => ({
        ...prev,
        reactiveContract: deploymentConfig.controllerAddress ?? prev.reactiveContract,
        destinationGuard: deploymentConfig.destinationGuardAddress ?? prev.destinationGuard,
      }));
      if (deploymentConfig.controllerAddress) {
        setStateControllerAddr(deploymentConfig.controllerAddress);
        setInspectAddress((curr) =>
          curr === '0x8888888888888888888888888888888888888888' ? deploymentConfig.controllerAddress! : curr,
        );
      }
      if (deploymentConfig.destinationGuardAddress) {
        setStateDestGuardAddr(deploymentConfig.destinationGuardAddress);
      }
      void loadContractState({
        ctrl: deploymentConfig.controllerAddress ?? '',
        guard: deploymentConfig.destinationGuardAddress ?? '',
        autoPrefill: true,
      });
    }
  }, [deploymentConfig, loadContractState]);

  const loadConsoleData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'All') params.set('status', statusFilter);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());

      const [guardsRes, allGuardsRes, tracesRes] = await Promise.all([
        fetch(`/api/guards?${params.toString()}`),
        fetch('/api/guards'),
        fetch('/api/traces'),
      ]);
      if (!guardsRes.ok || !allGuardsRes.ok || !tracesRes.ok) {
        throw new Error('Failed to load guard registry and execution traces.');
      }
      const guardsJson = (await guardsRes.json()) as { guards: GuardRule[] };
      const allGuardsJson = (await allGuardsRes.json()) as { guards: GuardRule[] };
      const tracesJson = (await tracesRes.json()) as { traces: ExecutionTrace[] };
      setGuards(guardsJson.guards);
      setTraces(tracesJson.traces);
      if (onGuardsSync) {
        onGuardsSync(allGuardsJson.guards);
      }
      if (tracesJson.traces.length > 0 && !expandedTraceId) {
        setExpandedTraceId(tracesJson.traces[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Circuit Breaker backend.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchQuery, expandedTraceId, onGuardsSync]);

  useEffect(() => {
    void loadConsoleData();
  }, [loadConsoleData]);

  const showFeedback = (kind: 'success' | 'error', text: string) => {
    setFeedback({ kind, text });
    setTimeout(() => {
      setFeedback((curr) => (curr?.text === text ? null : curr));
    }, 5500);
  };

  const ensureWalletChain = async (provider: ethers.Eip1193Provider, targetChainId: number) => {
    const rawHex = await provider.request({ method: 'eth_chainId' });
    const currentId =
      typeof rawHex === 'string'
        ? rawHex.startsWith('0x')
          ? Number.parseInt(rawHex, 16)
          : Number(rawHex)
        : Number(rawHex);
    if (currentId === targetChainId) return;

    const hexId = `0x${targetChainId.toString(16)}`;
    try {
      await provider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: hexId }],
      });
    } catch (switchErr) {
      const code =
        switchErr && typeof switchErr === 'object' && 'code' in switchErr
          ? Number((switchErr as { code?: unknown }).code)
          : undefined;
      if (code === 4902 && CHAIN_ADD_PARAMS[targetChainId]) {
        await provider.request({
          method: 'wallet_addEthereumChain',
          params: [CHAIN_ADD_PARAMS[targetChainId]],
        });
      } else {
        throw switchErr;
      }
    }
    setWalletChainId(targetChainId);
  };

  const recordOnChainTrace = async (payload: {
    guardId: string;
    guardName: string;
    actionType: 'AUTO_FUEL' | 'CIRCUIT_BREAKER';
    originChainId: number;
    destinationChainId: number;
    txHash: string;
    blockNumber: number;
    callbackCalldata: string;
    latencyMs: number;
  }): Promise<ExecutionTrace | null> => {
    const res = await fetch('/api/traces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { trace?: ExecutionTrace };
    return data.trace ?? null;
  };

  const handleWalletConnected = (
    address: string,
    chainId: number,
    name: string,
    provider: ethers.Eip1193Provider | null,
  ) => {
    setWalletAddress(address);
    setWalletChainId(chainId);
    setWalletName(name);
    setWalletProvider(provider);
    if (!deploymentConfig?.controllerAddress) {
      setInspectAddress(address);
    }
    if (provider && !isPlaceholderAddress(formState.reactiveContract)) {
      setSignOnChain(true);
    }
    showFeedback(
      'success',
      provider
        ? `Connected ${name} (${shortHex(address)}) on Chain ${chainId}. On-chain signing enabled.`
        : `Watching ${shortHex(address)} (read-only mode).`,
    );
  };

  const handleDisconnectWallet = () => {
    setWalletAddress(null);
    setWalletChainId(null);
    setWalletName(null);
    setWalletProvider(null);
    setSignOnChain(false);
  };

  const handleSimulateTrip = async (guard: GuardRule) => {
    setBusyGuardId(guard.id);
    try {
      const res = await fetch(`/api/guards/${guard.id}/simulate-trip`, { method: 'POST' });
      const data = (await res.json()) as { error?: string; trace?: ExecutionTrace };
      if (!res.ok) throw new Error(data.error || 'Simulation failed.');
      await loadConsoleData();
      void loadContractState();
      if (data.trace) setExpandedTraceId(data.trace.id);
      showFeedback('success', `Simulated circuit breaker trip for "${guard.name}" with encoded callback calldata.`);
    } catch (err) {
      showFeedback('error', err instanceof Error ? err.message : 'Simulation error.');
    } finally {
      setBusyGuardId(null);
    }
  };

  const handleSimulateRefuel = async (guard: GuardRule) => {
    setBusyGuardId(guard.id);
    try {
      if (walletProvider && !isPlaceholderAddress(guard.reactiveContract)) {
        const started = Date.now();
        await ensureWalletChain(walletProvider, 5318007);
        const browserProvider = new ethers.BrowserProvider(walletProvider);
        const signer = await browserProvider.getSigner();
        const controller = new ethers.Contract(guard.reactiveContract, CONTROLLER_WRITE_ABI, signer);
        const tx = (await controller.sweepAutoFuel()) as ethers.ContractTransactionResponse;
        const receipt = await tx.wait();
        const blockNumber = receipt?.blockNumber ?? 0;

        const nextFuel = (Number(guard.currentFuelReact) + Number(guard.refillAmountReact)).toFixed(2);
        await fetch(`/api/guards/${guard.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            currentFuelReact: nextFuel,
            status: guard.status === 'Tripped' ? 'Tripped' : 'Nominal',
          }),
        });
        const trace = await recordOnChainTrace({
          guardId: guard.id,
          guardName: guard.name,
          actionType: 'AUTO_FUEL',
          originChainId: 5318007,
          destinationChainId: 5318007,
          txHash: tx.hash,
          blockNumber,
          callbackCalldata: controller.interface.encodeFunctionData('sweepAutoFuel', []),
          latencyMs: Date.now() - started,
        });
        await loadConsoleData();
        void loadContractState();
        if (trace) setExpandedTraceId(trace.id);
        showFeedback('success', `Signed sweepAutoFuel() on Reactive Lasna (${shortHex(tx.hash)}).`);
        return;
      }

      const res = await fetch(`/api/guards/${guard.id}/simulate-refuel`, { method: 'POST' });
      const data = (await res.json()) as { error?: string; trace?: ExecutionTrace };
      if (!res.ok) throw new Error(data.error || 'Refuel simulation failed.');
      await loadConsoleData();
      void loadContractState();
      if (data.trace) setExpandedTraceId(data.trace.id);
      showFeedback('success', `Simulated Auto-Fuel refill (+${guard.refillAmountReact} lREACT) for "${guard.name}".`);
    } catch (err) {
      showFeedback('error', formatTxError(err));
    } finally {
      setBusyGuardId(null);
    }
  };

  const handleResetBreaker = async (guard: GuardRule) => {
    setBusyGuardId(guard.id);
    try {
      if (walletProvider && !isPlaceholderAddress(guard.destinationGuard)) {
        const started = Date.now();
        await ensureWalletChain(walletProvider, guard.destinationChainId);
        const browserProvider = new ethers.BrowserProvider(walletProvider);
        const signer = await browserProvider.getSigner();
        const destGuard = new ethers.Contract(guard.destinationGuard, DEST_GUARD_WRITE_ABI, signer);
        const tx = (await destGuard.resetBreaker()) as ethers.ContractTransactionResponse;
        const receipt = await tx.wait();
        const blockNumber = receipt?.blockNumber ?? 0;

        await fetch(`/api/guards/${guard.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'Nominal' }),
        });
        const trace = await recordOnChainTrace({
          guardId: guard.id,
          guardName: `${guard.name} (Reset)`,
          actionType: 'CIRCUIT_BREAKER',
          originChainId: guard.destinationChainId,
          destinationChainId: guard.destinationChainId,
          txHash: tx.hash,
          blockNumber,
          callbackCalldata: destGuard.interface.encodeFunctionData('resetBreaker', []),
          latencyMs: Date.now() - started,
        });
        await loadConsoleData();
        void loadContractState();
        if (trace) setExpandedTraceId(trace.id);
        showFeedback(
          'success',
          `Signed resetBreaker() on ${CHAIN_LABELS[guard.destinationChainId]} (${shortHex(tx.hash)}).`,
        );
        return;
      }

      const res = await fetch(`/api/guards/${guard.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'Nominal' }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to reset breaker.');
      await loadConsoleData();
      void loadContractState();
      showFeedback('success', `Breaker reset to Nominal for "${guard.name}".`);
    } catch (err) {
      showFeedback('error', formatTxError(err));
    } finally {
      setBusyGuardId(null);
    }
  };

  const handleDeleteGuard = async (guard: GuardRule) => {
    setBusyGuardId(guard.id);
    try {
      const res = await fetch(`/api/guards/${guard.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to remove guard rule.');
      await loadConsoleData();
      showFeedback('success', `Removed guard "${guard.name}".`);
    } catch (err) {
      showFeedback('error', err instanceof Error ? err.message : 'Delete error.');
    } finally {
      setBusyGuardId(null);
    }
  };

  const handleCreateGuard = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSigningStatus(null);

    if (formState.name.trim().length < 3) {
      setFormError('Guard name must be at least 3 characters.');
      return;
    }
    if (
      !ethers.isAddress(formState.reactiveContract) ||
      !ethers.isAddress(formState.originContract) ||
      !ethers.isAddress(formState.destinationGuard)
    ) {
      setFormError('Please enter valid 0x EVM addresses for all contract fields.');
      return;
    }

    setSubmitting(true);
    try {
      let onchainTxHash: string | null = null;
      let onchainBlock = 0;
      let onchainCalldata = '0x';

      if (signOnChain && walletProvider) {
        if (isPlaceholderAddress(formState.reactiveContract)) {
          throw new Error(
            'Enter your deployed Circuit Breaker controller address (not the 0x8888... system address) to sign on-chain.',
          );
        }
        setSigningStatus('Switching wallet to Reactive Lasna (5318007)...');
        await ensureWalletChain(walletProvider, 5318007);
        const browserProvider = new ethers.BrowserProvider(walletProvider);
        const signer = await browserProvider.getSigner();
        const controller = new ethers.Contract(formState.reactiveContract, CONTROLLER_WRITE_ABI, signer);
        const topic0 = BigInt(ethers.id(formState.eventSignature));

        setSigningStatus('Step 1/2: Confirm registerBreakerRule() in your wallet...');
        const ruleTx = (await controller.registerBreakerRule(
          formState.originChainId,
          formState.originContract,
          topic0,
          formState.destinationChainId,
          formState.destinationGuard,
          300000,
          formState.cooldownSeconds,
        )) as ethers.ContractTransactionResponse;
        const ruleReceipt = await ruleTx.wait();

        setSigningStatus('Step 2/2: Confirm registerFuelPolicy() in your wallet...');
        const fuelTx = (await controller.registerFuelPolicy(
          formState.reactiveContract,
          ethers.parseEther(formState.minFuelReact || '1.50'),
          ethers.parseEther(formState.refillAmountReact || '5.00'),
          formState.cooldownSeconds,
        )) as ethers.ContractTransactionResponse;
        await fuelTx.wait();

        onchainTxHash = ruleTx.hash;
        onchainBlock = ruleReceipt?.blockNumber ?? 0;
        onchainCalldata = controller.interface.encodeFunctionData('registerBreakerRule', [
          formState.originChainId,
          formState.originContract,
          topic0,
          formState.destinationChainId,
          formState.destinationGuard,
          300000,
          formState.cooldownSeconds,
        ]);
      }

      const res = await fetch('/api/guards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formState),
      });
      const data = (await res.json()) as { error?: string; guard?: GuardRule };
      if (!res.ok) throw new Error(data.error || 'Failed to register guard.');

      if (onchainTxHash && data.guard) {
        const trace = await recordOnChainTrace({
          guardId: data.guard.id,
          guardName: `${data.guard.name} (On-Chain Setup)`,
          actionType: 'CIRCUIT_BREAKER',
          originChainId: 5318007,
          destinationChainId: formState.destinationChainId,
          txHash: onchainTxHash,
          blockNumber: onchainBlock,
          callbackCalldata: onchainCalldata,
          latencyMs: 1150,
        });
        if (trace) setExpandedTraceId(trace.id);
      }

      setModalOpen(false);
      setFormState((prev) => ({ ...prev, name: '' }));
      await loadConsoleData();
      void loadContractState();
      showFeedback(
        'success',
        onchainTxHash
          ? `Registered "${data.guard?.name}" on Reactive Lasna (${shortHex(onchainTxHash)}).`
          : `Registered guard "${data.guard?.name}".`,
      );
    } catch (err) {
      setFormError(formatTxError(err));
    } finally {
      setSubmitting(false);
      setSigningStatus(null);
    }
  };

  const isRuleSyncedToTable = (rule: OnChainBreakerRule): boolean => {
    const ctrl = contractState?.controllerAddress?.toLowerCase();
    return guards.some(
      (g) =>
        g.originChainId === rule.originChainId &&
        g.destinationChainId === rule.destinationChainId &&
        g.originContract.toLowerCase() === rule.originContract.toLowerCase() &&
        g.destinationGuard.toLowerCase() === rule.destinationGuard.toLowerCase() &&
        (!ctrl || g.reactiveContract.toLowerCase() === ctrl),
    );
  };

  const handleImportDiscoveredRule = async (rule: OnChainBreakerRule) => {
    const ctrl = contractState?.controllerAddress ?? deploymentConfig?.controllerAddress ?? stateControllerAddr.trim();
    if (!ethers.isAddress(ctrl)) {
      showFeedback('error', 'Controller address is required to import an on-chain rule.');
      return;
    }

    setImportingRuleId(rule.ruleId);
    try {
      const matchedPolicy =
        contractState?.discoveredPolicies.find(
          (p) =>
            p.targetContract.toLowerCase() === rule.destinationGuard.toLowerCase() ||
            p.targetContract.toLowerCase() === ctrl.toLowerCase(),
        ) ?? contractState?.discoveredPolicies[0];

      const eventSignature =
        KNOWN_TOPIC_SIGNATURES[rule.topic0.toLowerCase()] ?? `OnChainSignal(${shortHex(rule.topic0)})`;
      const minFuel = matchedPolicy ? Number(matchedPolicy.minReserveReact).toFixed(2) : '0.10';
      const refillAmt = matchedPolicy ? Number(matchedPolicy.refillAmountReact).toFixed(2) : '0.50';
      const currentFuel = contractState?.controller.balanceReact
        ? Number(contractState.controller.balanceReact).toFixed(2)
        : '0.00';

      const res = await fetch('/api/guards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: `On-Chain Guard (${CHAIN_LABELS[rule.originChainId] || rule.originChainId} → ${CHAIN_LABELS[rule.destinationChainId] || rule.destinationChainId})`,
          reactiveContract: ctrl,
          originChainId: rule.originChainId,
          originContract: rule.originContract,
          eventSignature,
          topic0: rule.topic0,
          destinationChainId: rule.destinationChainId,
          destinationGuard: rule.destinationGuard,
          minFuelReact: minFuel,
          refillAmountReact: refillAmt,
          currentFuelReact: currentFuel,
          cooldownSeconds: rule.cooldownSec || 300,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to import on-chain rule.');
      await loadConsoleData();
      showFeedback('success', `Imported on-chain rule ${shortHex(rule.ruleId)} into Monitored Guards.`);
    } catch (err) {
      showFeedback('error', err instanceof Error ? err.message : 'Unable to import on-chain rule.');
    } finally {
      setImportingRuleId(null);
    }
  };

  const resolveGuardLiveState = (
    guard: GuardRule,
  ): {
    effectiveStatus: GuardStatus;
    effectiveFuelReact: string;
    effectiveMinFuelReact: string;
    isLiveSynced: boolean;
    controllerMatch: boolean;
    destGuardMatch: boolean;
  } => {
    const ctrlAddr = contractState?.controllerAddress?.toLowerCase();
    const destAddr = contractState?.destinationGuardAddress?.toLowerCase();
    const controllerMatch = Boolean(
      contractState?.controller.reachable &&
        ctrlAddr &&
        guard.reactiveContract.toLowerCase() === ctrlAddr,
    );
    const destGuardMatch = Boolean(
      contractState?.destinationGuard.reachable &&
        destAddr &&
        guard.destinationGuard.toLowerCase() === destAddr,
    );

    const matchedPolicy = contractState?.discoveredPolicies.find(
      (p) =>
        p.targetContract.toLowerCase() === guard.destinationGuard.toLowerCase() ||
        p.targetContract.toLowerCase() === guard.reactiveContract.toLowerCase(),
    );

    const ctrlBalance = controllerMatch ? (contractState?.controller.balanceReact ?? null) : null;
    const effectiveFuelReact = ctrlBalance !== null ? ctrlBalance : guard.currentFuelReact;
    const effectiveMinFuelReact = matchedPolicy
      ? Number(matchedPolicy.minReserveReact).toFixed(2)
      : guard.minFuelReact;

    let effectiveStatus: GuardStatus = guard.status;
    if (destGuardMatch && contractState?.destinationGuard.circuitOpen === true) {
      effectiveStatus = 'Tripped';
    } else if (ctrlBalance !== null) {
      const belowMin = Number(effectiveFuelReact) < Number(effectiveMinFuelReact);
      if (belowMin) {
        effectiveStatus = 'Low Fuel';
      } else if (destGuardMatch && contractState?.destinationGuard.circuitOpen === false) {
        effectiveStatus = 'Nominal';
      } else if (guard.status === 'Low Fuel' || guard.status === 'Nominal') {
        effectiveStatus = 'Nominal';
      }
    } else if (destGuardMatch && contractState?.destinationGuard.circuitOpen === false && guard.status === 'Tripped') {
      effectiveStatus = 'Nominal';
    }

    return {
      effectiveStatus,
      effectiveFuelReact,
      effectiveMinFuelReact,
      isLiveSynced: controllerMatch || destGuardMatch,
      controllerMatch,
      destGuardMatch,
    };
  };

  const handleInspectBalance = async (e: FormEvent) => {
    e.preventDefault();
    setInspectError(null);
    setInspectResult(null);
    if (!ethers.isAddress(inspectAddress.trim())) {
      setInspectError('Enter a valid 42-character 0x EVM address.');
      return;
    }
    setInspectLoading(true);
    try {
      const res = await fetch(
        `/api/address-balance?chainId=${inspectChainId}&address=${encodeURIComponent(inspectAddress.trim())}`,
      );
      const data = (await res.json()) as AddressInspection & { error?: string };
      if (!res.ok) throw new Error(data.error || 'RPC lookup failed.');
      setInspectResult(data);
    } catch (err) {
      setInspectError(err instanceof Error ? err.message : 'Unable to query balance.');
    } finally {
      setInspectLoading(false);
    }
  };

  const handleVerifyTx = async (e: FormEvent) => {
    e.preventDefault();
    setVerifyError(null);
    setVerifyResult(null);
    if (!/^0x[0-9a-fA-F]{64}$/.test(verifyTxHash.trim())) {
      setVerifyError('Enter a valid 32-byte 0x transaction hash.');
      return;
    }
    setVerifyLoading(true);
    try {
      const res = await fetch(
        `/api/verify-tx?chainId=${verifyChainId}&txHash=${encodeURIComponent(verifyTxHash.trim())}`,
      );
      const data = (await res.json()) as TxVerification & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Transaction lookup failed.');
      setVerifyResult(data);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Unable to verify tx receipt.');
    } finally {
      setVerifyLoading(false);
    }
  };

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      setCopiedId(null);
    }
  };

  return (
    <section
      id="console"
      className="border-b border-zinc-200 bg-zinc-50 py-16 dark:border-zinc-800 dark:bg-zinc-950/60 lg:py-20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="font-mono text-xs text-blue-700 dark:text-blue-400">Control Plane</p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-zinc-950 dark:text-white">
              Guard Registry &amp; Live RPC Verifier
            </h2>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              Manage Auto-Fuel thresholds, test ABI-encoded Circuit Breaker callbacks, and verify live testnet hashes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {walletAddress ? (
              <div className="inline-flex items-center border border-zinc-300 bg-white dark:border-zinc-700 dark:bg-zinc-900">
                <span className="px-3 py-2 font-mono text-xs text-zinc-900 dark:text-zinc-100">
                  {walletName ? `${walletName} · ` : ''}
                  {shortHex(walletAddress)} ({CHAIN_LABELS[walletChainId || 0] || `Chain ${walletChainId}`})
                </span>
                <button
                  type="button"
                  onClick={handleDisconnectWallet}
                  aria-label="Disconnect wallet"
                  className="border-l border-zinc-300 px-2.5 py-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setWalletModalOpen(true)}
                className="inline-flex items-center gap-2 border border-zinc-300 bg-white px-4 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Wallet className="h-4 w-4 text-zinc-500 dark:text-zinc-400" />
                Connect Wallet
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setSigningStatus(null);
                if (walletProvider && !isPlaceholderAddress(formState.reactiveContract)) {
                  setSignOnChain(true);
                }
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 bg-zinc-950 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Register Guard
            </button>
          </div>
        </div>

        {/* Execution Mode & .env Prefill Status Bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border border-zinc-200 bg-white px-4 py-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-950">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
            <span>
              Mode:{' '}
              <span
                className={
                  walletProvider
                    ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                    : 'font-medium text-zinc-900 dark:text-zinc-200'
                }
              >
                {walletProvider ? 'EIP-6963 Wallet Signing Ready' : 'Simulation Fallback'}
              </span>
            </span>
            {deploymentConfig?.controllerAddress && (
              <span>
                Controller (.env):{' '}
                <span className="text-zinc-950 dark:text-zinc-100">{shortHex(deploymentConfig.controllerAddress)}</span>
              </span>
            )}
            {(deploymentConfig?.destinationGuardAddress || contractState?.destinationGuardAddress) && (
              <span>
                DestGuard ({deploymentConfig?.destinationGuardAddress ? '.env' : 'Discovered'}):{' '}
                <span className="text-zinc-950 dark:text-zinc-100">
                  {shortHex((deploymentConfig?.destinationGuardAddress || contractState?.destinationGuardAddress)!)}
                </span>
              </span>
            )}
          </div>
          {!walletProvider && (
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Connect a browser extension wallet to sign real Lasna &amp; Sepolia transactions.
            </span>
          )}
        </div>

        {feedback && (
          <div
            className={`mt-4 flex items-center justify-between border px-4 py-2.5 text-xs ${
              feedback.kind === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300'
                : 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300'
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} aria-label="Dismiss feedback">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Live Chain Connectivity Strip */}
        <div className="mt-6 border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
          <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-2.5 dark:border-zinc-800">
            <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Chain Connectivity · 10s heartbeat
            </span>
            <button
              type="button"
              onClick={onRefreshNetworks}
              disabled={networksLoading}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 hover:text-zinc-950 disabled:opacity-50 dark:text-zinc-300 dark:hover:text-white"
            >
              <RefreshCw className={`h-3 w-3 ${networksLoading ? 'animate-spin' : ''}`} />
              Probe
            </button>
          </div>
          <div className="grid grid-cols-1 divide-y divide-zinc-200 md:grid-cols-3 md:divide-x md:divide-y-0 dark:divide-zinc-800">
            {networksLoading && networks.length === 0
              ? [0, 1, 2].map((i) => (
                  <div key={i} className="h-14 px-4 py-3 animate-pulse bg-zinc-50 dark:bg-zinc-900/40" />
                ))
              : networks.map((net) => (
                  <div key={net.chainId} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-zinc-950 dark:text-white truncate">{net.name}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                        Chain {net.chainId} · {net.blockNumber !== null ? `#${net.blockNumber.toLocaleString()}` : '—'}
                      </p>
                    </div>
                    <ConnectivityDot syncStatus={net.syncStatus} latencyMs={net.latencyMs} />
                  </div>
                ))}
          </div>
        </div>

        {/* Live Deployed Contract State Reader */}
        <div className="mt-4 border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-4 py-2.5 dark:border-zinc-800">
            <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Live Deployed Contract State · Read-Only Views
            </span>
            <button
              type="button"
              onClick={() => void loadContractState()}
              disabled={contractStateLoading || (!stateControllerAddr.trim() && !stateDestGuardAddr.trim())}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 hover:text-zinc-950 disabled:opacity-50 dark:text-zinc-300 dark:hover:text-white"
            >
              <RefreshCw className={`h-3 w-3 ${contractStateLoading ? 'animate-spin' : ''}`} />
              Read On-Chain State
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadContractState();
            }}
            className="grid grid-cols-1 gap-2 border-b border-zinc-200 bg-zinc-50/70 px-4 py-3 md:grid-cols-12 dark:border-zinc-800 dark:bg-zinc-900/40"
          >
            <div className="md:col-span-4">
              <label htmlFor="state-ctrl" className="block text-[10px] font-mono uppercase text-zinc-500 dark:text-zinc-400">
                Controller (Lasna 5318007)
              </label>
              <input
                id="state-ctrl"
                type="text"
                value={stateControllerAddr}
                onChange={(e) => setStateControllerAddr(e.target.value)}
                placeholder="0x... Circuit Breaker Controller address"
                className="mt-1 w-full border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-xs text-zinc-900 focus:border-blue-700 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>
            <div className="md:col-span-4">
              <label htmlFor="state-guard" className="block text-[10px] font-mono uppercase text-zinc-500 dark:text-zinc-400">
                DestinationVaultGuard (Base 84532)
              </label>
              <input
                id="state-guard"
                type="text"
                value={stateDestGuardAddr}
                onChange={(e) => setStateDestGuardAddr(e.target.value)}
                placeholder="0x... DESTINATION_VAULT_GUARD_ADDRESS"
                className="mt-1 w-full border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-xs text-zinc-900 focus:border-blue-700 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>
            <div className="md:col-span-3">
              <label htmlFor="state-rule" className="block text-[10px] font-mono uppercase text-zinc-500 dark:text-zinc-400">
                Breaker Rule ID (Optional)
              </label>
              <input
                id="state-rule"
                type="text"
                value={stateRuleId}
                onChange={(e) => setStateRuleId(e.target.value)}
                placeholder="0x... 32-byte ruleId"
                className="mt-1 w-full border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-xs text-zinc-900 focus:border-blue-700 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>
            <div className="md:col-span-1 flex items-end">
              <button
                type="submit"
                disabled={contractStateLoading}
                className="w-full bg-zinc-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                Query
              </button>
            </div>
          </form>

          {contractStateError && (
            <p className="border-b border-zinc-200 bg-red-50 px-4 py-2 text-xs text-red-800 dark:border-zinc-800 dark:bg-red-950/30 dark:text-red-300">
              {contractStateError}
            </p>
          )}

          {contractState && (
            <div className="grid grid-cols-1 divide-y divide-zinc-200 md:grid-cols-2 md:divide-x md:divide-y-0 dark:divide-zinc-800">
              {/* Left: Lasna Controller State */}
              <div className="p-4 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-950 dark:text-white">
                    Circuit Breaker Controller (Lasna 5318007)
                  </span>
                  <span
                    className={`font-mono text-[11px] ${
                      contractState.controller.reachable
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {contractState.controller.reachable ? 'Live RPC' : contractState.controllerAddress ? 'Unreachable' : 'Unset'}
                  </span>
                </div>
                {contractState.controller.reachable ? (
                  <div className="space-y-1.5 font-mono text-[11px]">
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-500 dark:text-zinc-400">Fuel Balance</span>
                      <span className="text-zinc-950 dark:text-white tabular-nums">
                        {contractState.controller.balanceReact} lREACT
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-500 dark:text-zinc-400">owner()</span>
                      <span className="text-zinc-800 dark:text-zinc-200">
                        {contractState.controller.owner ? shortHex(contractState.controller.owner) : '—'}
                      </span>
                    </div>
                    {contractState.rule && (
                      <div className="mt-2 border-t border-zinc-200 pt-2 space-y-1 dark:border-zinc-800">
                        <div className="flex justify-between gap-2">
                          <span className="text-zinc-500 dark:text-zinc-400">breakerRules(ruleId)</span>
                          <span
                            className={
                              contractState.rule.found && contractState.rule.active
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }
                          >
                            {contractState.rule.found ? (contractState.rule.active ? 'Active' : 'Inactive') : 'Not Found'}
                          </span>
                        </div>
                        {contractState.rule.found && (
                          <>
                            <div className="flex justify-between gap-2">
                              <span className="text-zinc-500 dark:text-zinc-400">Route</span>
                              <span className="text-zinc-800 dark:text-zinc-200 tabular-nums">
                                {contractState.rule.originChainId} → {contractState.rule.destinationChainId} (cooldown{' '}
                                {contractState.rule.cooldownSec}s)
                              </span>
                            </div>
                            <div className="flex justify-between gap-2">
                              <span className="text-zinc-500 dark:text-zinc-400">Rule destinationGuard</span>
                              <span
                                className={
                                  contractState.rule.destinationMatchesConfigured === false
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-zinc-800 dark:text-zinc-200'
                                }
                              >
                                {contractState.rule.destinationGuard
                                  ? shortHex(contractState.rule.destinationGuard)
                                  : '—'}
                                {contractState.rule.destinationMatchesConfigured === false && ' (Mismatch)'}
                              </span>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {contractState.controller.error || 'Enter your Circuit Breaker controller address to inspect live state.'}
                  </p>
                )}
              </div>

              {/* Right: Base Sepolia DestinationVaultGuard State */}
              <div className="p-4 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-950 dark:text-white">
                    DestinationVaultGuard (Base 84532)
                  </span>
                  <span
                    className={`font-mono text-[11px] ${
                      contractState.destinationGuard.reachable
                        ? contractState.destinationGuard.circuitOpen
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {contractState.destinationGuard.reachable
                      ? contractState.destinationGuard.circuitOpen
                        ? 'Circuit Open (Tripped)'
                        : 'Closed (Armed)'
                      : contractState.destinationGuardAddress
                        ? 'Unreachable'
                        : 'Unset'}
                  </span>
                </div>
                {contractState.destinationGuard.reachable ? (
                  <div className="space-y-1.5 font-mono text-[11px]">
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-500 dark:text-zinc-400">totalTrips() / lastOriginBlock</span>
                      <span className="text-zinc-950 dark:text-white tabular-nums">
                        {contractState.destinationGuard.totalTrips} trips · block #
                        {contractState.destinationGuard.lastOriginBlock}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-500 dark:text-zinc-400">authorizedController()</span>
                      <span
                        className={
                          contractState.destinationGuard.controllerLinked === true
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-zinc-800 dark:text-zinc-200'
                        }
                      >
                        {contractState.destinationGuard.authorizedController
                          ? shortHex(contractState.destinationGuard.authorizedController)
                          : '—'}
                        {contractState.destinationGuard.controllerLinked === true ? ' (Linked)' : ''}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-zinc-500 dark:text-zinc-400">callbackProxy()</span>
                      <span className="text-zinc-800 dark:text-zinc-200">
                        {contractState.destinationGuard.callbackProxy
                          ? shortHex(contractState.destinationGuard.callbackProxy)
                          : '—'}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {contractState.destinationGuard.error ||
                      'Set DESTINATION_VAULT_GUARD_ADDRESS or paste it above to inspect circuitOpen() and authorizedController().'}
                  </p>
                )}
              </div>
            </div>
          )}

          {contractState &&
            (contractState.discoveredRules.length > 0 || contractState.discoveredPolicies.length > 0) && (
              <div className="grid grid-cols-1 divide-y divide-zinc-200 border-t border-zinc-200 lg:grid-cols-2 lg:divide-x lg:divide-y-0 dark:divide-zinc-800 dark:border-zinc-800">
                <div className="p-4 text-xs space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Auto-Discovered Breaker Rules ({contractState.discoveredRules.length})
                    </span>
                  </div>
                  {contractState.discoveredRules.length === 0 ? (
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      No rules returned from breakerRuleIds(0..15).
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {contractState.discoveredRules.map((rule) => {
                        const synced = isRuleSyncedToTable(rule);
                        const importing = importingRuleId === rule.ruleId;
                        const selected = contractState.ruleId?.toLowerCase() === rule.ruleId.toLowerCase();
                        return (
                          <div
                            key={rule.ruleId}
                            className={`border p-2.5 font-mono text-[11px] space-y-1.5 ${
                              selected
                                ? 'border-blue-600/60 bg-blue-50/40 dark:border-blue-500/50 dark:bg-blue-950/20'
                                : 'border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/50'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setStateRuleId(rule.ruleId);
                                  void loadContractState({ ruleId: rule.ruleId });
                                }}
                                className="font-semibold text-zinc-950 hover:text-blue-700 dark:text-white dark:hover:text-blue-400"
                                title={rule.ruleId}
                              >
                                {shortHex(rule.ruleId)}
                              </button>
                              <div className="flex items-center gap-2">
                                <span
                                  className={
                                    rule.active
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                  }
                                >
                                  {rule.active ? 'Active' : 'Inactive'}
                                </span>
                                {synced ? (
                                  <span className="text-emerald-700 dark:text-emerald-400">Synced</span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={importing}
                                    onClick={() => void handleImportDiscoveredRule(rule)}
                                    className="border border-zinc-300 bg-white px-2 py-0.5 font-sans text-[11px] font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                                  >
                                    {importing ? 'Importing...' : 'Import to Table'}
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="flex flex-wrap justify-between gap-2 text-zinc-600 dark:text-zinc-400">
                              <span>
                                {CHAIN_LABELS[rule.originChainId] || rule.originChainId} →{' '}
                                {CHAIN_LABELS[rule.destinationChainId] || rule.destinationChainId} ({rule.cooldownSec}s)
                              </span>
                              <span
                                className={
                                  rule.destinationMatchesConfigured === false
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : rule.destinationMatchesConfigured === true
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : ''
                                }
                              >
                                Guard: {shortHex(rule.destinationGuard)}
                                {rule.destinationMatchesConfigured === true
                                  ? ' (Matches)'
                                  : rule.destinationMatchesConfigured === false
                                    ? ' (Mismatch)'
                                    : ''}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="p-4 text-xs space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Auto-Discovered Fuel Policies ({contractState.discoveredPolicies.length})
                    </span>
                  </div>
                  {contractState.discoveredPolicies.length === 0 ? (
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      No policies returned from fuelPolicyIds(0..15).
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {contractState.discoveredPolicies.map((policy) => (
                        <div
                          key={policy.policyId}
                          className="border border-zinc-200 bg-zinc-50 p-2.5 font-mono text-[11px] space-y-1 dark:border-zinc-800 dark:bg-zinc-900/50"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-zinc-950 dark:text-white" title={policy.policyId}>
                              {shortHex(policy.policyId)}
                            </span>
                            <span
                              className={
                                policy.active
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }
                            >
                              {policy.active ? 'Active' : 'Inactive'}
                            </span>
                          </div>
                          <div className="flex flex-wrap justify-between gap-2 text-zinc-600 dark:text-zinc-400">
                            <span>Target: {shortHex(policy.targetContract)}</span>
                            <span className="tabular-nums">
                              min {policy.minReserveReact} / refill {policy.refillAmountReact} lREACT (
                              {policy.cooldownSec}s)
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
        </div>

        {/* Toolbar */}
        <div className="mt-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search guard, event, or address..."
              className="w-full border border-zinc-300 bg-white py-2 pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-blue-700 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900">
            {(['All', 'Nominal', 'Low Fuel', 'Tripped'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {/* Monitored Guards Table */}
        <div className="mt-4 overflow-hidden border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          {error ? (
            <div className="flex flex-col items-center justify-center p-10 text-center">
              <AlertTriangle className="h-8 w-8 text-red-600" />
              <p className="mt-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">{error}</p>
              <button
                type="button"
                onClick={() => void loadConsoleData()}
                className="mt-4 bg-zinc-950 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
              >
                Retry
              </button>
            </div>
          ) : loading ? (
            <div className="divide-y divide-zinc-200 p-4 space-y-3 dark:divide-zinc-800">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="h-11 bg-zinc-100 animate-pulse dark:bg-zinc-800" />
              ))}
            </div>
          ) : guards.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12 text-center">
              <ShieldAlert className="h-8 w-8 text-zinc-400" />
              <p className="mt-3 font-display text-sm font-semibold text-zinc-900 dark:text-white">
                No guard rules match your view
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Clear your active filters or register a new Reactive Omni Auto-Fuel and Circuit Breaker guard.
              </p>
              <div className="mt-4 flex gap-3">
                {(statusFilter !== 'All' || searchQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('All');
                      setSearchQuery('');
                    }}
                    className="border border-zinc-300 bg-white px-4 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                  >
                    Clear Filters
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setModalOpen(true)}
                  className="bg-zinc-950 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950"
                >
                  Register First Guard
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
                      <th className="px-4 py-3">Guard &amp; Signal</th>
                      <th className="px-4 py-3">Route</th>
                      <th className="px-4 py-3 text-right">Fuel Reserve</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
                    {guards.map((guard) => {
                      const busy = busyGuardId === guard.id;
                      const live = resolveGuardLiveState(guard);
                      const isLowFuel = live.effectiveStatus === 'Low Fuel';
                      return (
                        <tr key={guard.id} className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors">
                          <td className="px-4 py-3">
                            <p className="font-medium text-zinc-950 dark:text-zinc-100">{guard.name}</p>
                            <p className="mt-0.5 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                              {guard.eventSignature} · {shortHex(guard.originContract)}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs text-zinc-700 dark:text-zinc-300">
                            <span>{CHAIN_LABELS[guard.originChainId] || guard.originChainId}</span>
                            <span className="mx-1.5 text-zinc-400">→</span>
                            <span>{CHAIN_LABELS[guard.destinationChainId] || guard.destinationChainId}</span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                            <span
                              className={`font-semibold ${
                                isLowFuel ? 'text-amber-700 dark:text-amber-400' : 'text-zinc-950 dark:text-white'
                              }`}
                            >
                              {live.effectiveFuelReact}
                            </span>
                            <span className="text-zinc-500 dark:text-zinc-400">
                              {' '}
                              / min {live.effectiveMinFuelReact} lREACT
                            </span>
                            {live.controllerMatch && (
                              <span className="block text-[10px] text-emerald-700 dark:text-emerald-400">
                                Live Lasna Balance
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-col gap-0.5">
                              <StatusLabel status={live.effectiveStatus} />
                              {live.isLiveSynced && (
                                <span className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                                  On-Chain{live.destGuardMatch ? ' · circuitOpen()' : ''}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleSimulateRefuel(guard)}
                                className={`border px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 whitespace-nowrap ${
                                  isLowFuel
                                    ? 'border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                                    : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700'
                                }`}
                              >
                                Refuel
                              </button>
                              {live.effectiveStatus === 'Tripped' ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleResetBreaker(guard)}
                                  className="border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 whitespace-nowrap"
                                >
                                  Reset
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleSimulateTrip(guard)}
                                  className="bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 whitespace-nowrap"
                                >
                                  Test Trip
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleDeleteGuard(guard)}
                                aria-label={`Delete ${guard.name}`}
                                className="p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40 dark:hover:text-red-400 disabled:opacity-50"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Rows */}
              <div className="divide-y divide-zinc-200 lg:hidden dark:divide-zinc-800">
                {guards.map((guard) => {
                  const busy = busyGuardId === guard.id;
                  const live = resolveGuardLiveState(guard);
                  const isLowFuel = live.effectiveStatus === 'Low Fuel';
                  return (
                    <div key={guard.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-medium text-sm text-zinc-950 dark:text-white">{guard.name}</p>
                          <p className="mt-0.5 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                            {guard.eventSignature}
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-0.5">
                          <StatusLabel status={live.effectiveStatus} />
                          {live.isLiveSynced && (
                            <span className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400">On-Chain</span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                        <span>
                          {CHAIN_LABELS[guard.originChainId]} → {CHAIN_LABELS[guard.destinationChainId]}
                        </span>
                        <span
                          className={`font-mono tabular-nums font-medium ${
                            isLowFuel ? 'text-amber-700 dark:text-amber-400' : 'text-zinc-950 dark:text-white'
                          }`}
                        >
                          {live.effectiveFuelReact} / min {live.effectiveMinFuelReact} lREACT
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSimulateRefuel(guard)}
                          className={`min-h-[44px] border text-xs font-medium ${
                            isLowFuel
                              ? 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                              : 'border-zinc-300 bg-white text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200'
                          }`}
                        >
                          Refuel
                        </button>
                        {live.effectiveStatus === 'Tripped' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleResetBreaker(guard)}
                            className="min-h-[44px] border border-emerald-300 bg-emerald-50 text-xs font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                          >
                            Reset
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSimulateTrip(guard)}
                            className="min-h-[44px] bg-zinc-950 text-xs font-medium text-white dark:bg-white dark:text-zinc-950"
                          >
                            Test Trip
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteGuard(guard)}
                          className="min-h-[44px] border border-zinc-200 text-xs font-medium text-red-700 dark:border-zinc-800 dark:text-red-400"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Hairline Split: Live RPC Inspectors (Left) + 3-Hop Execution Traces (Right) */}
        <div className="mt-8 grid grid-cols-1 divide-y divide-zinc-200 border border-zinc-200 bg-white lg:grid-cols-12 lg:divide-x lg:divide-y-0 dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="lg:col-span-5 divide-y divide-zinc-200 dark:divide-zinc-800">
            <div className="p-6">
              <h3 className="font-display text-base font-semibold text-zinc-950 dark:text-white">
                Live Contract Balance Inspector
              </h3>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Query live <code className="bg-zinc-100 dark:bg-zinc-800 px-1">eth_getBalance</code> and bytecode on
                testnet RPCs.
              </p>

              <form onSubmit={handleInspectBalance} className="mt-4 space-y-3">
                <div>
                  <label htmlFor="inspect-chain" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Network
                  </label>
                  <select
                    id="inspect-chain"
                    value={inspectChainId}
                    onChange={(e) => setInspectChainId(Number(e.target.value))}
                    className="mt-1 w-full border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-blue-700 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    <option value={5318007}>Reactive Lasna (5318007)</option>
                    <option value={84532}>Base Sepolia (84532)</option>
                    <option value={1301}>Unichain Sepolia (1301)</option>
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="inspect-addr" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Contract or Wallet Address
                    </label>
                    <div className="flex items-center gap-2 text-[11px] font-mono">
                      {deploymentConfig?.controllerAddress && (
                        <button
                          type="button"
                          onClick={() => {
                            setInspectChainId(5318007);
                            setInspectAddress(deploymentConfig.controllerAddress!);
                          }}
                          className="text-blue-700 hover:underline dark:text-blue-400"
                        >
                          Controller
                        </button>
                      )}
                      {(deploymentConfig?.destinationGuardAddress || contractState?.destinationGuardAddress) && (
                        <button
                          type="button"
                          onClick={() => {
                            setInspectChainId(84532);
                            setInspectAddress(
                              (deploymentConfig?.destinationGuardAddress || contractState?.destinationGuardAddress)!,
                            );
                          }}
                          className="text-blue-700 hover:underline dark:text-blue-400"
                        >
                          DestGuard
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    id="inspect-addr"
                    type="text"
                    value={inspectAddress}
                    onChange={(e) => setInspectAddress(e.target.value)}
                    placeholder="0x..."
                    className="mt-1 w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-blue-700 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>

                <button
                  type="submit"
                  disabled={inspectLoading}
                  className="w-full bg-zinc-950 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 transition-colors"
                >
                  {inspectLoading ? 'Querying RPC...' : 'Check Live Balance'}
                </button>
              </form>

              {inspectError && (
                <p className="mt-3 border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                  {inspectError}
                </p>
              )}

              {inspectResult && (
                <div className="mt-4 border border-zinc-200 bg-zinc-50 p-3.5 text-xs space-y-1.5 dark:border-zinc-800 dark:bg-zinc-950">
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-500 dark:text-zinc-400">Balance</span>
                    <span className="font-mono font-semibold text-zinc-950 dark:text-white tabular-nums">
                      {inspectResult.balanceFormatted} {inspectResult.symbol}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-500 dark:text-zinc-400">Account Type</span>
                    <span className="font-medium text-zinc-800 dark:text-zinc-200">
                      {inspectResult.isContract ? 'Deployed Contract' : 'EOA Wallet'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-zinc-500 dark:text-zinc-400">Explorer</span>
                    <a
                      href={inspectResult.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-400"
                    >
                      View on {inspectResult.chainName}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              )}
            </div>

            <div className="p-6">
              <h3 className="font-display text-base font-semibold text-zinc-950 dark:text-white">
                On-Chain Transaction Receipt Verifier
              </h3>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Verify real Origin, Lasna, or Callback transaction hashes on-chain.
              </p>

              <form onSubmit={handleVerifyTx} className="mt-4 space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <select
                    aria-label="Transaction network"
                    value={verifyChainId}
                    onChange={(e) => setVerifyChainId(Number(e.target.value))}
                    className="border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-blue-700 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    <option value={84532}>Base Sepolia</option>
                    <option value={5318007}>Reactive Lasna</option>
                    <option value={1301}>Unichain Sepolia</option>
                  </select>
                  <input
                    type="text"
                    value={verifyTxHash}
                    onChange={(e) => setVerifyTxHash(e.target.value)}
                    placeholder="0x tx hash..."
                    className="sm:col-span-2 border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-blue-700 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
                <button
                  type="submit"
                  disabled={verifyLoading}
                  className="w-full border border-zinc-300 bg-white px-4 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 transition-colors"
                >
                  {verifyLoading ? 'Fetching Receipt...' : 'Verify Receipt On-Chain'}
                </button>
              </form>

              {verifyError && (
                <p className="mt-3 border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                  {verifyError}
                </p>
              )}

              {verifyResult && (
                <div className="mt-4 border border-zinc-200 bg-zinc-50 p-3.5 text-xs space-y-1.5 dark:border-zinc-800 dark:bg-zinc-950">
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-500 dark:text-zinc-400">Receipt Status</span>
                    <span className="font-semibold text-zinc-950 dark:text-white">{verifyResult.status}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-500 dark:text-zinc-400">Block / Logs</span>
                    <span className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
                      {verifyResult.blockNumber ? `#${verifyResult.blockNumber}` : 'Pending'} · {verifyResult.logCount}{' '}
                      logs
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-500 dark:text-zinc-400">Gas Used</span>
                    <span className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
                      {verifyResult.gasUsed || '—'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right 7 cols: 3-Hop Execution Traces */}
          <div className="lg:col-span-7 p-6">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-zinc-800">
              <div>
                <h3 className="font-display text-base font-semibold text-zinc-950 dark:text-white">
                  3-Hop Execution Trace Inspector
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  Origin Event → Reactive Omni react() → ABI-encoded Destination Callback
                </p>
              </div>
              <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                {traces.length} traces
              </span>
            </div>

            {traces.length === 0 ? (
              <div className="py-12 text-center text-xs text-zinc-500 dark:text-zinc-400">
                Trigger <span className="font-medium text-zinc-900 dark:text-white">Test Trip</span> or{' '}
                <span className="font-medium text-zinc-900 dark:text-white">Refuel</span> on any guard to inspect encoded
                3-hop calldata.
              </div>
            ) : (
              <div className="mt-4 space-y-3 max-h-[520px] overflow-y-auto pr-1">
                {traces.map((trace) => {
                  const isExpanded = expandedTraceId === trace.id;
                  return (
                    <div
                      key={trace.id}
                      className="border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium text-zinc-950 dark:text-white">{trace.guardName}</p>
                          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                            {trace.actionType === 'CIRCUIT_BREAKER' ? 'Circuit Breaker Trip' : 'Auto-Fuel Refill'} ·{' '}
                            {trace.mode === 'ONCHAIN_VERIFIED' ? 'On-Chain Verified' : 'Deterministic Simulation'} ·{' '}
                            <span className="font-mono tabular-nums">{trace.latencyMs} ms</span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setExpandedTraceId(isExpanded ? null : trace.id)}
                          className="border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                        >
                          {isExpanded ? 'Hide Calldata' : 'Inspect Hops'}
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="mt-4 space-y-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs">
                            <div className="border border-zinc-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900">
                              <p className="text-zinc-500 dark:text-zinc-400">
                                1. Origin ({CHAIN_LABELS[trace.originChainId]})
                              </p>
                              <p className="mt-1 font-mono text-zinc-950 dark:text-white tabular-nums">
                                Block #{trace.originBlock.toLocaleString()}
                              </p>
                              <p className="font-mono text-zinc-500 dark:text-zinc-400">{shortHex(trace.originTxHash)}</p>
                            </div>
                            <div className="border border-zinc-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900">
                              <p className="text-zinc-500 dark:text-zinc-400">2. Reactive Omni (5318007)</p>
                              <p className="mt-1 font-mono text-zinc-950 dark:text-white tabular-nums">
                                Block #{trace.reactiveBlock.toLocaleString()}
                              </p>
                              <p className="font-mono text-zinc-500 dark:text-zinc-400">
                                {shortHex(trace.reactiveTxHash)}
                              </p>
                            </div>
                            <div className="border border-zinc-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900">
                              <p className="text-zinc-500 dark:text-zinc-400">
                                3. Callback ({CHAIN_LABELS[trace.destinationChainId]})
                              </p>
                              <p className="mt-1 font-medium text-emerald-700 dark:text-emerald-400">{trace.status}</p>
                              <p className="font-mono text-zinc-500 dark:text-zinc-400">
                                {shortHex(trace.destinationTxHash)}
                              </p>
                            </div>
                          </div>

                          <div className="bg-zinc-950 p-3 border border-zinc-800">
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <span className="font-mono text-xs text-zinc-400">
                                ABI-Encoded Callback Payload (ethers.Interface)
                              </span>
                              <button
                                type="button"
                                onClick={() => void copyText(trace.id, trace.callbackCalldata)}
                                className="inline-flex items-center gap-1 text-xs text-zinc-300 hover:text-white"
                              >
                                {copiedId === trace.id ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                                {copiedId === trace.id ? 'Copied' : 'Copy hex'}
                              </button>
                            </div>
                            <p className="font-mono text-xs text-zinc-200 break-all leading-relaxed">
                              {trace.callbackCalldata}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* EIP-6963 Multi-Wallet Selector Modal */}
      <WalletModal
        open={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        onConnected={handleWalletConnected}
      />

      {/* Register Guard Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="register-guard-title"
        >
          <div className="w-full max-w-lg border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between pb-4 border-b border-zinc-200 dark:border-zinc-800">
              <h3 id="register-guard-title" className="font-display text-lg font-semibold text-zinc-950 dark:text-white">
                Register Auto-Fuel &amp; Circuit Breaker Guard
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateGuard} className="mt-4 space-y-3.5 text-xs">
              {formError && (
                <div className="border border-red-200 bg-red-50 px-3 py-2 text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                  {formError}
                </div>
              )}

              <div>
                <label htmlFor="guard-name" className="block font-medium text-zinc-700 dark:text-zinc-300">
                  Guard Name
                </label>
                <input
                  id="guard-name"
                  required
                  type="text"
                  value={formState.name}
                  onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))}
                  placeholder="e.g. Base Treasury Emergency Guard"
                  className="mt-1 w-full border border-zinc-300 bg-white px-3 py-2 text-zinc-900 focus:border-blue-700 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="origin-chain" className="block font-medium text-zinc-700 dark:text-zinc-300">
                    Origin Chain
                  </label>
                  <select
                    id="origin-chain"
                    value={formState.originChainId}
                    onChange={(e) => setFormState((s) => ({ ...s, originChainId: Number(e.target.value) }))}
                    className="mt-1 w-full border border-zinc-300 bg-white px-3 py-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    <option value={84532}>Base Sepolia (84532)</option>
                    <option value={1301}>Unichain Sepolia (1301)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="dest-chain" className="block font-medium text-zinc-700 dark:text-zinc-300">
                    Destination Chain
                  </label>
                  <select
                    id="dest-chain"
                    value={formState.destinationChainId}
                    onChange={(e) => setFormState((s) => ({ ...s, destinationChainId: Number(e.target.value) }))}
                    className="mt-1 w-full border border-zinc-300 bg-white px-3 py-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    <option value={1301}>Unichain Sepolia (1301)</option>
                    <option value={84532}>Base Sepolia (84532)</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="event-sig" className="block font-medium text-zinc-700 dark:text-zinc-300">
                  Origin Event Signature (used to derive topic0)
                </label>
                <input
                  id="event-sig"
                  required
                  type="text"
                  value={formState.eventSignature}
                  onChange={(e) => setFormState((s) => ({ ...s, eventSignature: e.target.value }))}
                  className="mt-1 w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="reactive-ctrl" className="block font-medium text-zinc-700 dark:text-zinc-300">
                    Circuit Breaker Controller (Reactive Lasna 5318007)
                  </label>
                  {deploymentConfig?.controllerAddress && (
                    <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                      Prefilled from .env
                    </span>
                  )}
                </div>
                <input
                  id="reactive-ctrl"
                  required
                  type="text"
                  value={formState.reactiveContract}
                  onChange={(e) => setFormState((s) => ({ ...s, reactiveContract: e.target.value }))}
                  className="mt-1 w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>

              <div>
                <label htmlFor="origin-contract" className="block font-medium text-zinc-700 dark:text-zinc-300">
                  Origin Monitored Contract
                </label>
                <input
                  id="origin-contract"
                  required
                  type="text"
                  value={formState.originContract}
                  onChange={(e) => setFormState((s) => ({ ...s, originContract: e.target.value }))}
                  className="mt-1 w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="dest-guard" className="block font-medium text-zinc-700 dark:text-zinc-300">
                    DestinationVaultGuard Contract
                  </label>
                  {deploymentConfig?.destinationGuardAddress && (
                    <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                      Prefilled from .env
                    </span>
                  )}
                </div>
                <input
                  id="dest-guard"
                  required
                  type="text"
                  value={formState.destinationGuard}
                  onChange={(e) => setFormState((s) => ({ ...s, destinationGuard: e.target.value }))}
                  className="mt-1 w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="min-fuel" className="block font-medium text-zinc-700 dark:text-zinc-300">
                    Min Fuel (lREACT)
                  </label>
                  <input
                    id="min-fuel"
                    type="number"
                    step="0.01"
                    value={formState.minFuelReact}
                    onChange={(e) => setFormState((s) => ({ ...s, minFuelReact: e.target.value }))}
                    className="mt-1 w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label htmlFor="refill-amt" className="block font-medium text-zinc-700 dark:text-zinc-300">
                    Refill (lREACT)
                  </label>
                  <input
                    id="refill-amt"
                    type="number"
                    step="0.01"
                    value={formState.refillAmountReact}
                    onChange={(e) => setFormState((s) => ({ ...s, refillAmountReact: e.target.value }))}
                    className="mt-1 w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label htmlFor="curr-fuel" className="block font-medium text-zinc-700 dark:text-zinc-300">
                    Current (lREACT)
                  </label>
                  <input
                    id="curr-fuel"
                    type="number"
                    step="0.01"
                    value={formState.currentFuelReact}
                    onChange={(e) => setFormState((s) => ({ ...s, currentFuelReact: e.target.value }))}
                    className="mt-1 w-full border border-zinc-300 bg-white px-3 py-2 font-mono text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
              </div>

              <div className="border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={signOnChain}
                    disabled={!walletProvider}
                    onChange={(e) => setSignOnChain(e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 accent-blue-600 disabled:opacity-50"
                  />
                  <span>
                    <span className="block font-medium text-zinc-900 dark:text-zinc-100">
                      Sign &amp; register on-chain via connected wallet
                    </span>
                    <span className="mt-0.5 block text-[11px] text-zinc-500 dark:text-zinc-400">
                      {walletProvider
                        ? 'Broadcasts registerBreakerRule() and registerFuelPolicy() on Reactive Lasna (5318007).'
                        : 'Connect an EIP-6963 browser wallet first, or leave unchecked to save locally.'}
                    </span>
                  </span>
                </label>
                {signingStatus && (
                  <p className="mt-2 font-mono text-[11px] text-blue-700 dark:text-blue-400">{signingStatus}</p>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="border border-zinc-300 bg-white px-4 py-2 font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-zinc-950 px-4 py-2 font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-950"
                >
                  {submitting
                    ? signOnChain
                      ? 'Confirm in Wallet...'
                      : 'Saving...'
                    : signOnChain
                      ? 'Sign & Register Guard'
                      : 'Save Guard Rule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
