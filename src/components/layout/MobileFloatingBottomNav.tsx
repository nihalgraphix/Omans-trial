import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Plus, X } from 'lucide-react';
import { AnimatedCartBadge } from '../shop/AnimatedCartBadge';
import { LIQUID_SPRING } from '../../utils/liquidMotion';

export interface MobileNavItem {
  id: string;
  label: string;
  shortLabel?: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  badge?: number;
}

const SHORT_LABEL_MAP: Record<string, string> = {
  'shop-products': 'Catalog',
  'shop-categories': 'Categories',
  'shop-cart': 'Cart',
  'shop-dashboard': 'Dashboard',
  'shop-orders': 'Orders',
  'shop-history': 'History',
  'shop-analytics': 'Analytics',
  'shop-dues': 'Due',
  'shop-invoices': 'Invoices',
  'shop-profile': 'Profile',
  notifications: 'Alerts',
  messages: 'Messages',
  overview: 'Overview',
  'online-business': 'Online',
  'offline-business': 'Offline',
  'combined-business': 'Combined',
  orders: 'Orders',
  products: 'Products',
  'product-codes': 'Codes',
  categories: 'Categories',
  inventory: 'Inventory',
  shops: 'Shops',
  routes: 'Routes',
  payments: 'Payments',
  expenses: 'Expenses',
  'financial-reports': 'Reports',
  invoices: 'Invoices',
  'pdf-reports': 'PDFs',
  customization: 'Theme',
  'admin-profile': 'Profile',
  'system-settings': 'Settings',
  'activity-logs': 'Logs',
  'backup-export': 'Backup',
};

function getCompactLabel(item: MobileNavItem): string {
  if (item.shortLabel) return item.shortLabel;
  if (SHORT_LABEL_MAP[item.id]) return SHORT_LABEL_MAP[item.id];
  const firstWord = item.label.trim().split(/[\s/&]+/)[0];
  return firstWord || item.label;
}

export function MobileFloatingBottomNav({
  primaryItems,
  otherItems,
  activeTab,
  cartSignature,
  onNavigate,
}: {
  primaryItems: MobileNavItem[];
  otherItems: MobileNavItem[];
  activeTab: string;
  cartSignature: string;
  onNavigate: (tabId: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  const secondaryBadgeTotal = useMemo(
    () => otherItems.reduce((sum, item) => sum + (Number(item.badge) || 0), 0),
    [otherItems]
  );

  const isSecondaryActive = useMemo(
    () => otherItems.some((item) => item.id === activeTab),
    [otherItems, activeTab]
  );

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExpanded(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  const handleSelect = (tabId: string) => {
    setExpanded(false);
    onNavigate(tabId);
  };

  return (
    <>
      {/* Subtle scrim when "+" grid popover is open */}
      <AnimatePresence>
        {expanded && (
          <motion.button
            type="button"
            aria-label="Close navigation menu"
            data-testid="mobile-nav-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setExpanded(false)}
            className="md:hidden fixed inset-0 z-30 bg-black/[0.14] dark:bg-black/45 backdrop-blur-[2px]"
          />
        )}
      </AnimatePresence>

      {/* Floating bottom dock container */}
      <div className="md:hidden fixed bottom-[max(0.85rem,env(safe-area-inset-bottom,0px))] inset-x-0 z-40 px-3 flex justify-center items-end gap-2.5 pointer-events-none">
        <AnimatePresence mode="wait" initial={false}>
          {!expanded ? (
            /* Collapsed floating pill bar matching reference image 1 */
            <motion.nav
              key="collapsed-pill"
              aria-label="Mobile quick navigation"
              data-testid="mobile-floating-nav"
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.95 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto h-[56px] rounded-full px-1.5 flex items-center gap-0.5 bg-white/86 dark:bg-[#191B20]/86 backdrop-blur-xl border border-white/85 dark:border-white/10 shadow-[0_14px_34px_-10px_rgba(15,23,42,0.18),0_4px_12px_-4px_rgba(15,23,42,0.06)] dark:shadow-[0_16px_38px_-10px_rgba(0,0,0,0.65)] max-w-[calc(100%-4.125rem)]"
            >
              {primaryItems.map((item) => {
                const Icon = item.icon;
                const isActive =
                  activeTab === item.id ||
                  (activeTab === 'shop-product-detail' && item.id === 'shop-products');
                const compactLabel = getCompactLabel(item);
                const badgeCount = Number(item.badge) || 0;

                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    layout
                    whileTap={{ scale: 0.94 }}
                    transition={LIQUID_SPRING}
                    aria-label={item.label}
                    title={item.label}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleSelect(item.id)}
                    className={`relative h-[44px] rounded-full flex items-center justify-center transition-colors duration-200 shrink-0 ${
                      isActive
                        ? 'px-3.5 gap-2 text-[#111318] dark:text-white'
                        : 'w-[42px] text-[#222730] dark:text-[#C8CDD6] hover:bg-black/[0.04] dark:hover:bg-white/[0.07]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="mobile-floating-active-pill"
                        transition={LIQUID_SPRING}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-full bg-black/[0.065] dark:bg-white/[0.13]"
                      />
                    )}
                    <span className="relative z-10 flex items-center justify-center shrink-0">
                      <Icon className="w-[19px] h-[19px]" strokeWidth={isActive ? 2.35 : 1.9} />
                      {item.id === 'shop-cart' ? (
                        <AnimatedCartBadge
                          count={badgeCount}
                          signature={cartSignature}
                          wrapperClassName="absolute -top-1.5 -right-2 pointer-events-none"
                          badgeClassName="min-w-[15px] h-[15px] px-1 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-[9px] font-mono-num font-semibold flex items-center justify-center shadow-xs"
                        />
                      ) : (
                        badgeCount > 0 && (
                          <span className="absolute -top-1.5 -right-2 min-w-[15px] h-[15px] px-1 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-[9px] font-mono-num font-semibold flex items-center justify-center shadow-xs">
                            {badgeCount}
                          </span>
                        )
                      )}
                    </span>
                    {isActive && (
                      <span className="relative z-10 text-[13px] font-semibold tracking-tight whitespace-nowrap max-w-[82px] truncate">
                        {compactLabel}
                      </span>
                    )}
                  </motion.button>
                );
              })}
            </motion.nav>
          ) : (
            /* Expanded frosted 3-column grid panel matching reference image 2 */
            <motion.nav
              key="expanded-grid"
              aria-label="More navigation tabs"
              data-testid="mobile-nav-expanded-grid"
              initial={{ opacity: 0, y: 18, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 14, scale: 0.94 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto flex-1 max-w-[308px] rounded-[28px] p-2.5 bg-white/88 dark:bg-[#191B20]/90 backdrop-blur-xl border border-white/85 dark:border-white/10 shadow-[0_22px_52px_-14px_rgba(15,23,42,0.24),0_6px_16px_-6px_rgba(15,23,42,0.08)] dark:shadow-[0_22px_52px_-12px_rgba(0,0,0,0.72)] max-h-[52vh] overflow-y-auto overscroll-contain"
            >
              <div className="grid grid-cols-3 gap-2">
                {otherItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  const compactLabel = getCompactLabel(item);
                  const badgeCount = Number(item.badge) || 0;

                  return (
                    <motion.button
                      key={item.id}
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      onClick={() => handleSelect(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`relative rounded-[20px] min-h-[76px] px-2 py-3 flex flex-col items-center justify-center gap-1.5 transition-colors ${
                        isActive
                          ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-sm'
                          : 'bg-black/[0.045] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.11] text-[#17191C] dark:text-[#F1F5F9]'
                      }`}
                    >
                      <span
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          isActive
                            ? 'bg-white/20 text-[var(--accent-foreground)]'
                            : 'bg-white/80 dark:bg-white/[0.08] text-[#1F242D] dark:text-[#E5E7EB] shadow-[0_1px_4px_rgba(15,23,42,0.06)]'
                        }`}
                      >
                        <Icon className="w-[17px] h-[17px]" strokeWidth={2} />
                      </span>
                      <span className="text-[11.5px] font-semibold leading-tight text-center truncate w-full">
                        {compactLabel}
                      </span>
                      {badgeCount > 0 && (
                        <span
                          className={`absolute top-1.5 right-1.5 min-w-[16px] h-[16px] px-1 rounded-full text-[9px] font-mono-num font-bold flex items-center justify-center ${
                            isActive
                              ? 'bg-white text-[var(--accent)]'
                              : 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                          }`}
                        >
                          {badgeCount > 99 ? '99+' : badgeCount}
                        </span>
                      )}
                    </motion.button>
                  );
                })}
              </div>
            </motion.nav>
          )}
        </AnimatePresence>

        {/* Right circular "+" / "×" toggle button */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          transition={LIQUID_SPRING}
          data-testid="mobile-nav-plus-button"
          aria-label={expanded ? 'Close more tabs' : 'More navigation tabs'}
          aria-expanded={expanded}
          title={expanded ? 'Close' : 'More tabs'}
          onClick={() => setExpanded((prev) => !prev)}
          className={`pointer-events-auto relative w-[56px] h-[56px] rounded-full shrink-0 flex items-center justify-center transition-colors duration-200 self-end ${
            expanded
              ? 'bg-white/92 dark:bg-[#252932]/92 backdrop-blur-xl border border-white/85 dark:border-white/12 text-[#111318] dark:text-white shadow-[0_12px_28px_-8px_rgba(15,23,42,0.22)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.65)]'
              : `bg-[var(--accent)] text-[var(--accent-foreground)] shadow-[0_12px_26px_-8px_var(--accent-ring,rgba(220,38,38,0.45)),0_4px_10px_-2px_rgba(15,23,42,0.12)] ${
                  isSecondaryActive ? 'ring-2 ring-white/90 dark:ring-white/30' : ''
                }`
          }`}
        >
          <motion.span
            animate={{ rotate: expanded ? 90 : 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="flex items-center justify-center"
          >
            {expanded ? (
              <X className="w-[22px] h-[22px]" strokeWidth={2.2} />
            ) : (
              <Plus className="w-[24px] h-[24px]" strokeWidth={2.2} />
            )}
          </motion.span>
          {!expanded && secondaryBadgeTotal > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#111318] dark:bg-white text-white dark:text-[#111318] text-[10px] font-mono-num font-bold flex items-center justify-center border-2 border-white dark:border-[#191B20]"
            >
              {secondaryBadgeTotal > 99 ? '99+' : secondaryBadgeTotal}
            </span>
          )}
        </motion.button>
      </div>
    </>
  );
}
