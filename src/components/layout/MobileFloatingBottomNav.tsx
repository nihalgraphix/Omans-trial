import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Plus, X } from 'lucide-react';
import { AnimatedCartBadge } from '../shop/AnimatedCartBadge';
import {
  LIQUID_EASE,
  LIQUID_GLASS_SPRING,
  LIQUID_THUMB_SPRING,
} from '../../utils/liquidMotion';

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
  'quick-notes': 'Notes',
  notifications: 'Notification',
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
  customization: 'Customization',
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
      {/* Subtle frosted scrim when "+" grid morph is open */}
      <AnimatePresence>
        {expanded && (
          <motion.button
            type="button"
            aria-label="Close navigation menu"
            data-testid="mobile-nav-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: LIQUID_EASE }}
            onClick={() => setExpanded(false)}
            className="md:hidden fixed inset-0 z-30 bg-black/[0.12] dark:bg-black/45 backdrop-blur-[3px]"
          />
        )}
      </AnimatePresence>

      {/* Floating liquid glass bottom dock */}
      <div className="md:hidden fixed bottom-[max(0.85rem,env(safe-area-inset-bottom,0px))] inset-x-0 z-40 px-3 flex justify-center items-end gap-2.5 pointer-events-none">
        <AnimatePresence mode="popLayout" initial={false}>
          {!expanded ? (
            /* Collapsed liquid frosted pill bar */
            <motion.nav
              key="collapsed-pill"
              aria-label="Mobile quick navigation"
              data-testid="mobile-floating-nav"
              initial={{ opacity: 0, scale: 0.9, y: 8, filter: 'blur(8px)' }}
              animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, scale: 0.92, y: 6, filter: 'blur(8px)' }}
              transition={{ ...LIQUID_GLASS_SPRING, filter: { duration: 0.22, ease: LIQUID_EASE } }}
              style={{ transformOrigin: 'right bottom' }}
              className="pointer-events-auto liquid-glass h-[56px] rounded-full px-1.5 flex items-center gap-0.5 max-w-[calc(100%-4.125rem)]"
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
                    data-cart-target={item.id === 'shop-cart' ? 'true' : undefined}
                    layout="position"
                    whileTap={{ scale: 0.9 }}
                    transition={LIQUID_THUMB_SPRING}
                    aria-label={item.label}
                    title={item.label}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleSelect(item.id)}
                    className={`relative h-[44px] rounded-full flex items-center justify-center shrink-0 transition-colors duration-200 ${
                      isActive
                        ? 'px-3.5 gap-2 text-[#111318] dark:text-white'
                        : 'w-[42px] text-[#3F4652] dark:text-[#A9B1BE] hover:text-[#111318] dark:hover:text-white'
                    }`}
                  >
                    {/* Elevated white liquid pill thumb gliding smoothly across icons */}
                    {isActive && (
                      <motion.span
                        layoutId="mobile-floating-active-thumb"
                        transition={LIQUID_THUMB_SPRING}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-full bg-white/95 dark:bg-[#2A2F3A]/95 shadow-[0_6px_16px_-4px_rgba(15,23,42,0.18),0_1px_3px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,1)] dark:shadow-[0_6px_18px_-4px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.12)] border border-black/[0.03] dark:border-white/[0.09]"
                      />
                    )}
                    <motion.span
                      animate={isActive ? { scale: 1.05 } : { scale: 1 }}
                      transition={LIQUID_THUMB_SPRING}
                      className="relative z-10 flex items-center justify-center shrink-0"
                    >
                      <Icon className="w-[19px] h-[19px]" strokeWidth={isActive ? 2.3 : 1.85} />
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
                    </motion.span>
                    {isActive && (
                      <motion.span
                        initial={{ opacity: 0, x: -4, filter: 'blur(3px)' }}
                        animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
                        exit={{ opacity: 0, x: -4 }}
                        transition={{ duration: 0.2, ease: LIQUID_EASE }}
                        className="relative z-10 text-[13px] font-semibold tracking-tight whitespace-nowrap max-w-[118px] truncate"
                      >
                        {compactLabel}
                      </motion.span>
                    )}
                  </motion.button>
                );
              })}
            </motion.nav>
          ) : (
            /* Expanded frosted 3-column grid panel with blur-morph bloom */
            <motion.nav
              key="expanded-grid"
              aria-label="More navigation tabs"
              data-testid="mobile-nav-expanded-grid"
              initial={{ opacity: 0, scale: 0.88, y: 18, filter: 'blur(10px)' }}
              animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, scale: 0.9, y: 14, filter: 'blur(8px)' }}
              transition={{ ...LIQUID_GLASS_SPRING, filter: { duration: 0.22, ease: LIQUID_EASE } }}
              style={{ transformOrigin: 'right bottom' }}
              className="pointer-events-auto liquid-glass flex-1 max-w-[308px] rounded-[28px] p-2.5 max-h-[52vh] overflow-y-auto overscroll-contain"
            >
              <div className="grid grid-cols-3 gap-2">
                {otherItems.map((item, idx) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  const compactLabel = getCompactLabel(item);
                  const badgeCount = Number(item.badge) || 0;

                  return (
                    <motion.button
                      key={item.id}
                      type="button"
                      initial={{ opacity: 0, scale: 0.88, y: 8, filter: 'blur(4px)' }}
                      animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
                      transition={{
                        ...LIQUID_GLASS_SPRING,
                        delay: Math.min(0.18, idx * 0.024),
                        filter: { duration: 0.22, ease: LIQUID_EASE },
                      }}
                      whileTap={{ scale: 0.92 }}
                      onClick={() => handleSelect(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`relative rounded-[20px] min-h-[76px] px-2 py-3 flex flex-col items-center justify-center gap-1.5 transition-colors duration-200 ${
                        isActive
                          ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-sm'
                          : 'bg-black/[0.045] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.11] text-[#17191C] dark:text-[#F1F5F9]'
                      }`}
                    >
                      <span
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 ${
                          isActive
                            ? 'bg-white/20 text-[var(--accent-foreground)]'
                            : 'bg-white/85 dark:bg-white/[0.08] text-[#1F242D] dark:text-[#E5E7EB] shadow-[0_2px_6px_rgba(15,23,42,0.06)]'
                        }`}
                      >
                        <Icon className="w-[17px] h-[17px]" strokeWidth={2} />
                      </span>
                      <span className="text-[10.5px] font-semibold leading-tight text-center truncate w-full px-0.5">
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

        {/* Circular "+" / "×" liquid morph button */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.88 }}
          animate={{ scale: expanded ? 1.02 : 1 }}
          transition={LIQUID_GLASS_SPRING}
          data-testid="mobile-nav-plus-button"
          aria-label={expanded ? 'Close more tabs' : 'More navigation tabs'}
          aria-expanded={expanded}
          title={expanded ? 'Close' : 'More tabs'}
          onClick={() => setExpanded((prev) => !prev)}
          className={`pointer-events-auto relative w-[56px] h-[56px] rounded-full shrink-0 flex items-center justify-center transition-all duration-250 self-end ${
            expanded
              ? 'liquid-glass text-[#111318] dark:text-white'
              : `bg-[var(--accent)] text-[var(--accent-foreground)] shadow-[0_12px_26px_-8px_var(--accent-ring,rgba(220,38,38,0.45)),0_4px_10px_-2px_rgba(15,23,42,0.12)] ${
                  isSecondaryActive ? 'ring-2 ring-white/90 dark:ring-white/30' : ''
                }`
          }`}
        >
          <motion.span
            animate={{ rotate: expanded ? 90 : 0, scale: expanded ? 0.96 : 1 }}
            transition={LIQUID_GLASS_SPRING}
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
