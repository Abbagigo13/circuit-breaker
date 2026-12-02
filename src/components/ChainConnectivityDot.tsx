import type { SyncStatus } from '../types.ts';

interface ConnectivityDotProps {
  syncStatus: SyncStatus;
  latencyMs: number | null;
}

export function ConnectivityDot({ syncStatus, latencyMs }: ConnectivityDotProps) {
  const isSynced = syncStatus === 'Synced';
  const isWarning = syncStatus === 'Syncing' || syncStatus === 'Degraded';

  const dotColor = isSynced
    ? 'bg-emerald-500'
    : isWarning
      ? 'bg-amber-500'
      : 'bg-red-500';

  const textColor = isSynced
    ? 'text-emerald-700 dark:text-emerald-400'
    : isWarning
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-red-700 dark:text-red-400';

  return (
    <span className={`inline-flex items-center gap-2 text-xs font-medium whitespace-nowrap ${textColor}`}>
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
        {isSynced && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
        )}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${dotColor}`} />
      </span>
      <span>{syncStatus}</span>
      {latencyMs !== null && (
        <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
          {latencyMs}ms
        </span>
      )}
    </span>
  );
}
