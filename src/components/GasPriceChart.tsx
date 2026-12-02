import { RefreshCw, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { GasSummary } from '../types.ts';

interface GasPriceChartProps {
  gasSummary: GasSummary | null;
  loading: boolean;
  error: string | null;
  theme: 'light' | 'dark';
  autoPoll: boolean;
  onToggleAutoPoll: () => void;
  onRefresh: () => void;
}

type SeriesKey = 'lasnaGwei' | 'baseGwei' | 'unichainGwei';

interface ChartDatum {
  time: string;
  lasnaGwei: number | null;
  baseGwei: number | null;
  unichainGwei: number | null;
  lasnaTrend: number | null;
  baseTrend: number | null;
  unichainTrend: number | null;
  isForecast: boolean;
}

const SERIES_META: {
  key: SeriesKey;
  trendKey: 'lasnaTrend' | 'baseTrend' | 'unichainTrend';
  label: string;
  color: string;
  chainId: number;
}[] = [
  { key: 'lasnaGwei', trendKey: 'lasnaTrend', label: 'Reactive Lasna', color: '#2563EB', chainId: 5318007 },
  { key: 'baseGwei', trendKey: 'baseTrend', label: 'Base Sepolia', color: '#10B981', chainId: 84532 },
  { key: 'unichainGwei', trendKey: 'unichainTrend', label: 'Unichain Sepolia', color: '#F59E0B', chainId: 1301 },
];

function formatDeltaPct(delta: number): string {
  const sign = delta > 0 ? '+' : '';
  return `${sign}${delta.toFixed(2)}%`;
}

export function GasPriceChart({
  gasSummary,
  loading,
  error,
  theme,
  autoPoll,
  onToggleAutoPoll,
  onRefresh,
}: GasPriceChartProps) {
  const [visibleSeries, setVisibleSeries] = useState<Record<SeriesKey, boolean>>({
    lasnaGwei: true,
    baseGwei: true,
    unichainGwei: true,
  });
  const [showPredictiveTrend, setShowPredictiveTrend] = useState(true);

  const toggleSeries = (key: SeriesKey) => {
    setVisibleSeries((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!next.lasnaGwei && !next.baseGwei && !next.unichainGwei) return prev;
      return next;
    });
  };

  const { chartData, nowAnchorTime } = useMemo(() => {
    const history = gasSummary?.history ?? [];
    if (history.length === 0) {
      return { chartData: [] as ChartDatum[], nowAnchorTime: null as string | null };
    }

    const lastIdx = history.length - 1;
    const anchor = history[lastIdx].time;

    const observedRows: ChartDatum[] = history.map((pt, idx) => ({
      time: pt.time,
      lasnaGwei: pt.lasnaGwei,
      baseGwei: pt.baseGwei,
      unichainGwei: pt.unichainGwei,
      // Anchor the dashed trend line directly onto the latest observed point so there is no gap
      lasnaTrend: idx === lastIdx ? pt.lasnaGwei : null,
      baseTrend: idx === lastIdx ? pt.baseGwei : null,
      unichainTrend: idx === lastIdx ? pt.unichainGwei : null,
      isForecast: false,
    }));

    if (!showPredictiveTrend || !gasSummary?.forecastHistory?.length) {
      return { chartData: observedRows, nowAnchorTime: anchor };
    }

    const forecastRows: ChartDatum[] = gasSummary.forecastHistory.map((fp) => ({
      time: fp.time,
      lasnaGwei: null,
      baseGwei: null,
      unichainGwei: null,
      lasnaTrend: fp.lasnaTrend,
      baseTrend: fp.baseTrend,
      unichainTrend: fp.unichainTrend,
      isForecast: true,
    }));

    return {
      chartData: [...observedRows, ...forecastRows],
      nowAnchorTime: anchor,
    };
  }, [gasSummary, showPredictiveTrend]);

  const gridStroke = theme === 'dark' ? '#27272A' : '#E4E4E7';
  const axisTickColor = theme === 'dark' ? '#A1A1AA' : '#71717A';
  const refLineStroke = theme === 'dark' ? '#52525B' : '#A1A1AA';

  const metrics = gasSummary?.forecastMetrics;

  return (
    <div className="border-t border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex flex-col justify-between gap-4 border-b border-zinc-200 px-6 py-5 dark:border-zinc-800 lg:flex-row lg:items-center">
        <div>
          <h3 className="font-display text-base font-semibold text-zinc-950 dark:text-white">
            Live Network Gas Fluctuation &amp; 1h Predictive Trend (Gwei)
          </h3>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Real-time <code className="font-mono text-zinc-700 dark:text-zinc-300">eth_gasPrice</code> telemetry paired
            with a 60-minute volatility-adjusted forecast
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-900">
            {SERIES_META.map((s) => {
              const active = visibleSeries[s.key];
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => toggleSeries(s.key)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-zinc-950 dark:bg-zinc-800 dark:text-white'
                      : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-500 dark:hover:text-zinc-300'
                  }`}
                >
                  <span
                    className="h-2 w-2 shrink-0"
                    style={{ backgroundColor: active ? s.color : '#A1A1AA' }}
                  />
                  {s.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowPredictiveTrend((v) => !v)}
            className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              showPredictiveTrend
                ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500/40 dark:bg-blue-950/40 dark:text-blue-300'
                : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400'
            }`}
          >
            <TrendingUp className="h-3.5 w-3.5" />
            Predictive Trend (1h)
          </button>

          <button
            type="button"
            onClick={onToggleAutoPoll}
            className={`border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              autoPoll
                ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500/40 dark:bg-blue-950/40 dark:text-blue-300'
                : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400'
            }`}
          >
            {autoPoll ? 'Auto-poll: 8s' : 'Auto-poll: Off'}
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Sample
          </button>
        </div>
      </div>

      {/* Flat Hairline Spot + 1h Forecast Values Strip */}
      {gasSummary && (
        <div className="grid grid-cols-1 divide-y divide-zinc-200 border-b border-zinc-200 sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-zinc-800 dark:border-zinc-800">
          <div className="px-6 py-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Reactive Lasna · Chain 5318007</p>
              {metrics?.lasna && (
                <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                  σ {metrics.lasna.volatilityPct.toFixed(2)}%
                </span>
              )}
            </div>
            <p className="mt-1 font-mono text-lg font-semibold text-zinc-950 dark:text-white tabular-nums">
              {gasSummary.lasnaGwei.toFixed(4)} <span className="text-xs font-normal text-zinc-500">Gwei</span>
            </p>
            {metrics?.lasna && (
              <p className="mt-1 font-mono text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums">
                +1h Trend: <span className="text-blue-700 dark:text-blue-400">{metrics.lasna.forecast1hGwei.toFixed(4)}</span>{' '}
                ({formatDeltaPct(metrics.lasna.deltaPct)})
              </p>
            )}
          </div>

          <div className="px-6 py-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Base Sepolia · Chain 84532</p>
              {metrics?.base && (
                <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                  σ {metrics.base.volatilityPct.toFixed(2)}%
                </span>
              )}
            </div>
            <p className="mt-1 font-mono text-lg font-semibold text-zinc-950 dark:text-white tabular-nums">
              {gasSummary.baseGwei.toFixed(4)} <span className="text-xs font-normal text-zinc-500">Gwei</span>
            </p>
            {metrics?.base && (
              <p className="mt-1 font-mono text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums">
                +1h Trend:{' '}
                <span className="text-emerald-700 dark:text-emerald-400">{metrics.base.forecast1hGwei.toFixed(4)}</span>{' '}
                ({formatDeltaPct(metrics.base.deltaPct)})
              </p>
            )}
          </div>

          <div className="px-6 py-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Unichain Sepolia · Chain 1301</p>
              {metrics?.unichain && (
                <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                  σ {metrics.unichain.volatilityPct.toFixed(2)}%
                </span>
              )}
            </div>
            <p className="mt-1 font-mono text-lg font-semibold text-zinc-950 dark:text-white tabular-nums">
              {gasSummary.unichainGwei.toFixed(4)} <span className="text-xs font-normal text-zinc-500">Gwei</span>
            </p>
            {metrics?.unichain && (
              <p className="mt-1 font-mono text-[11px] text-zinc-600 dark:text-zinc-400 tabular-nums">
                +1h Trend:{' '}
                <span className="text-amber-700 dark:text-amber-400">{metrics.unichain.forecast1hGwei.toFixed(4)}</span>{' '}
                ({formatDeltaPct(metrics.unichain.deltaPct)})
              </p>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="m-6 flex items-center justify-between border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          <span>Unable to load gas telemetry: {error}</span>
          <button type="button" onClick={onRefresh} className="font-medium underline ml-4">
            Retry
          </button>
        </div>
      )}

      <div className="p-6">
        <div className="h-64 w-full">
          {loading && !gasSummary ? (
            <div className="h-full w-full bg-zinc-100 animate-pulse dark:bg-zinc-900" />
          ) : chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 14, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="lasnaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="baseFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="unichainFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#F59E0B" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="time"
                  tick={{ fill: axisTickColor, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={28}
                />
                <YAxis
                  tick={{ fill: axisTickColor, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(val: number) => val.toFixed(3)}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: theme === 'dark' ? '#09090B' : '#FFFFFF',
                    borderColor: theme === 'dark' ? '#27272A' : '#E4E4E7',
                    borderRadius: '0px',
                    fontSize: '12px',
                    fontFamily: 'JetBrains Mono',
                    color: theme === 'dark' ? '#F4F4F5' : '#09090B',
                  }}
                  formatter={(value, name) => [`${Number(value ?? 0).toFixed(4)} Gwei`, String(name ?? '')]}
                />
                {showPredictiveTrend && nowAnchorTime && (
                  <ReferenceLine
                    x={nowAnchorTime}
                    stroke={refLineStroke}
                    strokeDasharray="3 3"
                    label={{
                      value: 'Now → +1h Forecast',
                      position: 'insideTopRight',
                      fill: axisTickColor,
                      fontSize: 10,
                      fontFamily: 'JetBrains Mono',
                    }}
                  />
                )}
                {visibleSeries.lasnaGwei && (
                  <Area
                    type="monotone"
                    dataKey="lasnaGwei"
                    name="Reactive Lasna"
                    stroke="#2563EB"
                    strokeWidth={2}
                    fill="url(#lasnaFill)"
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                )}
                {visibleSeries.baseGwei && (
                  <Area
                    type="monotone"
                    dataKey="baseGwei"
                    name="Base Sepolia"
                    stroke="#10B981"
                    strokeWidth={2}
                    fill="url(#baseFill)"
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                )}
                {visibleSeries.unichainGwei && (
                  <Area
                    type="monotone"
                    dataKey="unichainGwei"
                    name="Unichain Sepolia"
                    stroke="#F59E0B"
                    strokeWidth={2}
                    fill="url(#unichainFill)"
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                )}
                {showPredictiveTrend && visibleSeries.lasnaGwei && (
                  <Line
                    type="monotone"
                    dataKey="lasnaTrend"
                    name="Reactive Lasna (1h Predictive Trend)"
                    stroke="#2563EB"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={{ r: 2, fill: '#2563EB', strokeWidth: 0 }}
                    activeDot={{ r: 4 }}
                    connectNulls
                    isAnimationActive={false}
                  />
                )}
                {showPredictiveTrend && visibleSeries.baseGwei && (
                  <Line
                    type="monotone"
                    dataKey="baseTrend"
                    name="Base Sepolia (1h Predictive Trend)"
                    stroke="#10B981"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={{ r: 2, fill: '#10B981', strokeWidth: 0 }}
                    activeDot={{ r: 4 }}
                    connectNulls
                    isAnimationActive={false}
                  />
                )}
                {showPredictiveTrend && visibleSeries.unichainGwei && (
                  <Line
                    type="monotone"
                    dataKey="unichainTrend"
                    name="Unichain Sepolia (1h Predictive Trend)"
                    stroke="#F59E0B"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={{ r: 2, fill: '#F59E0B', strokeWidth: 0 }}
                    activeDot={{ r: 4 }}
                    connectNulls
                    isAnimationActive={false}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-zinc-500">
              No gas samples recorded yet.
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-3 font-mono text-[11px] text-zinc-500 dark:border-zinc-800/80 dark:text-zinc-400">
          <div className="flex flex-wrap items-center gap-5">
            <span className="inline-flex items-center gap-2">
              <span className="inline-block h-0.5 w-4 bg-zinc-700 dark:bg-zinc-300" />
              Observed eth_gasPrice
            </span>
            {showPredictiveTrend && (
              <span className="inline-flex items-center gap-2">
                <span className="inline-block w-4 border-t-2 border-dashed border-blue-600 dark:border-blue-400" />
                Predictive Trend (+10m to +60m · σ volatility model)
              </span>
            )}
          </div>
          <span>1-hour forecast horizon</span>
        </div>
      </div>
    </div>
  );
}
