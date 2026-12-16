import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  FileText,
  HardDrive,
  Image as ImageIcon,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { Modal } from '../ui/Primitives';
import {
  computeStorageAnalytics,
  computeStoragePercentageBars,
  DEFAULT_AUTO_JUNK_CLEANUP_STATE,
  EMPTY_BROWSER_JUNK,
  formatStorageBytes,
  inspectBrowserJunkMetrics,
  type AutoJunkCleanupState,
  type BrowserJunkMetrics,
  type JunkCategoryId,
  type StorageBreakdownItem,
  type StoragePercentBasis,
  type StorageSnapshotInput,
} from '../../utils/storageAnalytics';
import { darkenHex, getChartPalette, normalizeHexColor } from '../../utils/themeColor';

type BreakdownViewMode = 'graph' | 'image' | 'text' | 'junk';

const ALL_JUNK_IDS: JunkCategoryId[] = [
  'browser_cache',
  'stale_notifications',
  'old_audit_logs',
  'inactive_hero_slides',
];

function formatCompactPercent(pct: number, bytes?: number): string {
  if (typeof bytes === 'number' && bytes > 0 && pct < 0.01) return '<0.01%';
  if (!Number.isFinite(pct) || pct <= 0) return '0%';
  if (pct < 0.01) return '<0.01%';
  if (pct < 0.1) return `${pct.toFixed(2)}%`;
  return `${pct.toFixed(1)}%`;
}

function StorageTooltip({
  active,
  payload,
  totalBytes,
  percentLabel,
}: {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    payload?: {
      name?: string;
      label?: string;
      bytes?: number;
      percent?: number;
      percentValue?: number;
      percentOfUsed?: number;
      percentOfCapacity?: number;
      count?: number;
      itemCount?: number;
      detail?: string;
    };
  }>;
  totalBytes: number;
  percentLabel?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const entry = payload[0];
  const data = entry.payload || {};
  const label = data.name || data.label || entry.name || 'Storage';
  const bytes = Number(data.bytes ?? entry.value ?? 0);
  const pct =
    typeof data.percentValue === 'number'
      ? data.percentValue
      : typeof data.percent === 'number'
      ? data.percent
      : totalBytes > 0
      ? Math.round((bytes / totalBytes) * 10000) / 100
      : 0;
  const count = data.count ?? data.itemCount;

  return (
    <div className="rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] px-3 py-2 shadow-lg text-xs">
      <div className="font-semibold text-[#17191C] dark:text-[#F5F5F5]">{label}</div>
      <div className="mt-1 flex items-center gap-2 font-mono-num text-[#525866] dark:text-[#A1A5AE]">
        <span className="font-semibold text-[var(--accent)]">
          {formatCompactPercent(pct, bytes)}
          {percentLabel ? ` ${percentLabel}` : ''}
        </span>
        <span aria-hidden="true">·</span>
        <span className="font-semibold text-[#17191C] dark:text-[#F5F5F5]">
          {formatStorageBytes(bytes)}
        </span>
        {typeof count === 'number' && count > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span>
              {count} item{count === 1 ? '' : 's'}
            </span>
          </>
        )}
      </div>
      {typeof data.percentOfUsed === 'number' &&
        typeof data.percentOfCapacity === 'number' &&
        data.percentOfUsed > 0 && (
          <div className="mt-0.5 text-[11px] font-mono-num text-[#858B95]">
            {formatCompactPercent(data.percentOfUsed, bytes)} of used ·{' '}
            {formatCompactPercent(data.percentOfCapacity, bytes)} of total capacity
          </div>
        )}
      {data.detail && (
        <div className="mt-0.5 text-[11px] text-[#858B95]">{data.detail}</div>
      )}
    </div>
  );
}

export interface StorageAnalyticsContentProps {
  snapshot: Omit<StorageSnapshotInput, 'browserJunk' | 'nowMs'>;
  accentColor: string;
  autoJunkState?: AutoJunkCleanupState;
  onToggleAutoJunk?: (enabled: boolean) => void;
  onPurgeJunk: (categories: JunkCategoryId[]) => Promise<{
    ok: boolean;
    removedItems: number;
    freedBytes: number;
    error?: string;
  }>;
}

export function StorageAnalyticsPanel() {
  const {
    settings,
    users,
    categories,
    products,
    orders,
    stockMovements,
    payments,
    shopLedgers,
    offlineSales,
    expenses,
    deliveryRoutes,
    conversations,
    messagesByConversation,
    notifications,
    auditLogs,
    autoJunkState,
    setAutoJunkEnabled,
    purgeSystemJunkFiles,
  } = useApp();

  const snapshot = useMemo(
    () => ({
      settings,
      users,
      categories,
      products,
      orders,
      stockMovements,
      payments,
      shopLedgers,
      offlineSales,
      expenses,
      deliveryRoutes,
      conversations,
      messagesByConversation,
      notifications,
      auditLogs,
    }),
    [
      settings,
      users,
      categories,
      products,
      orders,
      stockMovements,
      payments,
      shopLedgers,
      offlineSales,
      expenses,
      deliveryRoutes,
      conversations,
      messagesByConversation,
      notifications,
      auditLogs,
    ]
  );

  return (
    <StorageAnalyticsContent
      snapshot={snapshot}
      accentColor={settings.accentColor}
      autoJunkState={autoJunkState}
      onToggleAutoJunk={setAutoJunkEnabled}
      onPurgeJunk={purgeSystemJunkFiles}
    />
  );
}

export function StorageAnalyticsContent({
  snapshot,
  accentColor,
  autoJunkState = DEFAULT_AUTO_JUNK_CLEANUP_STATE,
  onToggleAutoJunk,
  onPurgeJunk,
}: StorageAnalyticsContentProps) {
  const [browserJunk, setBrowserJunk] = useState<BrowserJunkMetrics>(EMPTY_BROWSER_JUNK);
  const [scanning, setScanning] = useState(false);
  const [viewMode, setViewMode] = useState<BreakdownViewMode>('graph');
  const [percentBasis, setPercentBasis] = useState<StoragePercentBasis>('used');
  const [hoveredPrimaryKey, setHoveredPrimaryKey] = useState<
    'image' | 'text' | 'junk' | 'free' | null
  >(null);
  const [hoveredSubId, setHoveredSubId] = useState<string | null>(null);
  const [selectedJunk, setSelectedJunk] = useState<Record<JunkCategoryId, boolean>>({
    browser_cache: true,
    stale_notifications: true,
    old_audit_logs: true,
    inactive_hero_slides: true,
  });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [lastCleanup, setLastCleanup] = useState<{
    removedItems: number;
    freedBytes: number;
    cleanedAt: string;
  } | null>(null);
  const [cleanupError, setCleanupError] = useState<string | null>(null);

  const runBrowserScan = useCallback(async () => {
    setScanning(true);
    try {
      const metrics = await inspectBrowserJunkMetrics();
      setBrowserJunk(metrics);
    } finally {
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    void runBrowserScan();
  }, [runBrowserScan]);

  const report = useMemo(
    () =>
      computeStorageAnalytics({
        ...snapshot,
        browserJunk,
      }),
    [snapshot, browserJunk]
  );

  // Harmonized palette driven by Executive Admin's active accent color
  const accentHex = normalizeHexColor(accentColor);
  const basePalette = useMemo(() => getChartPalette(accentHex), [accentHex]);
  const primaryColorMap: Record<'image' | 'text' | 'junk' | 'free', string> = useMemo(
    () => ({
      image: accentHex,
      text: '#10B981',
      junk: '#F59E0B',
      free: '#94A3B8',
    }),
    [accentHex]
  );

  const imagePalette = useMemo(
    () => [accentHex, darkenHex(accentHex, 0.22), '#0EA5E9', '#6366F1'],
    [accentHex]
  );
  const textPalette = useMemo(
    () => ['#10B981', '#0D9488', '#059669', '#0284C7', '#64748B'],
    []
  );
  const junkPalette = useMemo(
    () => ['#F59E0B', '#EA580C', '#D97706', '#EF4444'],
    []
  );

  const activePrimaryPie = useMemo(
    () => report.primaryPie.filter((s) => s.bytes > 0 && s.pieWeight > 0),
    [report.primaryPie]
  );

  const focusedPrimarySlice = useMemo(
    () =>
      hoveredPrimaryKey
        ? report.primaryPie.find((s) => s.key === hoveredPrimaryKey) || null
        : null,
    [hoveredPrimaryKey, report.primaryPie]
  );

  const capacityTotalBytes = Math.max(
    report.capacity.cloudCapacityBytes,
    report.totalBytes + report.capacity.cloudFreeBytes
  );

  const graphBarData = useMemo(
    () => computeStoragePercentageBars(report, percentBasis),
    [report, percentBasis]
  );

  const percentAxisTicks = useMemo(() => [0, 25, 50, 75, 100], []);

  const selectedBuckets = useMemo(
    () => report.junkBuckets.filter((b) => selectedJunk[b.id] && b.itemCount > 0),
    [report.junkBuckets, selectedJunk]
  );
  const selectedJunkBytes = useMemo(
    () => selectedBuckets.reduce((sum, b) => sum + b.bytes, 0),
    [selectedBuckets]
  );
  const selectedJunkItems = useMemo(
    () => selectedBuckets.reduce((sum, b) => sum + b.itemCount, 0),
    [selectedBuckets]
  );

  const toggleJunkCategory = (id: JunkCategoryId) => {
    setSelectedJunk((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const setAllJunkSelection = (checked: boolean) => {
    setSelectedJunk({
      browser_cache: checked,
      stale_notifications: checked,
      old_audit_logs: checked,
      inactive_hero_slides: checked,
    });
  };

  const handleConfirmCleanup = async () => {
    const idsToPurge = ALL_JUNK_IDS.filter((id) => selectedJunk[id]);
    if (idsToPurge.length === 0) {
      setConfirmOpen(false);
      return;
    }
    setConfirmOpen(false);
    setCleaning(true);
    setCleanupError(null);
    try {
      const result = await onPurgeJunk(idsToPurge);
      if (result.removedItems > 0) {
        setLastCleanup({
          removedItems: result.removedItems,
          freedBytes: result.freedBytes,
          cleanedAt: new Date().toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        });
      }
      if (!result.ok) {
        setCleanupError(result.error || 'Some junk files could not be removed. Please try again.');
      }
    } catch (err) {
      setCleanupError(
        err instanceof Error ? err.message : 'Unexpected error while removing junk files.'
      );
    } finally {
      await runBrowserScan();
      setCleaning(false);
    }
  };

  // Sub-chart dataset for the right panel based on active segmented tab
  const subPieMeta = useMemo((): {
    title: string;
    subtitle: string;
    items: StorageBreakdownItem[];
    colors: string[];
    totalBytes: number;
    emptyText: string;
  } => {
    if (viewMode === 'image') {
      return {
        title: 'Image Storage Breakdown',
        subtitle: 'Media footprint across products, logo, banners, avatars, and chat photos',
        items: report.imageSubPie.filter((i) => i.bytes > 0),
        colors: imagePalette,
        totalBytes: report.imageBytes,
        emptyText: 'No image assets stored yet.',
      };
    }
    if (viewMode === 'text') {
      return {
        title: 'Text Storage Breakdown',
        subtitle: 'Structured catalog, order, financial ledger, profile, and message records',
        items: report.textSubPie.filter((i) => i.bytes > 0),
        colors: textPalette,
        totalBytes: report.textBytes,
        emptyText: 'No structured text records found.',
      };
    }
    if (viewMode === 'junk') {
      const junkItems: StorageBreakdownItem[] = report.junkBuckets
        .filter((b) => b.bytes > 0)
        .map((b) => ({
          id: b.id,
          label: b.label,
          category: 'junk',
          bytes: b.bytes,
          itemCount: b.itemCount,
          detail: `${b.itemCount} removable item${b.itemCount === 1 ? '' : 's'}`,
        }));
      return {
        title: 'Junk Files Breakdown',
        subtitle: 'Removable browser cache, read alerts, excess audit logs, and disabled slides',
        items: junkItems,
        colors: junkPalette,
        totalBytes: report.junkBytes,
        emptyText: 'Your system is clean — 0 B of junk files detected.',
      };
    }
    return {
      title: 'Storage Share by Percentage (%)',
      subtitle:
        percentBasis === 'used'
          ? 'Exact percentage (0%–100%) of active Used Storage across Image, Text, and Junk buckets'
          : 'Exact percentage (0%–100%) of Total Storage Capacity including Available Space',
      items: graphBarData,
      colors: basePalette,
      totalBytes: percentBasis === 'used' ? report.totalBytes : capacityTotalBytes,
      emptyText: 'No storage usage recorded yet.',
    };
  }, [
    viewMode,
    percentBasis,
    graphBarData,
    report,
    imagePalette,
    textPalette,
    junkPalette,
    basePalette,
    capacityTotalBytes,
  ]);

  return (
    <section
      aria-label="Storage Analytics and Junk File Manager"
      className="card-shell p-6 space-y-6"
    >
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <HardDrive className="w-5 h-5 text-[var(--accent)] shrink-0" />
            <h2 className="text-base sm:text-lg font-semibold tracking-tight">
              Storage Analytics &amp; Junk File Cleaner
            </h2>
          </div>
          <p className="text-xs text-[#858B95] dark:text-[#A1A5AE]">
            Live breakdown of image storage, text records, and safely removable junk files across your platform and browser.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={scanning || cleaning}
            onClick={() => void runBrowserScan()}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] text-[#17191C] dark:text-[#F5F5F5] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            <span>{scanning ? 'Scanning...' : 'Rescan Storage'}</span>
          </button>

          <button
            type="button"
            disabled={cleaning || selectedJunkItems === 0}
            onClick={() => setConfirmOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[38px] text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 transition-opacity disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>
              {cleaning
                ? 'Removing Junk...'
                : selectedJunkItems > 0
                ? `Remove Junk Files (${formatStorageBytes(selectedJunkBytes)})`
                : report.junkItemCount === 0
                ? 'System Clean'
                : 'No Junk Selected'}
            </span>
          </button>
        </div>
      </div>

      {/* 4-Column KPI Summary Strip (clean hairline grid, tabular figures, zero pill clutter) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-1 border-t border-[#E9EBEF] dark:border-[#30333A]">
        <div className="pt-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-[#858B95]">
            <Database className="w-3.5 h-3.5 shrink-0" />
            <span>Total Storage Capacity</span>
          </div>
          <div className="text-xl sm:text-2xl font-semibold font-mono-num tracking-tight">
            {formatStorageBytes(report.capacity.cloudCapacityBytes)}
          </div>
          <div className="text-[11px] text-[#858B95] font-mono-num">
            {formatStorageBytes(report.totalBytes)} used · {formatStorageBytes(report.capacity.cloudFreeBytes)} free
          </div>
        </div>

        <div className="pt-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-[#858B95]">
            <ImageIcon className="w-3.5 h-3.5 shrink-0" style={{ color: primaryColorMap.image }} />
            <span>Image Storage</span>
          </div>
          <div className="text-xl sm:text-2xl font-semibold font-mono-num tracking-tight">
            {formatStorageBytes(report.imageBytes)}
          </div>
          <div className="text-[11px] text-[#858B95] font-mono-num">
            {report.imagePercent.toFixed(1)}% · {report.imageAssetCount} media asset
            {report.imageAssetCount === 1 ? '' : 's'}
          </div>
        </div>

        <div className="pt-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-[#858B95]">
            <FileText className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
            <span>Text Storage</span>
          </div>
          <div className="text-xl sm:text-2xl font-semibold font-mono-num tracking-tight">
            {formatStorageBytes(report.textBytes)}
          </div>
          <div className="text-[11px] text-[#858B95] font-mono-num">
            {report.textPercent.toFixed(1)}% · {report.textRecordCount} active record
            {report.textRecordCount === 1 ? '' : 's'}
          </div>
        </div>

        <div className="pt-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-[#858B95]">
            <Trash2 className="w-3.5 h-3.5 shrink-0 text-amber-500" />
            <span>Junk Files Storage</span>
          </div>
          <div className="text-xl sm:text-2xl font-semibold font-mono-num tracking-tight">
            {formatStorageBytes(report.junkBytes)}
          </div>
          <div className="text-[11px] text-[#858B95] font-mono-num">
            {report.junkPercent.toFixed(1)}% · {report.junkItemCount} removable item
            {report.junkItemCount === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {/* Capacity Summary & Proportional Stacked Storage Allocation Bar */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-[#525866] dark:text-[#A1A5AE]">
            <span>
              Cloud Capacity{' '}
              <strong className="font-semibold font-mono-num text-[#17191C] dark:text-[#F5F5F5]">
                {formatStorageBytes(report.capacity.cloudCapacityBytes)}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">
              {formatStorageBytes(report.capacity.cloudUsedBytes)} used ({report.capacity.cloudUsedPercent.toFixed(2)}%)
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-emerald-600 dark:text-emerald-400 font-medium">
              {formatStorageBytes(report.capacity.cloudFreeBytes)} available
            </span>
          </div>
          {report.capacity.browserQuotaBytes !== null && (
            <div className="text-[11px] text-[#858B95] font-mono-num">
              Browser Quota: {formatStorageBytes(report.capacity.browserQuotaBytes)}
              {report.capacity.browserUsageBytes !== null
                ? ` (${formatStorageBytes(report.capacity.browserUsageBytes)} used)`
                : ''}
            </div>
          )}
        </div>

        <div
          className="h-3 w-full rounded-full bg-[#E5E9F0] dark:bg-[#262A33] overflow-hidden flex gap-0.5"
          role="img"
          aria-label={`Storage allocation: Image ${formatStorageBytes(report.imageBytes)}, Text ${formatStorageBytes(report.textBytes)}, Junk ${formatStorageBytes(report.junkBytes)}, Available Space ${formatStorageBytes(report.capacity.cloudFreeBytes)} out of ${formatStorageBytes(report.capacity.cloudCapacityBytes)}`}
        >
          {report.imageBytes > 0 && (
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${Math.max(
                  (report.imageBytes / capacityTotalBytes) * 100,
                  2
                )}%`,
                backgroundColor: primaryColorMap.image,
              }}
              title={`Image Storage: ${formatStorageBytes(report.imageBytes)} (${report.imagePercent.toFixed(1)}% of used)`}
            />
          )}
          {report.textBytes > 0 && (
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${Math.max(
                  (report.textBytes / capacityTotalBytes) * 100,
                  1.5
                )}%`,
                backgroundColor: primaryColorMap.text,
              }}
              title={`Text Storage: ${formatStorageBytes(report.textBytes)} (${report.textPercent.toFixed(1)}% of used)`}
            />
          )}
          {report.junkBytes > 0 && (
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${Math.max(
                  (report.junkBytes / capacityTotalBytes) * 100,
                  1.5
                )}%`,
                backgroundColor: primaryColorMap.junk,
              }}
              title={`Junk Files Storage: ${formatStorageBytes(report.junkBytes)} (${report.junkPercent.toFixed(1)}% of used)`}
            />
          )}
          {report.capacity.cloudFreeBytes > 0 && (
            <div
              className="h-full flex-1 transition-all duration-300"
              style={{ backgroundColor: primaryColorMap.free, opacity: 0.45 }}
              title={`Available Space: ${formatStorageBytes(report.capacity.cloudFreeBytes)} (${report.capacity.cloudFreePercent.toFixed(2)}%)`}
            />
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#858B95]">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: primaryColorMap.image }}
              />
              <span>Image ({report.imagePercent.toFixed(1)}%)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: primaryColorMap.text }}
              />
              <span>Text ({report.textPercent.toFixed(1)}%)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: primaryColorMap.junk }}
              />
              <span>Junk ({report.junkPercent.toFixed(1)}%)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: primaryColorMap.free }}
              />
              <span className="font-mono-num">
                Available Space ({formatStorageBytes(report.capacity.cloudFreeBytes)})
              </span>
            </span>
          </div>
          {lastCleanup && (
            <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>
                Last cleanup at {lastCleanup.cleanedAt}: removed {lastCleanup.removedItems} item
                {lastCleanup.removedItems === 1 ? '' : 's'} ({formatStorageBytes(lastCleanup.freedBytes)} reclaimed)
              </span>
            </span>
          )}
        </div>
        {cleanupError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/30 px-3 py-2 text-xs text-red-700 dark:text-red-300"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{cleanupError}</span>
          </div>
        )}
      </div>

      {/* 2-Column Interactive Pie Chart & Category Breakdown Graphs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-5 border-t border-[#E9EBEF] dark:border-[#30333A]">
        {/* Left: Primary Overall Storage Pie Chart (Image, Text, Junk & Available Space) */}
        <div className="lg:col-span-5 flex flex-col justify-between space-y-4">
          <div>
            <h3 className="text-sm font-semibold">Overall Storage Distribution</h3>
            <p className="text-xs text-[#858B95] mt-0.5">
              Image, Text, Junk, and Available Space within {formatStorageBytes(report.capacity.cloudCapacityBytes)} capacity
            </p>
          </div>

          <div className="relative h-[260px] w-full">
            {activePrimaryPie.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#858B95]">
                No tracked storage usage yet
              </div>
            ) : (
              <>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={activePrimaryPie}
                      dataKey="pieWeight"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      startAngle={90}
                      endAngle={-270}
                      innerRadius={64}
                      outerRadius={98}
                      paddingAngle={activePrimaryPie.length > 1 ? 2.5 : 0}
                      cornerRadius={4}
                      stroke="none"
                      isAnimationActive={true}
                      animationBegin={0}
                      animationDuration={520}
                      animationEasing="ease-out"
                      onMouseEnter={(_, idx) => {
                        const target = activePrimaryPie[idx];
                        if (target) setHoveredPrimaryKey(target.key);
                      }}
                      onMouseLeave={() => setHoveredPrimaryKey(null)}
                    >
                      {activePrimaryPie.map((slice) => {
                        const isDimmed =
                          hoveredPrimaryKey !== null && hoveredPrimaryKey !== slice.key;
                        return (
                          <Cell
                            key={slice.key}
                            fill={primaryColorMap[slice.key]}
                            fillOpacity={isDimmed ? 0.34 : 1}
                            style={{
                              transition: 'fill-opacity 200ms ease, filter 200ms ease',
                              cursor: 'pointer',
                              filter:
                                hoveredPrimaryKey === slice.key
                                  ? 'drop-shadow(0 4px 10px rgba(15, 23, 42, 0.16))'
                                  : 'none',
                            }}
                          />
                        );
                      })}
                    </Pie>
                    <Tooltip
                      content={
                        <StorageTooltip
                          totalBytes={capacityTotalBytes}
                          percentLabel="of capacity"
                        />
                      }
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4 transition-opacity duration-200">
                  {focusedPrimarySlice ? (
                    <>
                      <span className="text-[10px] font-medium text-[#858B95] truncate max-w-[110px]">
                        {focusedPrimarySlice.name}
                      </span>
                      <span className="text-base font-semibold font-mono-num text-[#17191C] dark:text-[#F5F5F5]">
                        {formatCompactPercent(
                          focusedPrimarySlice.percent,
                          focusedPrimarySlice.bytes
                        )}
                      </span>
                      <span className="text-[10px] text-[#858B95] font-mono-num">
                        {formatStorageBytes(focusedPrimarySlice.bytes)}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-[10px] text-[#858B95]">Used Capacity</span>
                      <span className="text-base font-semibold font-mono-num text-[#17191C] dark:text-[#F5F5F5]">
                        {formatCompactPercent(
                          report.capacity.cloudUsedPercent,
                          report.totalBytes
                        )}
                      </span>
                      <span className="text-[10px] text-[#858B95] font-mono-num">
                        {formatStorageBytes(report.totalBytes)} / {formatStorageBytes(report.capacity.cloudCapacityBytes)}
                      </span>
                    </>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Structured Legend Rows (hover-synced with Pie slices) */}
          <div className="divide-y divide-[#E9EBEF] dark:divide-[#2B2E36] text-xs">
            {report.primaryPie.map((slice) => {
              const isHighlighted = hoveredPrimaryKey === slice.key;
              return (
                <div
                  key={slice.key}
                  onMouseEnter={() => slice.bytes > 0 && setHoveredPrimaryKey(slice.key)}
                  onMouseLeave={() => setHoveredPrimaryKey(null)}
                  className={`py-2 px-2 -mx-2 rounded-lg flex items-center justify-between gap-3 transition-colors duration-150 cursor-pointer ${
                    isHighlighted
                      ? 'bg-[#F4F6FA] dark:bg-[#1E2128]'
                      : 'hover:bg-[#FAFBFD] dark:hover:bg-[#16181E]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0 transition-transform duration-150"
                      style={{
                        backgroundColor: primaryColorMap[slice.key],
                        transform: isHighlighted ? 'scale(1.25)' : 'scale(1)',
                      }}
                    />
                    <span className="font-medium truncate">{slice.name}</span>
                    {slice.key !== 'free' && (
                      <span className="text-[#858B95] font-mono-num shrink-0">
                        ({slice.count})
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 font-mono-num shrink-0">
                    <span
                      className={`font-semibold ${
                        slice.key === 'free'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : ''
                      }`}
                    >
                      {formatStorageBytes(slice.bytes)}
                    </span>
                    <span className="w-14 text-right text-[#858B95]">
                      {formatCompactPercent(slice.percent, slice.bytes)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Switchable Breakdown Graph & Dedicated Image / Text / Junk Pie Charts */}
        <div className="lg:col-span-7 lg:pl-6 lg:border-l lg:border-[#E9EBEF] lg:dark:border-[#30333A] flex flex-col justify-between space-y-4">
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold">{subPieMeta.title}</h3>
                <p className="text-xs text-[#858B95] mt-0.5">{subPieMeta.subtitle}</p>
              </div>

              {/* Interactive Segmented Chart Switcher */}
              <div
                role="tablist"
                aria-label="Storage breakdown chart view"
                className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F4F5F8] dark:bg-[#14161B] border border-[#E9EBEF] dark:border-[#2B2E36] self-start sm:self-auto"
              >
                {(
                  [
                    { id: 'graph', label: '% Graph' },
                    { id: 'image', label: 'Image Pie' },
                    { id: 'text', label: 'Text Pie' },
                    { id: 'junk', label: 'Junk Pie' },
                  ] as const
                ).map((tab) => {
                  const active = viewMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setHoveredSubId(null);
                        setViewMode(tab.id);
                      }}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                          : 'text-[#525866] dark:text-[#A1A5AE] hover:text-[#17191C] dark:hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {viewMode === 'graph' && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-[#858B95]">Percentage Scale (0% – 100%):</span>
                <div
                  role="group"
                  aria-label="Percentage scale basis"
                  className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#F4F5F8] dark:bg-[#14161B] border border-[#E9EBEF] dark:border-[#2B2E36]"
                >
                  <button
                    type="button"
                    onClick={() => setPercentBasis('used')}
                    aria-pressed={percentBasis === 'used'}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                      percentBasis === 'used'
                        ? 'bg-white dark:bg-[#22252B] text-[#17191C] dark:text-white shadow-xs'
                        : 'text-[#616771] dark:text-[#A1A5AE] hover:text-[#17191C] dark:hover:text-white'
                    }`}
                  >
                    % of Used Storage
                  </button>
                  <button
                    type="button"
                    onClick={() => setPercentBasis('capacity')}
                    aria-pressed={percentBasis === 'capacity'}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                      percentBasis === 'capacity'
                        ? 'bg-white dark:bg-[#22252B] text-[#17191C] dark:text-white shadow-xs'
                        : 'text-[#616771] dark:text-[#A1A5AE] hover:text-[#17191C] dark:hover:text-white'
                    }`}
                  >
                    % of Total Capacity (+ Available Space)
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="h-[260px] w-full overflow-hidden">
            <AnimatePresence mode="wait">
              <motion.div
                key={`${viewMode}-${percentBasis}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="h-full w-full"
              >
                {subPieMeta.items.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center gap-2 text-xs text-[#858B95] rounded-xl border border-dashed border-[#E9EBEF] dark:border-[#30333A] px-4">
                    <ShieldCheck className="w-6 h-6 text-emerald-500" />
                    <span className="font-medium text-[#17191C] dark:text-[#F5F5F5]">
                      {subPieMeta.emptyText}
                    </span>
                  </div>
                ) : viewMode === 'graph' ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      key={`storage-bar-graph-${percentBasis}`}
                      data={graphBarData}
                      layout="vertical"
                      margin={{ top: 4, right: 56, left: 4, bottom: 4 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        horizontal={false}
                        stroke="rgba(133,139,149,0.16)"
                      />
                      <XAxis
                        type="number"
                        domain={[0, 100]}
                        ticks={percentAxisTicks}
                        tick={{ fontSize: 11, fill: '#858B95' }}
                        tickFormatter={(v) => `${Number(v || 0)}%`}
                      />
                      <YAxis
                        dataKey="label"
                        type="category"
                        width={158}
                        interval={0}
                        tick={{ fontSize: 11, fill: '#858B95' }}
                        tickFormatter={(v: string) =>
                          v.length > 18 ? `${v.slice(0, 17)}…` : v
                        }
                      />
                      <Tooltip
                        content={
                          <StorageTooltip
                            totalBytes={
                              percentBasis === 'used' ? report.totalBytes : capacityTotalBytes
                            }
                            percentLabel={
                              percentBasis === 'used' ? 'of used' : 'of capacity'
                            }
                          />
                        }
                      />
                      <Bar
                        dataKey="percentValue"
                        name="Storage Share (%)"
                        radius={[0, 6, 6, 0]}
                        maxBarSize={20}
                        minPointSize={6}
                        animationDuration={460}
                        animationEasing="ease-out"
                      >
                        {graphBarData.map((item) => (
                          <Cell
                            key={item.id}
                            fill={primaryColorMap[item.category]}
                            fillOpacity={
                              hoveredPrimaryKey && hoveredPrimaryKey !== item.category
                                ? 0.35
                                : 1
                            }
                            style={{ transition: 'fill-opacity 200ms ease', cursor: 'pointer' }}
                            onMouseEnter={() => setHoveredPrimaryKey(item.category)}
                            onMouseLeave={() => setHoveredPrimaryKey(null)}
                          />
                        ))}
                        <LabelList
                          dataKey="percentValue"
                          position="right"
                          offset={6}
                          formatter={(val: unknown) => {
                            const n = Number(val ?? 0);
                            if (!Number.isFinite(n) || n <= 0) return '<0.01%';
                            if (n < 0.1) return `${n.toFixed(2)}%`;
                            return `${n.toFixed(1)}%`;
                          }}
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            fill: '#858B95',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-12 items-center h-full gap-4">
                    <div className="sm:col-span-5 h-[230px] relative">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart key={`sub-pie-${viewMode}`}>
                          <Pie
                            data={subPieMeta.items}
                            dataKey="bytes"
                            nameKey="label"
                            cx="50%"
                            cy="50%"
                            startAngle={90}
                            endAngle={-270}
                            innerRadius={50}
                            outerRadius={84}
                            paddingAngle={subPieMeta.items.length > 1 ? 2.5 : 0}
                            cornerRadius={3}
                            stroke="none"
                            isAnimationActive={true}
                            animationDuration={460}
                            animationEasing="ease-out"
                            onMouseEnter={(_, idx) => {
                              const item = subPieMeta.items[idx];
                              if (item) setHoveredSubId(item.id);
                            }}
                            onMouseLeave={() => setHoveredSubId(null)}
                          >
                            {subPieMeta.items.map((item, idx) => (
                              <Cell
                                key={item.id}
                                fill={subPieMeta.colors[idx % subPieMeta.colors.length]}
                                fillOpacity={
                                  hoveredSubId && hoveredSubId !== item.id ? 0.35 : 1
                                }
                                style={{ transition: 'fill-opacity 200ms ease', cursor: 'pointer' }}
                              />
                            ))}
                          </Pie>
                          <Tooltip
                            content={
                              <StorageTooltip
                                totalBytes={subPieMeta.totalBytes}
                                percentLabel="of category"
                              />
                            }
                          />
                        </PieChart>
                      </ResponsiveContainer>
                      {(() => {
                        const focusedSub = hoveredSubId
                          ? subPieMeta.items.find((i) => i.id === hoveredSubId) || null
                          : null;
                        const subPct =
                          focusedSub && subPieMeta.totalBytes > 0
                            ? (focusedSub.bytes / subPieMeta.totalBytes) * 100
                            : viewMode === 'image'
                            ? report.imagePercent
                            : viewMode === 'text'
                            ? report.textPercent
                            : report.junkPercent;
                        return (
                          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-2">
                            <span className="text-[10px] text-[#858B95] truncate max-w-[92px]">
                              {focusedSub ? focusedSub.label : 'Share of Used'}
                            </span>
                            <span className="text-sm font-semibold font-mono-num text-[#17191C] dark:text-[#F5F5F5]">
                              {formatCompactPercent(
                                subPct,
                                focusedSub ? focusedSub.bytes : subPieMeta.totalBytes
                              )}
                            </span>
                            <span className="text-[10px] text-[#858B95] font-mono-num">
                              {formatStorageBytes(
                                focusedSub ? focusedSub.bytes : subPieMeta.totalBytes
                              )}
                            </span>
                          </div>
                        );
                      })()}
                    </div>
                    <div className="sm:col-span-7 divide-y divide-[#E9EBEF] dark:divide-[#2B2E36] text-xs">
                      {subPieMeta.items.map((item, idx) => {
                        const pct =
                          subPieMeta.totalBytes > 0
                            ? (item.bytes / subPieMeta.totalBytes) * 100
                            : 0;
                        const active = hoveredSubId === item.id;
                        return (
                          <div
                            key={item.id}
                            onMouseEnter={() => setHoveredSubId(item.id)}
                            onMouseLeave={() => setHoveredSubId(null)}
                            className={`py-2.5 px-2 -mx-2 rounded-lg flex items-center justify-between gap-3 transition-colors duration-150 cursor-pointer ${
                              active ? 'bg-[#F4F6FA] dark:bg-[#1E2128]' : ''
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-sm shrink-0"
                                style={{
                                  backgroundColor:
                                    subPieMeta.colors[idx % subPieMeta.colors.length],
                                }}
                              />
                              <span className="truncate font-medium">{item.label}</span>
                            </div>
                            <span className="font-mono-num text-[#525866] dark:text-[#A1A5AE] shrink-0">
                              <strong className="font-semibold text-[#17191C] dark:text-[#F5F5F5]">
                                {formatCompactPercent(pct, item.bytes)}
                              </strong>{' '}
                              · {formatStorageBytes(item.bytes)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="text-[11px] text-[#858B95] flex flex-wrap items-center justify-between gap-2 pt-1">
            <span>
              {viewMode === 'graph'
                ? percentBasis === 'used'
                  ? 'Bars show exact 0%–100% share of active Used Storage across Image, Text, and Junk.'
                  : 'Bars show exact 0%–100% share of Total Capacity including Available Space.'
                : 'Switch tabs to inspect percentage Pie Charts for Image, Text, and Junk storage.'}
            </span>
            <span className="font-mono-num">
              {subPieMeta.items.length} active bucket{subPieMeta.items.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>
      </div>

      {/* Selectable Junk File Cleanup Checklist */}
      <div className="pt-5 border-t border-[#E9EBEF] dark:border-[#30333A] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Junk File Cleanup Options</h3>
            <p className="text-xs text-[#858B95] mt-0.5">
              Choose which junk categories to remove. Active orders, products, customers, ledgers, login, and theme are strictly protected.
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => setAllJunkSelection(true)}
              className="font-medium text-[var(--accent)] hover:underline whitespace-nowrap"
            >
              Select All
            </button>
            <span className="text-[#D2D6DE] dark:text-[#3A3E47]" aria-hidden="true">
              /
            </span>
            <button
              type="button"
              onClick={() => setAllJunkSelection(false)}
              className="font-medium text-[#858B95] hover:text-[#17191C] dark:hover:text-white whitespace-nowrap"
            >
              Clear Selection
            </button>
          </div>
        </div>

        {/* Automatic Junk Cleanup Schedule Toggle */}
        <div className="rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#FAFBFD] dark:bg-[#14161B] px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="text-xs font-semibold text-[#17191C] dark:text-[#F5F5F5]">
              Automatic Junk File Cleanup
            </div>
            <div className="text-[11px] text-[#858B95]">
              Automatically removes old junk every 6 hours while protecting all business data, recent 25 activity logs, and recent 15 alerts.
            </div>
            {autoJunkState.lastRunAt && (
              <div className="text-[11px] font-mono-num text-[#6B7280] dark:text-[#8E95A2]">
                Last run: {new Date(autoJunkState.lastRunAt).toLocaleString()} ·{' '}
                {autoJunkState.totalRemovedItems} item{autoJunkState.totalRemovedItems === 1 ? '' : 's'} auto-cleaned
              </div>
            )}
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer shrink-0 select-none">
            <input
              type="checkbox"
              checked={autoJunkState.enabled}
              onChange={(e) => onToggleAutoJunk?.(e.target.checked)}
              aria-label="Enable automatic junk file cleanup"
              className="h-4 w-4 rounded border-[#D0D5DD] dark:border-[#3A3E47]"
            />
            <span>{autoJunkState.enabled ? 'Auto On' : 'Paused'}</span>
          </label>
        </div>

        <div className="divide-y divide-[#E9EBEF] dark:divide-[#2B2E36] border-t border-b border-[#E9EBEF] dark:border-[#2B2E36]">
          {report.junkBuckets.map((bucket) => {
            const checked = selectedJunk[bucket.id];
            const hasJunk = bucket.itemCount > 0 || bucket.bytes > 0;
            return (
              <label
                key={bucket.id}
                className="py-3.5 flex items-start justify-between gap-4 cursor-pointer hover:bg-[#FAFBFD] dark:hover:bg-[#14161B] -mx-2 px-2 rounded-lg transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleJunkCategory(bucket.id)}
                    aria-label={`Select ${bucket.label} for cleanup`}
                    className="mt-0.5 h-4 w-4 rounded border-[#D0D5DD] dark:border-[#3A3E47] shrink-0"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm font-medium text-[#17191C] dark:text-[#F5F5F5]">
                      {bucket.label}
                    </div>
                    <div className="text-xs text-[#858B95]">{bucket.description}</div>
                    <div className="text-[11px] text-[#6B7280] dark:text-[#8E95A2]">
                      {bucket.safeNote}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0 font-mono-num">
                  <div
                    className={`text-sm font-semibold ${
                      hasJunk
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {formatStorageBytes(bucket.bytes)}
                  </div>
                  <div className="text-[11px] text-[#858B95]">
                    {hasJunk
                      ? `${bucket.itemCount} item${bucket.itemCount === 1 ? '' : 's'}`
                      : 'Clean'}
                  </div>
                </div>
              </label>
            );
          })}
        </div>

        {/* Bottom Action Footer */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2 text-xs text-[#858B95]">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>
              {selectedJunkItems > 0 ? (
                <>
                  Ready to reclaim{' '}
                  <strong className="text-[#17191C] dark:text-[#F5F5F5] font-mono-num">
                    {formatStorageBytes(selectedJunkBytes)}
                  </strong>{' '}
                  across{' '}
                  <strong className="text-[#17191C] dark:text-[#F5F5F5] font-mono-num">
                    {selectedJunkItems}
                  </strong>{' '}
                  junk item{selectedJunkItems === 1 ? '' : 's'}.
                </>
              ) : (
                'All selected junk categories are clean — zero unnecessary files found.'
              )}
            </span>
          </div>

          <button
            type="button"
            disabled={cleaning || selectedJunkItems === 0}
            onClick={() => setConfirmOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[40px] text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 transition-opacity disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-4 h-4" />
            <span>
              {cleaning
                ? 'Cleaning Junk Files...'
                : selectedJunkItems > 0
                ? `Clean Selected Junk (${formatStorageBytes(selectedJunkBytes)})`
                : 'System Junk Clean'}
            </span>
          </button>
        </div>
      </div>

      {/* Confirmation Modal */}
      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirm Junk File Removal"
        subtitle="Only removable junk files from the categories below will be deleted. All essential business data remains untouched."
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <div className="divide-y divide-[#E9EBEF] dark:divide-[#2B2E36] border-t border-b border-[#E9EBEF] dark:border-[#2B2E36] text-xs">
            {selectedBuckets.map((b) => (
              <div key={b.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-[#17191C] dark:text-[#F5F5F5]">
                    {b.label}
                  </div>
                  <div className="text-[#858B95]">{b.safeNote}</div>
                </div>
                <div className="text-right font-mono-num shrink-0">
                  <div className="font-semibold text-amber-600 dark:text-amber-400">
                    {formatStorageBytes(b.bytes)}
                  </div>
                  <div className="text-[#858B95]">
                    {b.itemCount} item{b.itemCount === 1 ? '' : 's'}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between text-xs px-3 py-2.5 rounded-xl bg-[#F7F8FA] dark:bg-[#14161B]">
            <span className="text-[#858B95]">Total Space to Reclaim</span>
            <span className="font-semibold font-mono-num text-[#17191C] dark:text-[#F5F5F5]">
              {formatStorageBytes(selectedJunkBytes)} · {selectedJunkItems} item
              {selectedJunkItems === 1 ? '' : 's'}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="px-4 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] text-[#525866] dark:text-[#A1A5AE] hover:text-[#17191C] dark:hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={cleaning}
              onClick={() => void handleConfirmCleanup()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{cleaning ? 'Removing...' : 'Confirm Junk Removal'}</span>
            </button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
