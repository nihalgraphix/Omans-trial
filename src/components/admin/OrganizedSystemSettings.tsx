import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  Banknote,
  Bell,
  Building2,
  Check,
  ChevronRight,
  Database,
  Eye,
  EyeOff,
  FileText,
  HardDrive,
  Megaphone,
  Moon,
  Palette,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import type { LowStockThresholdConfig } from '../../types';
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
  | 'appearance'
  | 'currency'
  | 'business'
  | 'announcement'
  | 'stock'
  | 'invoice'
  | 'storage'
  | 'cache'
  | 'reset';

const CURRENCY_LABELS: Record<string, string> = {
  '₹': '₹ INR',
  $: '$ USD',
  '€': '€ EUR',
  '£': '£ GBP',
};

const FALLBACK_LOW_STOCK_CONFIG: LowStockThresholdConfig = {
  mode: 'per_product',
  globalThreshold: 10,
  criticalPercent: 30,
  watchBufferPercent: 50,
  showHealthyBadge: true,
  outOfStockLabel: 'Out of Stock',
  criticalLabel: 'Critical',
  lowLabel: 'Low Stock',
  watchLabel: 'Watch',
};

function AccentToggleSwitch({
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
      className={`relative inline-flex h-[30px] w-[52px] shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 disabled:opacity-40 disabled:cursor-not-allowed ${
        checked ? 'bg-[var(--accent)]' : 'bg-[#E2E5EB] dark:bg-[#353944]'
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
  danger = false,
  trailing,
  onClick,
  showDivider = false,
}: {
  icon: React.ReactNode;
  title: string;
  value?: React.ReactNode;
  danger?: boolean;
  trailing?: React.ReactNode;
  onClick?: () => void;
  showDivider?: boolean;
}) {
  const inner = (
    <div
      className={`relative flex items-center justify-between gap-3 px-4 py-3.5 transition-colors ${
        onClick
          ? 'hover:bg-[#F9FAFB] dark:hover:bg-[#21242B] active:bg-[#F1F3F6] dark:active:bg-[#262A34]'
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
              : 'bg-[var(--accent-soft)] text-[var(--accent)]'
          }`}
        >
          {icon}
        </span>
        <span
          className={`text-[14.5px] font-medium tracking-[-0.01em] truncate ${
            danger ? 'text-red-600 dark:text-red-400' : 'text-[#0B0B0D] dark:text-[#F5F6F8]'
          }`}
        >
          {title}
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {value && (
          <span className="text-[12.5px] font-medium text-[#8E96A4] dark:text-[#9CA3AF] truncate max-w-[125px]">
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
    <div className="space-y-2">
      <h2 className="px-1.5 text-[13px] font-bold tracking-[-0.01em] text-[#525866] dark:text-[#9CA3AF]">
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
  const { settings, updateSiteSettings, theme, toggleTheme, notifyToast } = useApp();
  const stockEnforced = isStorefrontStockEnforced(settings);
  const savedAccent = normalizeHexColor(settings.accentColor);
  const currentLowStock: LowStockThresholdConfig = {
    ...FALLBACK_LOW_STOCK_CONFIG,
    ...(settings.lowStockConfig || {}),
  };

  const [activePane, setActivePane] = useState<SettingsPaneId | null>(null);

  // Accent state
  const [customAccentDraft, setCustomAccentDraft] = useState(savedAccent);
  const [customHexInput, setCustomHexInput] = useState(savedAccent);
  const [applyingCustomAccent, setApplyingCustomAccent] = useState(false);

  // Business identity draft state
  const [businessDraft, setBusinessDraft] = useState({
    brandName: settings.brandName || '',
    tagline: settings.tagline || '',
    contactPhone: settings.contactPhone || '',
    contactEmail: settings.contactEmail || '',
    businessAddress: settings.businessAddress || '',
  });
  const [savingBusiness, setSavingBusiness] = useState(false);

  // Announcement draft state
  const [announcementDraft, setAnnouncementDraft] = useState(settings.announcement || '');
  const [savingAnnouncement, setSavingAnnouncement] = useState(false);

  // Invoice & footer draft state
  const [invoiceDraft, setInvoiceDraft] = useState({
    invoiceFooter: settings.invoiceFooter || '',
    footerText: settings.footerText || '',
  });
  const [savingInvoice, setSavingInvoice] = useState(false);

  // Low-stock threshold draft
  const [thresholdDraft, setThresholdDraft] = useState(String(currentLowStock.globalThreshold));
  const [stockEnableAlertOpen, setStockEnableAlertOpen] = useState(false);
  const [stockActiveAlertOpen, setStockActiveAlertOpen] = useState(false);
  const [togglingStock, setTogglingStock] = useState(false);

  useEffect(() => {
    setCustomAccentDraft(savedAccent);
    setCustomHexInput(savedAccent);
  }, [savedAccent]);

  useEffect(() => {
    setBusinessDraft({
      brandName: settings.brandName || '',
      tagline: settings.tagline || '',
      contactPhone: settings.contactPhone || '',
      contactEmail: settings.contactEmail || '',
      businessAddress: settings.businessAddress || '',
    });
  }, [
    settings.brandName,
    settings.tagline,
    settings.contactPhone,
    settings.contactEmail,
    settings.businessAddress,
  ]);

  useEffect(() => {
    setAnnouncementDraft(settings.announcement || '');
  }, [settings.announcement]);

  useEffect(() => {
    setInvoiceDraft({
      invoiceFooter: settings.invoiceFooter || '',
      footerText: settings.footerText || '',
    });
  }, [settings.invoiceFooter, settings.footerText]);

  useEffect(() => {
    setThresholdDraft(String(currentLowStock.globalThreshold));
  }, [currentLowStock.globalThreshold]);

  const customAccentDirty = normalizeHexColor(customAccentDraft) !== savedAccent;

  useEffect(() => {
    if (customAccentDirty) {
      applyAccentTokensToDocument(customAccentDraft, false);
    }
    return () => {
      applyAccentTokensToDocument(savedAccent, false);
    };
  }, [customAccentDraft, customAccentDirty, savedAccent]);

  const handleBack = () => {
    if (activePane) {
      setActivePane(null);
    } else {
      onNavigate?.('overview');
    }
  };

  const handleApplyCustomAccent = async () => {
    const normalized = normalizeHexColor(customHexInput, customAccentDraft);
    setCustomAccentDraft(normalized);
    setCustomHexInput(normalized);
    setApplyingCustomAccent(true);
    try {
      await updateSiteSettings({ accentColor: normalized });
      notifyToast('success', 'Accent color updated.');
    } finally {
      setApplyingCustomAccent(false);
    }
  };

  const handleSaveBusiness = async () => {
    setSavingBusiness(true);
    try {
      await updateSiteSettings({
        brandName: businessDraft.brandName.trim() || settings.brandName,
        tagline: businessDraft.tagline.trim(),
        contactPhone: businessDraft.contactPhone.trim(),
        contactEmail: businessDraft.contactEmail.trim(),
        businessAddress: businessDraft.businessAddress.trim(),
      });
      notifyToast('success', 'Business details saved.');
    } finally {
      setSavingBusiness(false);
    }
  };

  const handleSaveAnnouncement = async () => {
    setSavingAnnouncement(true);
    try {
      await updateSiteSettings({ announcement: announcementDraft.trim() });
      notifyToast('success', 'Storefront announcement saved.');
    } finally {
      setSavingAnnouncement(false);
    }
  };

  const handleSaveInvoice = async () => {
    setSavingInvoice(true);
    try {
      await updateSiteSettings({
        invoiceFooter: invoiceDraft.invoiceFooter.trim(),
        footerText: invoiceDraft.footerText.trim(),
      });
      notifyToast('success', 'Invoice & footer defaults saved.');
    } finally {
      setSavingInvoice(false);
    }
  };

  const handleUpdateLowStock = async (patch: Partial<LowStockThresholdConfig>) => {
    await updateSiteSettings({
      lowStockConfig: {
        ...currentLowStock,
        ...patch,
      },
    });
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
    appearance: 'Appearance & Accent',
    currency: 'Currency',
    business: 'Business Profile',
    announcement: 'Announcement Banner',
    stock: 'Stock & Thresholds',
    invoice: 'Invoice & Footer',
    storage: 'Storage Analytics',
    cache: 'Clear Browser Cache',
    reset: 'System Reset',
  };

  const renderDetailPanel = (pane: SettingsPaneId) => {
    switch (pane) {
      case 'appearance':
        return (
          <div className="rounded-[24px] bg-white dark:bg-[#191B20] shadow-[0_2px_14px_rgba(15,23,42,0.04)] border border-[#EFF0F3] dark:border-white/[0.06] p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-[16px] font-bold text-[#0B0B0D] dark:text-white">
                  Platform Accent Color
                </h3>
                <p className="text-xs text-[#7A818D] dark:text-[#9CA3AF] mt-1">
                  Updates buttons, toggles, active tabs, charts, and PDFs across the app.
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
                      <span
                        className={`w-9 h-9 rounded-[12px] text-[15px] font-bold flex items-center justify-center ${
                          active
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'bg-[#ECEEF2] dark:bg-[#2A2F3A] text-[#0B0B0D] dark:text-white'
                        }`}
                      >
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
                          ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                          : 'border border-[#C9CDD6] dark:border-[#4B5563]'
                      }`}
                    >
                      {active && <Check className="w-3 h-3 stroke-[2.8]" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );

      case 'business':
        return (
          <div className="rounded-[24px] bg-white dark:bg-[#191B20] shadow-[0_2px_14px_rgba(15,23,42,0.04)] border border-[#EFF0F3] dark:border-white/[0.06] p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="text-[16px] font-bold text-[#0B0B0D] dark:text-white">
                Business Profile
              </h3>
              <p className="text-xs text-[#7A818D] dark:text-[#9CA3AF] mt-1">
                Shown on storefront headers, contact cards, and generated PDF invoices.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#525866] dark:text-[#9CA3AF]">
                  Brand Name
                </label>
                <input
                  value={businessDraft.brandName}
                  onChange={(e) =>
                    setBusinessDraft((prev) => ({ ...prev, brandName: e.target.value }))
                  }
                  className="w-full h-10 px-3.5 rounded-2xl bg-[#F5F6F8] dark:bg-[#232730] text-[13.5px] text-[#0B0B0D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#525866] dark:text-[#9CA3AF]">
                  Tagline
                </label>
                <input
                  value={businessDraft.tagline}
                  onChange={(e) =>
                    setBusinessDraft((prev) => ({ ...prev, tagline: e.target.value }))
                  }
                  className="w-full h-10 px-3.5 rounded-2xl bg-[#F5F6F8] dark:bg-[#232730] text-[13.5px] text-[#0B0B0D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#525866] dark:text-[#9CA3AF]">
                  Contact Phone
                </label>
                <input
                  value={businessDraft.contactPhone}
                  onChange={(e) =>
                    setBusinessDraft((prev) => ({ ...prev, contactPhone: e.target.value }))
                  }
                  className="w-full h-10 px-3.5 rounded-2xl bg-[#F5F6F8] dark:bg-[#232730] text-[13.5px] font-mono-num text-[#0B0B0D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#525866] dark:text-[#9CA3AF]">
                  Contact Email
                </label>
                <input
                  type="email"
                  value={businessDraft.contactEmail}
                  onChange={(e) =>
                    setBusinessDraft((prev) => ({ ...prev, contactEmail: e.target.value }))
                  }
                  className="w-full h-10 px-3.5 rounded-2xl bg-[#F5F6F8] dark:bg-[#232730] text-[13.5px] text-[#0B0B0D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#525866] dark:text-[#9CA3AF]">
                Business / Dispatch Address
              </label>
              <textarea
                rows={3}
                value={businessDraft.businessAddress}
                onChange={(e) =>
                  setBusinessDraft((prev) => ({ ...prev, businessAddress: e.target.value }))
                }
                placeholder="Building, street, landmark, city, PIN code..."
                className="w-full px-3.5 py-2.5 rounded-2xl bg-[#F5F6F8] dark:bg-[#232730] text-[13.5px] text-[#0B0B0D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 resize-y"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingBusiness}
                onClick={() => void handleSaveBusiness()}
                className="h-10 px-5 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {savingBusiness ? 'Saving...' : 'Save Business Profile'}
              </button>
            </div>
          </div>
        );

      case 'announcement':
        return (
          <div className="rounded-[24px] bg-white dark:bg-[#191B20] shadow-[0_2px_14px_rgba(15,23,42,0.04)] border border-[#EFF0F3] dark:border-white/[0.06] p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="text-[16px] font-bold text-[#0B0B0D] dark:text-white">
                Storefront Announcement
              </h3>
              <p className="text-xs text-[#7A818D] dark:text-[#9CA3AF] mt-1">
                Broadcast a short notice (dispatch timing, offers, or holiday hours) to shops. Leave blank to hide.
              </p>
            </div>
            <textarea
              rows={3}
              value={announcementDraft}
              onChange={(e) => setAnnouncementDraft(e.target.value)}
              placeholder="e.g. Same-day dispatch on orders placed before 2 PM."
              className="w-full px-3.5 py-2.5 rounded-2xl bg-[#F5F6F8] dark:bg-[#232730] text-[13.5px] text-[#0B0B0D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 resize-y"
            />
            <div className="flex items-center justify-between gap-2">
              {announcementDraft.trim() ? (
                <button
                  type="button"
                  onClick={() => setAnnouncementDraft('')}
                  className="text-xs font-semibold text-[#7A818D] hover:text-[#0B0B0D] dark:hover:text-white"
                >
                  Clear banner
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                disabled={savingAnnouncement}
                onClick={() => void handleSaveAnnouncement()}
                className="h-10 px-5 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {savingAnnouncement ? 'Saving...' : 'Save Announcement'}
              </button>
            </div>
          </div>
        );

      case 'stock':
        return (
          <div className="rounded-[24px] bg-white dark:bg-[#191B20] shadow-[0_2px_14px_rgba(15,23,42,0.04)] border border-[#EFF0F3] dark:border-white/[0.06] p-5 sm:p-6 space-y-5">
            <div>
              <h3 className="text-[16px] font-bold text-[#0B0B0D] dark:text-white">
                Stock & Alert Thresholds
              </h3>
              <p className="text-xs text-[#7A818D] dark:text-[#9CA3AF] mt-1">
                Control live stock visibility, out-of-stock order blocking, and low-stock warning levels.
              </p>
            </div>

            <div className="rounded-[20px] bg-[#F5F6F8] dark:bg-[#232730] divide-y divide-[#E8EAEE] dark:divide-white/[0.06] overflow-hidden">
              <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13.5px] font-semibold text-[#0B0B0D] dark:text-white">
                    Live Stock Protection
                  </div>
                  <div className="text-[11px] text-[#7A818D] dark:text-[#9CA3AF]">
                    Show live counts & block out-of-stock orders
                  </div>
                </div>
                <AccentToggleSwitch
                  checked={stockEnforced}
                  label="Live stock protection"
                  onClick={handleStockToggleClick}
                />
              </div>

              <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13.5px] font-semibold text-[#0B0B0D] dark:text-white">
                    Show Out-of-Stock Products
                  </div>
                  <div className="text-[11px] text-[#7A818D] dark:text-[#9CA3AF]">
                    {stockEnforced ? 'Keep empty SKUs visible in catalog' : 'Always visible while protection is off'}
                  </div>
                </div>
                <AccentToggleSwitch
                  checked={!stockEnforced || Boolean(settings.showOutOfStock)}
                  disabled={!stockEnforced}
                  label="Show out-of-stock products"
                  onClick={() => void updateSiteSettings({ showOutOfStock: !settings.showOutOfStock })}
                />
              </div>

              <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13.5px] font-semibold text-[#0B0B0D] dark:text-white">
                    Show Healthy Stock Badge
                  </div>
                  <div className="text-[11px] text-[#7A818D] dark:text-[#9CA3AF]">
                    Display OK status pill when stock is above threshold
                  </div>
                </div>
                <AccentToggleSwitch
                  checked={Boolean(currentLowStock.showHealthyBadge)}
                  label="Show healthy stock badge"
                  onClick={() =>
                    void handleUpdateLowStock({ showHealthyBadge: !currentLowStock.showHealthyBadge })
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#525866] dark:text-[#9CA3AF]">
                  Threshold Mode
                </label>
                <div className="flex p-1 rounded-full bg-[#F5F6F8] dark:bg-[#232730]">
                  {(['per_product', 'global'] as const).map((mode) => {
                    const active = currentLowStock.mode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => void handleUpdateLowStock({ mode })}
                        className={`flex-1 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                            : 'text-[#6B7280] dark:text-[#9CA3AF]'
                        }`}
                      >
                        {mode === 'per_product' ? 'Per Product' : 'Global'}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#525866] dark:text-[#9CA3AF]">
                  Global Alert Quantity
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={9999}
                    value={thresholdDraft}
                    onChange={(e) => setThresholdDraft(e.target.value)}
                    className="flex-1 h-9 px-3 rounded-full bg-[#F5F6F8] dark:bg-[#232730] text-xs font-mono-num text-[#0B0B0D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = Math.max(1, Math.min(9999, Number(thresholdDraft) || 10));
                      setThresholdDraft(String(next));
                      void handleUpdateLowStock({ globalThreshold: next });
                      notifyToast('success', `Global low-stock alert set to ${next}.`);
                    }}
                    className="h-9 px-4 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold"
                  >
                    Save
                  </button>
                </div>
              </div>
            </div>

            {stockEnforced && (
              <button
                type="button"
                onClick={() => setStockActiveAlertOpen(true)}
                className="w-full h-10 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90"
              >
                <AlertCircle className="w-4 h-4" />
                <span>Review Active Low-Stock Alerts</span>
              </button>
            )}
          </div>
        );

      case 'invoice':
        return (
          <div className="rounded-[24px] bg-white dark:bg-[#191B20] shadow-[0_2px_14px_rgba(15,23,42,0.04)] border border-[#EFF0F3] dark:border-white/[0.06] p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="text-[16px] font-bold text-[#0B0B0D] dark:text-white">
                Invoice & Footer Text
              </h3>
              <p className="text-xs text-[#7A818D] dark:text-[#9CA3AF] mt-1">
                Customize default notes printed on PDF invoices and storefront footers.
              </p>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#525866] dark:text-[#9CA3AF]">
                Invoice Footer Note
              </label>
              <textarea
                rows={3}
                value={invoiceDraft.invoiceFooter}
                onChange={(e) =>
                  setInvoiceDraft((prev) => ({ ...prev, invoiceFooter: e.target.value }))
                }
                placeholder="Thank you for your business. Goods once sold will not be returned."
                className="w-full px-3.5 py-2.5 rounded-2xl bg-[#F5F6F8] dark:bg-[#232730] text-[13.5px] text-[#0B0B0D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 resize-y"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#525866] dark:text-[#9CA3AF]">
                Storefront Footer Text
              </label>
              <input
                value={invoiceDraft.footerText}
                onChange={(e) =>
                  setInvoiceDraft((prev) => ({ ...prev, footerText: e.target.value }))
                }
                className="w-full h-10 px-3.5 rounded-2xl bg-[#F5F6F8] dark:bg-[#232730] text-[13.5px] text-[#0B0B0D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingInvoice}
                onClick={() => void handleSaveInvoice()}
                className="h-10 px-5 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {savingInvoice ? 'Saving...' : 'Save Defaults'}
              </button>
            </div>
          </div>
        );

      case 'storage':
        return <StorageAnalyticsPanel />;

      case 'cache':
        return (
          <div className="rounded-[24px] bg-white dark:bg-[#191B20] shadow-[0_2px_14px_rgba(15,23,42,0.04)] border border-[#EFF0F3] dark:border-white/[0.06] p-5 sm:p-6 space-y-3">
            <div>
              <h3 className="text-[16px] font-bold text-[#0B0B0D] dark:text-white">
                Cache & Browser Data
              </h3>
              <p className="text-xs text-[#7A818D] dark:text-[#9CA3AF] mt-1">
                Refresh cached app assets on this device if any screen looks outdated.
              </p>
            </div>
            <ClearCacheControl />
          </div>
        );

      case 'reset':
        return <DangerZoneResetPanel />;
    }
  };

  const groupedList = (
    <div className="space-y-6">
      <SettingsGroup title="General">
        <SettingsRow
          icon={<Palette className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="Appearance & Accent"
          value={
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-3 h-3 rounded-full border border-black/15"
                style={{ backgroundColor: customAccentDirty ? customAccentDraft : savedAccent }}
              />
              <span className="font-mono-num text-[11.5px]">{savedAccent}</span>
            </span>
          }
          onClick={() => setActivePane('appearance')}
        />
        <SettingsRow
          showDivider
          icon={<Banknote className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="Currency"
          value={CURRENCY_LABELS[settings.currencySymbol] || settings.currencySymbol}
          onClick={() => setActivePane('currency')}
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
            <AccentToggleSwitch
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

      <SettingsGroup title="Business & Storefront">
        <SettingsRow
          icon={<Building2 className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="Business Profile"
          value={settings.brandName}
          onClick={() => setActivePane('business')}
        />
        <SettingsRow
          showDivider
          icon={<Megaphone className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="Announcement Banner"
          value={settings.announcement?.trim() ? 'Active' : 'Off'}
          onClick={() => setActivePane('announcement')}
        />
        <SettingsRow
          showDivider
          icon={<FileText className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="Invoice & Footer"
          onClick={() => setActivePane('invoice')}
        />
        <SettingsRow
          showDivider
          icon={<Sparkles className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="Branding & Slides"
          onClick={() => onNavigate?.('customization')}
        />
      </SettingsGroup>

      <SettingsGroup title="Inventory & Controls">
        <SettingsRow
          icon={<ShieldCheck className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="Live Stock Protection"
          trailing={
            <AccentToggleSwitch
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
          trailing={
            <AccentToggleSwitch
              checked={!stockEnforced || Boolean(settings.showOutOfStock)}
              disabled={!stockEnforced}
              label="Show out-of-stock products in shop catalog"
              onClick={() => void updateSiteSettings({ showOutOfStock: !settings.showOutOfStock })}
            />
          }
        />
        <SettingsRow
          showDivider
          icon={<SlidersHorizontal className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="Stock & Thresholds"
          value={currentLowStock.mode === 'global' ? `Global (${currentLowStock.globalThreshold})` : 'Per SKU'}
          onClick={() => setActivePane('stock')}
        />
      </SettingsGroup>

      <SettingsGroup title="Data & Maintenance">
        <SettingsRow
          icon={<HardDrive className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="Storage Analytics"
          onClick={() => setActivePane('storage')}
        />
        <SettingsRow
          showDivider
          icon={<RotateCcw className="w-[18px] h-[18px]" strokeWidth={1.8} />}
          title="Clear Browser Cache"
          onClick={() => setActivePane('cache')}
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
          onClick={() => setActivePane('reset')}
        />
      </SettingsGroup>
    </div>
  );

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      {/* Floating Back Button pinned directly below the header logo (top-left) */}
      <div className="sticky top-[4.1rem] sm:top-[4.65rem] z-30 flex items-center justify-start pointer-events-none">
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          onClick={handleBack}
          aria-label={activePane ? 'Back to settings' : 'Back to overview'}
          className="pointer-events-auto inline-flex items-center gap-1.5 h-9 pl-2.5 pr-3.5 rounded-full bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-md shadow-[0_6px_18px_rgba(15,23,42,0.12)] border border-black/5 dark:border-white/10 text-[12.5px] font-semibold text-[#0B0B0D] dark:text-white hover:bg-[#F5F6F8] dark:hover:bg-[#232730] transition-colors"
        >
          <ArrowLeft className="w-4 h-4 text-[var(--accent)]" />
          <span>{activePane ? 'Settings' : 'Back'}</span>
        </motion.button>
      </div>

      {/* Section Title */}
      <div className="px-1">
        <h1 className="text-[22px] sm:text-[24px] font-bold tracking-tight text-[#0B0B0D] dark:text-white">
          {activePane ? paneTitle[activePane] : 'Settings'}
        </h1>
      </div>

      {/* Animated List ↔ Section Detail View */}
      <AnimatePresence mode="wait" initial={false}>
        {activePane ? (
          <motion.div
            key={`pane-${activePane}`}
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={{ ...LIQUID_GLASS_SPRING, opacity: { duration: 0.18, ease: LIQUID_EASE } }}
          >
            {renderDetailPanel(activePane)}
          </motion.div>
        ) : (
          <motion.div
            key="settings-index"
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={{ ...LIQUID_GLASS_SPRING, opacity: { duration: 0.18, ease: LIQUID_EASE } }}
          >
            {groupedList}
          </motion.div>
        )}
      </AnimatePresence>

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
