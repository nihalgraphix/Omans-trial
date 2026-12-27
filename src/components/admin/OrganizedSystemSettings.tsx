import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  Banknote,
  Bell,
  ChevronRight,
  Database,
  Eye,
  EyeOff,
  HardDrive,
  Moon,
  Palette,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { isStorefrontStockEnforced } from '../../utils/inventory';
import {
  ACCENT_THEME_PRESETS,
  applyAccentTokensToDocument,
  normalizeHexColor,
} from '../../utils/themeColor';
import { LIQUID_EASE, LIQUID_GLASS_SPRING } from '../../utils/liquidMotion';
import { Modal } from '../ui/Primitives';
import { ClearCacheControl } from '../ui/ClearCacheControl';
import { StorageAnalyticsPanel } from './StorageAnalyticsPanel';
import { DangerZoneResetPanel } from './DangerZoneResetPanel';
import { AdminLowStockAlertModal } from './AdminLowStockAlertModal';

type SettingsPaneId =
  | 'currency'
  | 'appearance'
  | 'policy'
  | 'cache'
  | 'storage'
  | 'reset';

const CURRENCY_LABELS: Record<string, string> = {
  '₹': '₹ INR',
  $: '$ USD',
  '€': '€ EUR',
  '£': '£ GBP',
};

function IosToggleSwitch({
  checked,
  disabled,
  label,
  onClick,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`relative inline-flex h-[30px] w-[52px] shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22C55E]/40 disabled:opacity-40 disabled:cursor-not-allowed ${
        checked ? 'bg-[#22C55E]' : 'bg-[#E2E5EB] dark:bg-[#353944]'
      }`}
    >
      <span
        className={`inline-block h-[24px] w-[24px] transform rounded-full bg-white shadow-[0_2px_6px_rgba(15,23,42,0.18)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          checked ? 'translate-x-[25px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
}

function SettingsRow({
  icon,
  title,
  value,
  badge,
  active = false,
  danger = false,
  trailing,
  onClick,
  showDivider = false,
}: {
  icon: React.ReactNode;
  title: string;
  value?: React.ReactNode;
  badge?: React.ReactNode;
  active?: boolean;
  danger?: boolean;
  trailing?: React.ReactNode;
  onClick?: () => void;
  showDivider?: boolean;
}) {
  const inner = (
    <div
      className={`relative flex items-center justify-between gap-3 px-4 py-3.5 transition-colors ${
        onClick
          ? active
            ? 'bg-[#F5F6F8] dark:bg-[#232730]'
            : 'hover:bg-[#F9FAFB] dark:hover:bg-[#21242B] active:bg-[#F1F3F6] dark:active:bg-[#262A34]'
          : ''
      }`}
    >
      {showDivider && (
        <span
          aria-hidden="true"
          className="absolute top-0 left-[64px] right-4 h-px bg-[#F0F1F4] dark:bg-white/[0.06]"
        />
      )}
      <div className="flex items-center gap-3.5 min-w-0">
        <span
          className={`w-9 h-9 rounded-[12px] flex items-center justify-center shrink-0 transition-colors ${
            danger
              ? 'bg-red-50 dark:bg-red-500/15 text-red-600 dark:text-red-400'
              : active
              ? 'bg-white dark:bg-[#17191D] text-[#0B0B0D] dark:text-white shadow-[0_1px_4px_rgba(15,23,42,0.06)]'
              : 'bg-[#F5F6F8] dark:bg-[#232730] text-[#17191C] dark:text-[#E5E7EB]'
          }`}
        >
          {icon}
        </span>
        <div className="min-w-0 flex items-center gap-2">
          <span
            className={`text-[14.5px] font-medium tracking-[-0.01em] truncate ${
              danger ? 'text-red-600 dark:text-red-400' : 'text-[#0B0B0D] dark:text-[#F5F6F8]'
            }`}
          >
            {title}
          </span>
          {badge}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {value && (
          <span className="text-[12.5px] font-medium text-[#8E96A4] dark:text-[#9CA3AF] truncate max-w-[110px]">
            {value}
          </span>
        )}
        {trailing !== undefined ? (
          trailing
        ) : (
          <ChevronRight className="w-4 h-4 text-[#B4BAC4] dark:text-[#6B7280]" />
        )}
      </div>
    </div>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="w-full text-left block">
        {inner}
      </button>
    );
  }
  return inner;
}

function SettingsGroup({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2.5">
      <h2 className="px-1.5 text-[13.5px] font-bold tracking-[-0.01em] text-[#525866] dark:text-[#9CA3AF]">
        {title}
      </h2>
      <div className="rounded-[24px] bg-white dark:bg-[#191B20] shadow-[0_2px_14px_rgba(15,23,42,0.04)] dark:shadow-none border border-[#EFF0F3] dark:border-white/[0.06] overflow-hidden">
        {children}
      </div>
    </div>
  );
}

export function OrganizedSystemSettings({
  onNavigate,
}: {
  onNavigate?: (tab: string) => void;
}) {
  const { settings, updateSiteSettings, theme, toggleTheme } = useApp();
  const stockEnforced = isStorefrontStockEnforced(settings);
  const savedAccent = normalizeHexColor(settings.accentColor);

  const [selectedPane, setSelectedPane] = useState<SettingsPaneId>('appearance');
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  const [customAccentDraft, setCustomAccentDraft] = useState(savedAccent);
  const [customHexInput, setCustomHexInput] = useState(savedAccent);
  const [applyingCustomAccent, setApplyingCustomAccent] = useState(false);
  const [stockEnableAlertOpen, setStockEnableAlertOpen] = useState(false);
  const [stockActiveAlertOpen, setStockActiveAlertOpen] = useState(false);
  const [togglingStock, setTogglingStock] = useState(false);

  useEffect(() => {
    setCustomAccentDraft(savedAccent);
    setCustomHexInput(savedAccent);
  }, [savedAccent]);

  const customAccentDirty = normalizeHexColor(customAccentDraft) !== savedAccent;

  useEffect(() => {
    if (customAccentDirty) {
      applyAccentTokensToDocument(customAccentDraft, false);
    }
    return () => {
      applyAccentTokensToDocument(savedAccent, false);
    };
  }, [customAccentDraft, customAccentDirty, savedAccent]);

  const openPane = (pane: SettingsPaneId) => {
    setSelectedPane(pane);
    setMobileDetailOpen(true);
  };

  const handleApplyCustomAccent = async () => {
    const normalized = normalizeHexColor(customHexInput, customAccentDraft);
    setCustomAccentDraft(normalized);
    setCustomHexInput(normalized);
    setApplyingCustomAccent(true);
    try {
      await updateSiteSettings({ accentColor: normalized });
    } finally {
      setApplyingCustomAccent(false);
    }
  };

  const handleStockToggleClick = () => {
    if (!stockEnforced) {
      setStockEnableAlertOpen(true);
    } else {
      void updateSiteSettings({ enforceStorefrontStock: false });
    }
  };

  const handleConfirmEnableStockBlock = async () => {
    setTogglingStock(true);
    try {
      await updateSiteSettings({ enforceStorefrontStock: true });
      setStockEnableAlertOpen(false);
      setStockActiveAlertOpen(true);
    } finally {
      setTogglingStock(false);
    }
  };

  const paneTitle: Record<SettingsPaneId, string> = {
    currency: 'Currency',
    appearance: 'Appearance & Accent',
    policy: 'Settlement Policy',
    cache: 'Clear Browser Cache',
    storage: 'Storage Analytics',
    reset: 'System Reset',
  };

  const renderDetailPanel = () => {
    switch (selectedPane) {
      case 'currency':
        return (
          <div className="rounded-[24px] bg-white dark:bg-[#191B20] shadow-[0_2px_14px_rgba(15,23,42,0.04)] border border-[#EFF0F3] dark:border-white/[0.06] p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="text-[16px] font-bold text-[#0B0B0D] dark:text-white">
                Currency Symbol
              </h3>
              <p className="text-xs text-[#7A818D] dark:text-[#9CA3AF] mt-1">
                Applied across dashboards, shop ledgers, offline collections, and invoices.
              </p>
            </div>
            <div className="rounded-[20px] bg-[#F5F6F8] dark:bg-[#232730] overflow-hidden">
              {[
                { value: '₹', label: 'Indian Rupee', code: 'INR' },
                { value: '$', label: 'US Dollar', code: 'USD' },
                { value: '€', label: 'Euro', code: 'EUR' },
                { value: '£', label: 'British Pound', code: 'GBP' },
              ].map((opt, idx) => {
                const active = settings.currencySymbol === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => void updateSiteSettings({ currencySymbol: opt.value })}
                    className={`w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-colors ${
                      idx > 0 ? 'border-t border-[#E8EAEE] dark:border-white/[0.06]' : ''
                    } ${active ? 'bg-white dark:bg-[#1B1F27]' : 'hover:bg-white/60 dark:hover:bg-[#1F232C]'}`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-9 h-9 rounded-[12px] bg-[#F0F1F4] dark:bg-[#2A2F3A] text-[15px] font-bold flex items-center justify-center text-[#0B0B0D] dark:text-white">
                        {opt.value}
                      </span>
                      <div>
                        <div className="text-[14px] font-semibold text-[#0B0B0D] dark:text-white">
                          {opt.label}
                        </div>
                        <div className="text-[11px] font-mono-num text-[#7A818D] dark:text-[#9CA3AF]">
                          {opt.code}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center transition-colors ${
                        active
                          ? 'bg-[#22C55E] text-white'
                          : 'border border-[#C9CDD6] dark:border-[#4B5563]'
                      }`}
                    >
                      {active && <span className="w-2 h-2 rounded-full bg-white" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );

      case 'appearance':
        return (
          <div className="rounded-[24px] bg-white dark:bg-[#191B20] shadow-[0_2px_14px_rgba(15,23,42,0.04)] border border-[#EFF0F3] dark:border-white/[0.06] p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-[16px] font-bold text-[#0B0B0D] dark:text-white">
                  Platform Accent Color
                </h3>
                <p className="text-xs text-[#7A818D] dark:text-[#9CA3AF] mt-1">
                  Updates buttons, active navigation pills, tabs, charts, and PDFs across the entire app.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-mono-num font-semibold shrink-0">
                {customAccentDirty ? `Preview ${customAccentDraft}` : savedAccent}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {ACCENT_THEME_PRESETS.map((preset) => {
                const active = !customAccentDirty && savedAccent === preset.hex;
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    aria-label={`Set system accent color to ${preset.name}`}
                    onClick={() => void updateSiteSettings({ accentColor: preset.hex })}
                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-2xl text-xs font-semibold transition-all ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent)]/40'
                        : 'bg-[#F5F6F8] dark:bg-[#232730] text-[#374151] dark:text-[#D1D5DB] hover:bg-[#ECEEF2] dark:hover:bg-[#2A2F3A]'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: preset.hex }}
                    />
                    <span className="truncate">{preset.name}</span>
                  </button>
                );
              })}
            </div>

            <div className="pt-4 border-t border-[#F0F1F4] dark:border-white/[0.06] space-y-3">
              <div className="text-xs font-semibold text-[#525866] dark:text-[#9CA3AF]">
                Custom Hex Color
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-2 h-10 px-3 rounded-full bg-[#F5F6F8] dark:bg-[#232730] text-xs font-medium text-[#374151] dark:text-[#E5E7EB] cursor-pointer">
                  <input
                    type="color"
                    value={normalizeHexColor(customAccentDraft)}
                    onChange={(e) => {
                      const next = normalizeHexColor(e.target.value);
                      setCustomAccentDraft(next);
                      setCustomHexInput(next);
                    }}
                    aria-label="Choose custom system accent color"
                    className="w-6 h-6 rounded-full cursor-pointer bg-transparent border-0"
                  />
                  <span>Pick color</span>
                </label>
                <input
                  type="text"
                  value={customHexInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomHexInput(val);
                    if (/^#?[0-9a-fA-F]{6}$/.test(val.trim())) {
                      setCustomAccentDraft(normalizeHexColor(val));
                    }
                  }}
                  onBlur={() => {
                    const normalized = normalizeHexColor(customHexInput, customAccentDraft);
                    setCustomHexInput(normalized);
                    setCustomAccentDraft(normalized);
                  }}
                  aria-label="Custom system accent hex code"
                  placeholder="#2563EB"
                  className="w-28 h-10 px-3.5 text-xs font-mono-num uppercase rounded-full bg-[#F5F6F8] dark:bg-[#232730] text-[#0B0B0D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
                />
                <button
                  type="button"
                  disabled={applyingCustomAccent || !customAccentDirty}
                  onClick={() => void handleApplyCustomAccent()}
                  className="h-10 px-4 rounded-full text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-90 disabled:opacity-45 transition-opacity"
                >
                  {applyingCustomAccent
                    ? 'Applying...'
                    : customAccentDirty
                    ? 'Apply Color'
                    : 'Applied'}
                </button>
                {customAccentDirty && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomAccentDraft(savedAccent);
                      setCustomHexInput(savedAccent);
                      applyAccentTokensToDocument(savedAccent, false);
                    }}
                    className="h-10 px-3.5 rounded-full text-xs font-semibold bg-[#F5F6F8] dark:bg-[#232730] text-[#525866] dark:text-[#D1D5DB]"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          </div>
        );

      case 'policy':
        return (
          <div className="rounded-[24px] bg-white dark:bg-[#191B20] shadow-[0_2px_14px_rgba(15,23,42,0.04)] border border-[#EFF0F3] dark:border-white/[0.06] p-5 sm:p-6 space-y-3">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-[14px] bg-[#F5F6F8] dark:bg-[#232730] flex items-center justify-center text-[#0B0B0D] dark:text-white">
                <ShieldCheck className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-[16px] font-bold text-[#0B0B0D] dark:text-white">
                  Cash-Only Wholesale Policy
                </h3>
                <p className="text-xs text-[#7A818D] dark:text-[#9CA3AF]">Locked settlement mode</p>
              </div>
            </div>
            <p className="text-[13.5px] leading-relaxed text-[#525866] dark:text-[#CBD5E1]">
              Payment settlement is configured strictly for{' '}
              <strong className="text-[#0B0B0D] dark:text-white">Cash-Only Wholesale</strong> —
              covering Cash on Delivery, Field Cash Collection, and Shop Ledger Settlements. No
              third-party online payment gateway is active.
            </p>
          </div>
        );

      case 'cache':
        return (
          <div className="rounded-[24px] bg-white dark:bg-[#191B20] shadow-[0_2px_14px_rgba(15,23,42,0.04)] border border-[#EFF0F3] dark:border-white/[0.06] p-5 sm:p-6 space-y-3">
            <div>
              <h3 className="text-[16px] font-bold text-[#0B0B0D] dark:text-white">
                Cache & Browser Data
              </h3>
              <p className="text-xs text-[#7A818D] dark:text-[#9CA3AF] mt-1">
                Refresh cached app assets if a screen looks outdated on this device.
              </p>
            </div>
            <ClearCacheControl />
          </div>
        );

      case 'storage':
        return <StorageAnalyticsPanel />;

      case 'reset':
        return <DangerZoneResetPanel />;
    }
  };

  const groupedList = (
    <div className="space-y-6">
      <SettingsGroup title="General">
        <SettingsRow
          icon={<Banknote className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="Currency"
          value={CURRENCY_LABELS[settings.currencySymbol] || settings.currencySymbol}
          active={selectedPane === 'currency'}
          onClick={() => openPane('currency')}
        />
        <SettingsRow
          showDivider
          icon={<Palette className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="Appearance"
          value={
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-3 h-3 rounded-full border border-black/15"
                style={{ backgroundColor: customAccentDirty ? customAccentDraft : savedAccent }}
              />
              <span className="font-mono-num text-[11.5px]">{savedAccent}</span>
            </span>
          }
          active={selectedPane === 'appearance'}
          onClick={() => openPane('appearance')}
        />
        <SettingsRow
          showDivider
          icon={
            theme === 'dark' ? (
              <Moon className="w-[18px] h-[18px]" strokeWidth={1.8} />
            ) : (
              <Sun className="w-[18px] h-[18px]" strokeWidth={1.8} />
            )
          }
          title="Dark Mode"
          trailing={
            <IosToggleSwitch
              checked={theme === 'dark'}
              label="Toggle dark mode"
              onClick={toggleTheme}
            />
          }
        />
        <SettingsRow
          showDivider
          icon={<Bell className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="Notifications"
          onClick={() => onNavigate?.('notifications')}
        />
      </SettingsGroup>

      <SettingsGroup title="Storefront & Stock">
        <SettingsRow
          icon={<ShieldCheck className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="Live Stock Protection"
          trailing={
            <IosToggleSwitch
              checked={stockEnforced}
              label="Show stock count and block out-of-stock orders on shopping web"
              onClick={handleStockToggleClick}
            />
          }
        />
        <SettingsRow
          showDivider
          icon={
            !stockEnforced || settings.showOutOfStock ? (
              <Eye className="w-[18px] h-[18px]" strokeWidth={1.8} />
            ) : (
              <EyeOff className="w-[18px] h-[18px]" strokeWidth={1.8} />
            )
          }
          title="Show Out-of-Stock"
          value={!stockEnforced ? 'Always' : undefined}
          trailing={
            <IosToggleSwitch
              checked={!stockEnforced || Boolean(settings.showOutOfStock)}
              disabled={!stockEnforced}
              label="Show out-of-stock products in shop catalog"
              onClick={() => void updateSiteSettings({ showOutOfStock: !settings.showOutOfStock })}
            />
          }
        />
        {stockEnforced && (
          <SettingsRow
            showDivider
            icon={<AlertCircle className="w-[18px] h-[18px] text-amber-600 dark:text-amber-400" strokeWidth={1.8} />}
            title="Low-Stock Alerts"
            value="Active"
            onClick={() => setStockActiveAlertOpen(true)}
          />
        )}
        <SettingsRow
          showDivider
          icon={<Sparkles className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="Branding & Storefront"
          onClick={() => onNavigate?.('customization')}
        />
      </SettingsGroup>

      <SettingsGroup title="Payments & Policy">
        <SettingsRow
          icon={<ShieldCheck className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="Settlement Policy"
          value="Cash Only"
          active={selectedPane === 'policy'}
          onClick={() => openPane('policy')}
        />
      </SettingsGroup>

      <SettingsGroup title="Data & Security">
        <SettingsRow
          icon={<HardDrive className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="Storage Analytics"
          active={selectedPane === 'storage'}
          onClick={() => openPane('storage')}
        />
        <SettingsRow
          showDivider
          icon={<RotateCcw className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="Clear Browser Cache"
          active={selectedPane === 'cache'}
          onClick={() => openPane('cache')}
        />
        <SettingsRow
          showDivider
          icon={<Database className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="Backup & Recovery"
          onClick={() => onNavigate?.('backup')}
        />
        <SettingsRow
          showDivider
          icon={<Activity className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="Activity Logs"
          onClick={() => onNavigate?.('logs')}
        />
        <SettingsRow
          showDivider
          danger
          icon={<Trash2 className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="System Reset"
          active={selectedPane === 'reset'}
          onClick={() => openPane('reset')}
        />
      </SettingsGroup>
    </div>
  );

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Page Title */}
      <div className="flex items-center gap-3 px-0.5">
        {mobileDetailOpen && (
          <button
            type="button"
            onClick={() => setMobileDetailOpen(false)}
            aria-label="Back to settings list"
            className="lg:hidden w-9 h-9 rounded-full bg-white dark:bg-[#191B20] shadow-[0_2px_8px_rgba(15,23,42,0.06)] flex items-center justify-center text-[#0B0B0D] dark:text-white shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}
        <div className="min-w-0">
          <h1 className="text-[22px] sm:text-[24px] font-bold tracking-tight text-[#0B0B0D] dark:text-white truncate">
            {mobileDetailOpen ? paneTitle[selectedPane] : 'Settings'}
          </h1>
          <p className="text-[12.5px] text-[#7A818D] dark:text-[#9CA3AF] truncate hidden sm:block">
            Appearance, storefront rules, storage, and platform controls.
          </p>
        </div>
      </div>

      {/* Mobile View: Grouped List OR Focused Detail Screen */}
      <div className="lg:hidden">
        <AnimatePresence mode="wait" initial={false}>
          {mobileDetailOpen ? (
            <motion.div
              key={`detail-${selectedPane}`}
              initial={{ opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 12 }}
              transition={{ ...LIQUID_GLASS_SPRING, opacity: { duration: 0.18, ease: LIQUID_EASE } }}
              className="space-y-4"
            >
              {renderDetailPanel()}
            </motion.div>
          ) : (
            <motion.div
              key="list"
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ ...LIQUID_GLASS_SPRING, opacity: { duration: 0.18, ease: LIQUID_EASE } }}
            >
              {groupedList}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Desktop View: Crisp 2-Pane Split (Grouped List + Active Detail Card) */}
      <div className="hidden lg:grid lg:grid-cols-12 lg:gap-6 items-start">
        <div className="lg:col-span-5">{groupedList}</div>
        <div className="lg:col-span-7 sticky top-20">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={selectedPane}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: LIQUID_EASE }}
            >
              {renderDetailPanel()}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* Alert Popup when turning ON Stock Protection */}
      <Modal
        open={stockEnableAlertOpen}
        onClose={() => !togglingStock && setStockEnableAlertOpen(false)}
        title="Enable Stock Count & Out-of-Stock Blocking?"
        subtitle="Please confirm activating live stock protection across the shopping web."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-200">
            <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <p className="font-semibold">When this toggle is ON:</p>
              <ul className="list-disc pl-4 space-y-1">
                <li>Live stock counts display on every product card and detail page.</li>
                <li>Out-of-stock items are cleanly disabled for checkout.</li>
                <li>Executive Admin receives low-stock alert popups automatically.</li>
              </ul>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={togglingStock}
              onClick={() => setStockEnableAlertOpen(false)}
              className="px-4 py-2 text-xs font-medium rounded-full bg-[#F4F5F6] dark:bg-[#232730] text-[#525866] dark:text-[#D1D5DB]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={togglingStock}
              onClick={() => void handleConfirmEnableStockBlock()}
              className="px-4 py-2 text-xs font-semibold rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-90 disabled:opacity-50"
            >
              {togglingStock ? 'Turning ON...' : 'Confirm & Turn ON'}
            </button>
          </div>
        </div>
      </Modal>

      <AdminLowStockAlertModal
        forceOpen={stockActiveAlertOpen}
        onForceClose={() => setStockActiveAlertOpen(false)}
        onNavigate={onNavigate || (() => {})}
      />
    </div>
  );
}
