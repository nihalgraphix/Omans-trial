import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  Banknote,
  BarChart3,
  Bell,
  Boxes,
  ChevronLeft,
  Clock,
  Database,
  FileBarChart2,
  FileText,
  FolderKanban,
  Globe,
  Layers,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Package,
  Palette,
  QrCode,
  Receipt,
  Route,
  Search,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Sliders,
  Store,
  Sun,
  User,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { AppProvider, useApp } from './contexts/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MapsProviderWrapper } from './components/maps/GoogleMapsWidgets';
import { NotificationPopover } from './components/notifications/NotificationPopover';
import {
  LiquidBackToTop,
  LiquidScrollProgress,
  LiquidSmoothScroll,
} from './components/ui/LiquidSmoothScroll';
import { buildCartQuantitySignature, LIQUID_EASE, LIQUID_SPRING, PAGE_TRANSITION } from './utils/liquidMotion';
import { AnimatedCartBadge } from './components/shop/AnimatedCartBadge';
import { EmailVerificationScreen, SignInScreen, ShopProfileSetupScreen } from './pages/auth/AuthScreens';
import {
  AdminOverview,
  CombinedBusinessView,
  OfflineBusinessView,
  OnlineBusinessView,
} from './pages/admin/AdminOverviewAndBusiness';
import {
  AdminCategoriesView,
  AdminInventoryView,
  AdminOrdersView,
  AdminProductsView,
} from './pages/admin/AdminOrdersAndCatalog';
import { AdminProductCodesView } from './components/admin/AdminProductCodesView';
import { PWAInstallButton } from './components/pwa/PWAInstallButton';
import { OfflineIndicator } from './components/pwa/OfflineIndicator';
import {
  AdminDeliveryRoutesView,
  AdminShopsView,
} from './pages/admin/AdminShopsFleetSuppliers';
import {
  ActivityLogsView,
  AdminExpensesView,
  AdminFinancialReportsView,
  AdminInvoicesView,
  AdminPaymentsView,
  AdminPdfReportsView,
  AdminProfileView,
  BackupExportView,
  SystemSettingsView,
  WebsiteCustomizationView,
} from './pages/admin/AdminFinanceDocsSettings';
import type { UnifiedFinanceTab } from './utils/unifiedPaymentsLedger';
import {
  ShopCartView,
  ShopCatalogView,
  ShopCategoriesView,
  ShopDashboardView,
  ShopOrdersView,
} from './pages/shop/ShopWorkspace';
import {
  ShopAnalyticsView,
  ShopDuesView,
  ShopInvoicesView,
  ShopProfileView,
} from './pages/shop/ShopAnalyticsLedgerInvoices';
import { ProductDetailView } from './pages/shop/ProductDetailView';
import { MessagesView, NotificationsView } from './pages/shared/ChatAndNotifications';
import { ShopAccountGate } from './components/shop/ShopAccountGate';
import { ProfilePopover } from './components/profile/ProfilePopover';
import type { ProfileTab } from './components/profile/UserProfileHub';
import { BrandLogo, Modal, UserAvatar } from './components/ui/Primitives';
import { AdminLowStockAlertModal } from './components/admin/AdminLowStockAlertModal';
import { ACCENT_THEME_PRESETS, normalizeHexColor } from './utils/themeColor';
import { resolveBrandLogoUrl } from './utils/brandLogo';
import { readLastSessionRole } from './utils/publicCatalogCache';
import { readUserDataSnapshot, updateUserSnapshotTab } from './utils/userPersistence';
import {
  extractGooglePhotoUrl,
  getUserInitials,
  readCachedGooglePhotoUrl,
  resolveEffectiveAvatarUrl,
} from './utils/profileUtils';
import { auth } from './firebase/config';

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface NavGroup {
  group: string;
  items: NavItem[];
}

const SHOP_ALLOWED_TABS = new Set<string>([
  'shop-dashboard',
  'shop-products',
  'shop-product-detail',
  'shop-categories',
  'shop-cart',
  'shop-orders',
  'shop-history',
  'shop-analytics',
  'shop-dues',
  'shop-invoices',
  'shop-profile',
  'messages',
  'notifications',
]);

function MapsQuotaBanner() {
  const [errorReason, setErrorReason] = useState<'billing' | 'quota' | 'auth' | null>(null);

  useEffect(() => {
    const win = window as unknown as { __gmpRuntimeErrorReason?: 'billing' | 'quota' | 'auth' };
    if (win.__gmpRuntimeErrorReason) {
      setErrorReason(win.__gmpRuntimeErrorReason);
    }
    const handleMapsError = (ev: Event) => {
      const custom = ev as CustomEvent<{ reason?: 'billing' | 'quota' | 'auth' }>;
      setErrorReason(custom.detail?.reason || 'auth');
    };
    const handleQuotaFallback = (ev: Event) => {
      const custom = ev as CustomEvent<{ reason?: 'billing' | 'quota' | 'auth' }>;
      setErrorReason((prev) => custom.detail?.reason || prev || 'quota');
    };
    window.addEventListener('gmp-maps-error', handleMapsError);
    window.addEventListener('gmp-quota-exceeded', handleQuotaFallback);
    return () => {
      window.removeEventListener('gmp-maps-error', handleMapsError);
      window.removeEventListener('gmp-quota-exceeded', handleQuotaFallback);
    };
  }, []);

  if (!errorReason) return null;

  return (
    <div
      role="alert"
      className="sticky top-0 z-50 w-full bg-amber-50 dark:bg-amber-950/90 border-b border-amber-300 dark:border-amber-800 px-4 py-2.5 text-xs text-amber-950 dark:text-amber-100 flex items-center justify-between gap-3"
    >
      <div className="flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
        <span>
          {errorReason === 'billing' ? (
            <>
              Interactive Google Maps tiles require an active Cloud billing account. Enable billing on your{' '}
              <a
                href="https://console.cloud.google.com/project/_/billing/enable"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold"
              >
                Google Cloud Project
              </a>
              , or continue using GPS, manual coordinates, and direct Google Maps links below.
            </>
          ) : errorReason === 'quota' ? (
            <>
              Google Maps API request quota was reached. You can continue using GPS, manual coordinates, and direct Google Maps links below.
            </>
          ) : (
            <>
              Unable to load Google Maps services right now. Check that Maps JavaScript API, Places API (New), and Routes API are enabled on your Google Cloud project and that HTTP referrer restrictions allow this domain.
            </>
          )}
        </span>
      </div>
      <button
        type="button"
        onClick={() => setErrorReason(null)}
        aria-label="Dismiss maps service notice"
        className="p-1 rounded-lg hover:bg-amber-200/50 dark:hover:bg-amber-900/50"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

function AppShell() {
  const {
    authReady,
    isSignedIn,
    pendingVerificationEmail,
    currentUser,
    isSuperAdmin,
    theme,
    toggleTheme,
    settings,
    orders,
    products,
    users,
    notifications,
    conversations,
    cart,
    updateSiteSettings,
    downloadFullBackupJson,
    logout,
  } = useApp();

  const [selectedProductId, setSelectedProductId] = useState<string | null>(() => {
    const param = new URLSearchParams(window.location.search).get('product');
    return param ? param.trim() : null;
  });
  const [activeTab, setActiveTab] = useState<string>(() =>
    new URLSearchParams(window.location.search).get('product') ? 'shop-product-detail' : 'shop-products'
  );
  const [showAuthScreen, setShowAuthScreen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [accentMenuOpen, setAccentMenuOpen] = useState(false);
  const [customAccentDraft, setCustomAccentDraft] = useState(() =>
    normalizeHexColor(settings.accentColor)
  );
  const [applyingHeaderAccent, setApplyingHeaderAccent] = useState(false);
  const [sidebarFilter, setSidebarFilter] = useState('');

  useEffect(() => {
    setCustomAccentDraft(normalizeHexColor(settings.accentColor));
  }, [settings.accentColor, accentMenuOpen]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [ledgerShopFocus, setLedgerShopFocus] = useState<string | null>(null);
  const [paymentsTabFocus, setPaymentsTabFocus] = useState<UnifiedFinanceTab | null>(null);
  const [chatShopFocus, setChatShopFocus] = useState<string | null>(null);
  const [catalogCategoryFocus, setCatalogCategoryFocus] = useState<string | null>(null);
  const [profileTabFocus, setProfileTabFocus] = useState<{ tab: ProfileTab; key: number }>({
    tab: 'overview',
    key: 0,
  });
  const lastNonMessagesTabRef = useRef<string>(isSuperAdmin ? 'overview' : 'shop-products');

  useEffect(() => {
    lastNonMessagesTabRef.current = isSuperAdmin ? 'overview' : 'shop-products';
  }, [isSuperAdmin]);

  // Sync browser back/forward button with ?product= deep-link
  useEffect(() => {
    const onPopState = () => {
      const pid = new URLSearchParams(window.location.search).get('product');
      if (pid && !isSuperAdmin) {
        setSelectedProductId(pid.trim());
        setActiveTab('shop-product-detail');
      } else if (!isSuperAdmin) {
        setSelectedProductId(null);
        setActiveTab((prev) => (prev === 'shop-product-detail' ? 'shop-products' : prev));
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isSuperAdmin]);

  const lastRestoredUidRef = useRef<string | null>(null);

  // Restore signed-in user's last active workspace tab across sign-out -> sign-in
  useEffect(() => {
    if (!isSignedIn || !currentUser?.uid) {
      lastRestoredUidRef.current = null;
      return;
    }
    if (lastRestoredUidRef.current === currentUser.uid) {
      return;
    }
    lastRestoredUidRef.current = currentUser.uid;
    if (new URLSearchParams(window.location.search).get('product')) {
      return;
    }
    const snap = readUserDataSnapshot(currentUser.uid);
    const savedTab = snap?.lastActiveTab;
    if (!savedTab || savedTab === 'shop-product-detail') return;
    if (isSuperAdmin && !savedTab.startsWith('shop-')) {
      setActiveTab(savedTab);
    } else if (!isSuperAdmin && SHOP_ALLOWED_TABS.has(savedTab)) {
      setActiveTab(savedTab);
    }
  }, [isSignedIn, currentUser?.uid, isSuperAdmin]);

  // Persist current signed-in user's active tab until sign-out -> re-sign-in or full web reset
  useEffect(() => {
    if (!isSignedIn || !currentUser?.uid) return;
    if (lastRestoredUidRef.current !== currentUser.uid) return;
    if (activeTab === 'shop-product-detail') return;
    if (isSuperAdmin && activeTab.startsWith('shop-')) return;
    if (!isSuperAdmin && !SHOP_ALLOWED_TABS.has(activeTab)) return;
    updateUserSnapshotTab(currentUser.uid, activeTab);
  }, [isSignedIn, currentUser?.uid, isSuperAdmin, activeTab]);

  // Strict role-based route enforcement & smooth guest-to-signed-in handoff
  useEffect(() => {
    if (!isSignedIn) {
      if (!SHOP_ALLOWED_TABS.has(activeTab)) {
        setActiveTab('shop-products');
      }
      return;
    }
    setShowAuthScreen(false);
    if (isSuperAdmin && activeTab.startsWith('shop-')) {
      setActiveTab('overview');
    } else if (!isSuperAdmin && !SHOP_ALLOWED_TABS.has(activeTab)) {
      setActiveTab('shop-products');
    }
  }, [isSuperAdmin, isSignedIn, activeTab]);

  // Listen for Service Worker notification clicks to route into the target section
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const payload = event.data as {
        type?: string;
        tab?: string | null;
        chatShopId?: string | null;
      } | null;
      if (!payload || payload.type !== 'NOTIFICATION_CLICK') return;
      if (payload.chatShopId) {
        setChatShopFocus(payload.chatShopId);
      }
      if (payload.tab) {
        const mappedTab =
          payload.tab === 'shop-ledger'
            ? 'shop-dues'
            : payload.tab === 'ledgers'
            ? 'payments'
            : payload.tab === 'intelligence'
            ? 'overview'
            : payload.tab;
        if (isSuperAdmin || SHOP_ALLOWED_TABS.has(mappedTab)) {
          setActiveTab(mappedTab);
        }
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
  }, [isSuperAdmin]);

  // Global Cmd+K shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const unreadNotifs = useMemo(
    () => notifications.filter((n) => !n.read && !n.archived).length,
    [notifications]
  );

  const unreadMessages = useMemo(
    () =>
      conversations.reduce(
        (sum, c) => sum + (isSuperAdmin ? c.unreadByAdmin : c.unreadByShop),
        0
      ),
    [conversations, isSuperAdmin]
  );

  const pendingOrdersCount = useMemo(
    () => orders.filter((o) => o.status === 'Pending' || o.status === 'Amendment Requested').length,
    [orders]
  );

  const cartCount = useMemo(() => cart.reduce((s, i) => s + i.quantity, 0), [cart]);
  const cartSignature = useMemo(() => buildCartQuantitySignature(cart), [cart]);

  const adminNavGroups: NavGroup[] = useMemo(
    () => [
      {
        group: 'MAIN',
        items: [
          { id: 'overview', label: 'Overview', icon: LayoutDashboard },
          { id: 'online-business', label: 'Online Business', icon: Globe },
          { id: 'offline-business', label: 'Offline Business', icon: Store },
          { id: 'combined-business', label: 'Combined Business', icon: Layers },
        ],
      },
      {
        group: 'MANAGEMENT',
        items: [
          { id: 'orders', label: 'Orders', icon: ShoppingBag, badge: pendingOrdersCount },
          { id: 'products', label: 'Products', icon: Package },
          { id: 'product-codes', label: 'Product Codes', icon: QrCode },
          { id: 'categories', label: 'Categories', icon: FolderKanban },
          { id: 'inventory', label: 'Inventory', icon: Boxes },
          { id: 'shops', label: 'Shops / Customers', icon: Store },
          { id: 'routes', label: 'Delivery & Routes', icon: Route },
        ],
      },
      {
        group: 'FINANCE',
        items: [
          { id: 'payments', label: 'Payments & Collections', icon: Banknote },
          { id: 'expenses', label: 'Expenses', icon: Wallet },
          { id: 'financial-reports', label: 'Financial Reports', icon: BarChart3 },
        ],
      },
      {
        group: 'COMMUNICATION',
        items: [
          { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadNotifs },
          { id: 'messages', label: 'Messages', icon: MessageSquare, badge: unreadMessages },
        ],
      },
      {
        group: 'DOCUMENTS',
        items: [
          { id: 'invoices', label: 'Invoices', icon: Receipt },
          { id: 'pdf-reports', label: 'PDF Reports', icon: FileBarChart2 },
        ],
      },
      {
        group: 'SETTINGS',
        items: [
          { id: 'customization', label: 'Website Customization', icon: Palette },
          { id: 'admin-profile', label: 'Admin Profile', icon: Shield },
          { id: 'system-settings', label: 'System Settings', icon: Sliders },
          { id: 'activity-logs', label: 'Activity Logs', icon: Activity },
          { id: 'backup-export', label: 'Backup & Export', icon: Database },
        ],
      },
    ],
    [pendingOrdersCount, unreadNotifs, unreadMessages]
  );

  const shopNavGroups: NavGroup[] = useMemo(
    () => [
      {
        group: 'FOODS & BEVERAGES',
        items: [
          { id: 'shop-products', label: 'Products', icon: Package },
          { id: 'shop-categories', label: 'Categories', icon: FolderKanban },
          { id: 'shop-cart', label: 'Shopping Cart', icon: ShoppingCart, badge: cartCount },
          { id: 'shop-dashboard', label: 'Dashboard', icon: LayoutDashboard },
        ],
      },
      {
        group: 'ORDERS & FINANCE',
        items: [
          { id: 'shop-orders', label: 'My Orders', icon: ShoppingBag },
          { id: 'shop-history', label: 'Order History', icon: Clock },
          { id: 'shop-analytics', label: 'Analytics', icon: BarChart3 },
          { id: 'shop-dues', label: 'Due', icon: Wallet },
          { id: 'shop-invoices', label: 'Invoices', icon: FileText },
        ],
      },
      {
        group: 'ACCOUNT',
        items: [
          { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadNotifs },
          { id: 'messages', label: 'Messages', icon: MessageSquare, badge: unreadMessages },
          { id: 'shop-profile', label: 'My Profile', icon: User },
        ],
      },
    ],
    [cartCount, unreadNotifs, unreadMessages]
  );

  const navGroups = isSuperAdmin ? adminNavGroups : shopNavGroups;

  const filteredNavGroups = useMemo(() => {
    const q = sidebarFilter.trim().toLowerCase();
    if (!q) return navGroups;
    return navGroups
      .map((g) => ({
        ...g,
        items: g.items.filter((i) => i.label.toLowerCase().includes(q)),
      }))
      .filter((g) => g.items.length > 0);
  }, [navGroups, sidebarFilter]);

  const activeNavLabel = useMemo(() => {
    if (activeTab === 'shop-product-detail') {
      const prod = products.find((p) => p.id === selectedProductId);
      return prod ? prod.name : 'Product Details';
    }
    for (const g of navGroups) {
      const found = g.items.find((i) => i.id === activeTab);
      if (found) return found.label;
    }
    return isSuperAdmin ? 'Overview' : 'Products';
  }, [navGroups, activeTab, isSuperAdmin, products, selectedProductId]);

  const quickActions = useMemo(() => {
    const base = isSuperAdmin
      ? [
          {
            id: 'qa-orders',
            label: 'Manage Incoming Shop Orders & Pipeline',
            keywords: 'orders approve bulk pipeline dispatch',
            run: () => handleNavigate('orders'),
          },
          {
            id: 'qa-offline',
            label: 'Record Offline Counter Sale',
            keywords: 'offline pos cash counter sale',
            run: () => handleNavigate('offline-business'),
          },
          {
            id: 'qa-payments',
            label: 'Open Payments & Collections',
            keywords: 'payments collections due cash receipts',
            run: () => handleNavigate('payments'),
          },
          {
            id: 'qa-backup',
            label: 'Download Full JSON Backup',
            keywords: 'backup export json snapshot',
            run: () => {
              void downloadFullBackupJson('manual');
            },
          },
        ]
      : [
          {
            id: 'qa-shop-catalog',
            label: 'Browse Wholesale Catalog',
            keywords: 'catalog products browse',
            run: () => handleNavigate('shop-products'),
          },
          {
            id: 'qa-shop-cart',
            label: 'Open Shopping Cart & Saved Templates',
            keywords: 'cart checkout templates reorder',
            run: () => handleNavigate('shop-cart'),
          },
          {
            id: 'qa-shop-dues',
            label: 'View Pending Payment Dues',
            keywords: 'due payment pending balance credit',
            run: () => handleNavigate('shop-dues'),
          },
        ];

    return [
      ...base,
      {
        id: 'qa-theme',
        label: `Switch to ${theme === 'light' ? 'Dark' : 'Light'} Mode`,
        keywords: 'theme dark light appearance mode',
        run: () => toggleTheme(),
      },
    ];
  }, [isSuperAdmin, theme, toggleTheme, downloadFullBackupJson]);

  // Global search results
  const searchResults = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    const actions = quickActions.filter(
      (a) => !q || a.label.toLowerCase().includes(q) || a.keywords.includes(q)
    );
    const pages = navGroups.flatMap((g) => g.items).filter((i) => !q || i.label.toLowerCase().includes(q));
    const matchedOrders = q
      ? orders.filter((o) => o.orderNumber.toLowerCase().includes(q) || o.shopName.toLowerCase().includes(q)).slice(0, 5)
      : [];
    const matchedProducts = q
      ? products.filter((p) => !p.archived && (p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))).slice(0, 5)
      : [];
    const matchedShops =
      q && isSuperAdmin
        ? users
            .filter(
              (u) =>
                u.role !== 'super_admin' &&
                ((u.shopName || '').toLowerCase().includes(q) ||
                  u.fullName.toLowerCase().includes(q) ||
                  u.email.toLowerCase().includes(q))
            )
            .slice(0, 5)
        : [];
    return { actions, pages: pages.slice(0, 8), matchedOrders, matchedProducts, matchedShops };
  }, [globalQuery, quickActions, navGroups, orders, products, users, isSuperAdmin]);

  useEffect(() => {
    const logo = resolveBrandLogoUrl(settings.logoUrl);
    if (!logo) return;
    let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = logo;
  }, [settings.logoUrl]);

  const expectingAdminSession = !authReady && readLastSessionRole() === 'super_admin';

  if (expectingAdminSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] dark:bg-[#101114] p-6">
        <div className="card-shell px-9 py-8 text-center space-y-4 min-w-[240px]">
          <div className="flex justify-center">
            <BrandLogo src={settings.logoUrl} brandName={settings.brandName} size="xl" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold tracking-tight text-[#17191C] dark:text-[#F5F5F5]">
              Loading {settings.brandName}...
            </p>
            {settings.tagline && (
              <p className="text-xs text-[#858B95] dark:text-[#A1A5AE]">{settings.tagline}</p>
            )}
          </div>
          <div className="w-5 h-5 rounded-full border-2 border-[var(--accent)] border-t-transparent animate-spin mx-auto" />
        </div>
      </div>
    );
  }

  if (pendingVerificationEmail && !isSignedIn) {
    return <EmailVerificationScreen />;
  }

  if (!isSignedIn && showAuthScreen) {
    return <SignInScreen onBackToShop={() => setShowAuthScreen(false)} />;
  }

  if (isSignedIn && !isSuperAdmin && !currentUser?.profileComplete) {
    return <ShopProfileSetupScreen />;
  }

  if (
    !isSuperAdmin &&
    currentUser &&
    (currentUser.accountStatus === 'suspended' || currentUser.accountStatus === 'deactivated')
  ) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] dark:bg-[#101114] p-6">
        <div className="card-shell max-w-md w-full p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
            <Shield className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-semibold">
            Shop Account {currentUser.accountStatus === 'suspended' ? 'Suspended' : 'Deactivated'}
          </h1>
          <p className="text-sm text-[#858B95]">
            Your wholesale shop account ({currentUser.shopName || currentUser.email}) is currently{' '}
            {currentUser.accountStatus}. Please contact {settings.brandName} administration at{' '}
            {settings.contactEmail || settings.contactPhone} to restore access.
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full py-2.5 rounded-xl bg-[#17191C] text-white dark:bg-[#F5F5F5] dark:text-[#101114] text-sm font-semibold shadow-sm"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  const syncProductUrlParam = (productId: string | null) => {
    try {
      const url = new URL(window.location.href);
      if (productId) {
        url.searchParams.set('product', productId);
        window.history.pushState({ productId }, '', url.toString());
      } else if (url.searchParams.has('product')) {
        url.searchParams.delete('product');
        window.history.pushState({}, '', url.toString());
      }
    } catch {
      // Ignore history API restrictions in sandboxed environments
    }
  };

  const handleOpenProduct = (productId: string) => {
    setSelectedProductId(productId);
    setActiveTab('shop-product-detail');
    setMobileNavOpen(false);
    syncProductUrlParam(productId);
  };

  const handleNavigate = (tab: string, opts?: { profileTab?: ProfileTab }) => {
    if (tab === 'shop-profile' || tab === 'admin-profile') {
      const targetTab = opts?.profileTab ?? 'overview';
      setProfileTabFocus((prev) => ({ tab: targetTab, key: prev.key + 1 }));
    }
    if (!isSuperAdmin && !SHOP_ALLOWED_TABS.has(tab)) {
      lastNonMessagesTabRef.current = 'shop-products';
      setActiveTab('shop-products');
      setSelectedProductId(null);
      syncProductUrlParam(null);
      setMobileNavOpen(false);
      return;
    }
    if (tab !== 'shop-product-detail') {
      setSelectedProductId(null);
      syncProductUrlParam(null);
    }
    if (tab === 'ledgers' || tab === 'payments') {
      lastNonMessagesTabRef.current = 'payments';
      setPaymentsTabFocus('collections');
      setLedgerShopFocus(null);
      setActiveTab('payments');
      setMobileNavOpen(false);
      return;
    }
    if (tab === 'shop-ledger') {
      lastNonMessagesTabRef.current = 'shop-dues';
      setActiveTab('shop-dues');
      setMobileNavOpen(false);
      return;
    }
    if (tab === 'intelligence') {
      lastNonMessagesTabRef.current = 'overview';
      setActiveTab('overview');
      setMobileNavOpen(false);
      return;
    }
    if (tab !== 'messages' && tab !== 'notifications') {
      lastNonMessagesTabRef.current = tab;
    }
    setActiveTab(tab);
    setMobileNavOpen(false);
  };

  const renderContent = () => {
    // Public storefront views work seamlessly for both guests and signed-in shops
    if (!isSuperAdmin) {
      if (activeTab === 'shop-products') {
        return (
          <ShopCatalogView
            initialCategoryId={catalogCategoryFocus}
            onOpenCart={() => handleNavigate('shop-cart')}
            onOpenCategories={() => handleNavigate('shop-categories')}
            onSelectProduct={handleOpenProduct}
            onRequireSignIn={() => setShowAuthScreen(true)}
          />
        );
      }
      if (activeTab === 'shop-product-detail') {
        return (
          <ProductDetailView
            productId={selectedProductId}
            onBackToCatalog={() => handleNavigate('shop-products')}
            onSelectCategory={(cid) => {
              setCatalogCategoryFocus(cid);
              handleNavigate('shop-products');
            }}
            onSelectProduct={handleOpenProduct}
            onOpenCart={() => handleNavigate('shop-cart')}
          />
        );
      }
      if (activeTab === 'shop-categories') {
        return (
          <ShopCategoriesView
            onSelectCategory={(cid) => {
              setCatalogCategoryFocus(cid);
              handleNavigate('shop-products');
            }}
          />
        );
      }
      if (activeTab === 'shop-cart') {
        return (
          <ShopCartView
            onOrderPlaced={() => handleNavigate('shop-orders')}
            onRequireSignIn={() => setShowAuthScreen(true)}
          />
        );
      }
      if (!isSignedIn) {
        return (
          <ShopAccountGate
            tabId={activeTab}
            brandName={settings.brandName}
            onSignIn={() => setShowAuthScreen(true)}
            onBackToCatalog={() => handleNavigate('shop-products')}
          />
        );
      }
    }

    const openShopPaymentsInHub = (sid: string) => {
      setLedgerShopFocus(sid);
      setPaymentsTabFocus('collections');
      handleNavigate('payments');
    };

    if (activeTab === 'messages') {
      return (
        <MessagesView
          initialShopId={chatShopFocus}
          onBack={() => handleNavigate(lastNonMessagesTabRef.current)}
          onNavigate={handleNavigate}
          onOpenLedger={openShopPaymentsInHub}
        />
      );
    }
    if (activeTab === 'notifications') {
      return (
        <NotificationsView
          onNavigate={handleNavigate}
          onOpenChat={(shopId) => {
            setChatShopFocus(shopId);
            handleNavigate('messages');
          }}
        />
      );
    }

    if (isSuperAdmin) {
      switch (activeTab) {
        case 'overview':
          return <AdminOverview onNavigate={handleNavigate} />;
        case 'online-business':
          return <OnlineBusinessView onNavigate={handleNavigate} />;
        case 'offline-business':
          return <OfflineBusinessView />;
        case 'combined-business':
          return <CombinedBusinessView />;
        case 'orders':
          return <AdminOrdersView />;
        case 'products':
          return <AdminProductsView />;
        case 'product-codes':
          return <AdminProductCodesView onNavigate={handleNavigate} />;
        case 'categories':
          return <AdminCategoriesView />;
        case 'inventory':
          return <AdminInventoryView />;
        case 'shops':
          return (
            <AdminShopsView
              onOpenChat={(sid) => {
                setChatShopFocus(sid);
                handleNavigate('messages');
              }}
              onOpenLedger={openShopPaymentsInHub}
            />
          );
        case 'routes':
          return <AdminDeliveryRoutesView />;
        case 'payments':
          return (
            <AdminPaymentsView
              initialTab={paymentsTabFocus}
              initialShopId={ledgerShopFocus}
            />
          );
        case 'expenses':
          return <AdminExpensesView />;
        case 'financial-reports':
          return <AdminFinancialReportsView />;
        case 'invoices':
          return <AdminInvoicesView />;
        case 'pdf-reports':
          return <AdminPdfReportsView />;
        case 'customization':
          return <WebsiteCustomizationView />;
        case 'admin-profile':
          return (
            <AdminProfileView
              onNavigate={handleNavigate}
              initialTab={profileTabFocus.tab}
              initialTabKey={profileTabFocus.key}
            />
          );
        case 'system-settings':
          return <SystemSettingsView onNavigate={handleNavigate} />;
        case 'activity-logs':
          return <ActivityLogsView />;
        case 'backup-export':
          return <BackupExportView />;
        default:
          return <AdminOverview onNavigate={handleNavigate} />;
      }
    }

    switch (activeTab) {
      case 'shop-dashboard':
        return <ShopDashboardView onNavigate={handleNavigate} />;
      case 'shop-products':
        return (
          <ShopCatalogView
            initialCategoryId={catalogCategoryFocus}
            onOpenCart={() => handleNavigate('shop-cart')}
            onSelectProduct={handleOpenProduct}
          />
        );
      case 'shop-categories':
        return (
          <ShopCategoriesView
            onSelectCategory={(cid) => {
              setCatalogCategoryFocus(cid);
              handleNavigate('shop-products');
            }}
          />
        );
      case 'shop-cart':
        return <ShopCartView onOrderPlaced={() => handleNavigate('shop-orders')} />;
      case 'shop-orders':
        return <ShopOrdersView onReorderComplete={() => handleNavigate('shop-cart')} />;
      case 'shop-history':
        return <ShopOrdersView historyOnly onReorderComplete={() => handleNavigate('shop-cart')} />;
      case 'shop-analytics':
        return <ShopAnalyticsView />;
      case 'shop-dues':
        return <ShopDuesView onNavigate={handleNavigate} />;
      case 'shop-invoices':
        return <ShopInvoicesView />;
      case 'shop-profile':
        return (
          <ShopProfileView
            onNavigate={handleNavigate}
            initialTab={profileTabFocus.tab}
            initialTabKey={profileTabFocus.key}
          />
        );
      default:
        return <ShopDashboardView onNavigate={handleNavigate} />;
    }
  };

  const SidebarContent = ({
    compact = false,
    layoutScope = 'desktop',
  }: {
    compact?: boolean;
    layoutScope?: 'desktop' | 'mobile';
  }) => (
    <div className="flex flex-col h-full">
      <div
        className={`py-4 flex items-center gap-2 border-b border-[#E9EBEF] dark:border-[#30333A] ${
          compact ? 'px-2 justify-center' : 'px-4 justify-between'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {compact ? (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="flex items-center justify-center rounded-xl p-1 hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] transition-colors cursor-pointer"
            >
              <BrandLogo
                src={settings.logoUrl}
                brandName={settings.brandName}
                size="sm"
                className="max-w-[40px]"
              />
            </button>
          ) : (
            <>
              <BrandLogo
                src={settings.logoUrl}
                brandName={settings.brandName}
                size="md"
              />
              <div className="min-w-0">
                <div className="font-semibold text-sm truncate">{settings.brandName}</div>
                <div className="text-[11px] text-[#858B95] truncate">
                  {isSuperAdmin
                    ? 'Admin Control Center'
                    : isSignedIn
                    ? currentUser?.businessTitle || 'Shop Portal'
                    : 'Foods & Beverages'}
                </div>
              </div>
            </>
          )}
        </div>
        {(layoutScope === 'mobile' || !compact) && (
          <div className="flex items-center gap-1.5">
            {layoutScope === 'mobile' && (
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="lg:hidden min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#858B95] hover:text-[#17191C] dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            {!compact && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(true)}
                aria-label="Collapse sidebar"
                className="hidden lg:flex w-8 h-8 items-center justify-center rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#858B95] hover:text-[#17191C] dark:hover:text-white hover:border-[var(--accent)] transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>

      {!compact && (
        <div className="px-3.5 pt-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#858B95] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={sidebarFilter}
              onChange={(e) => setSidebarFilter(e.target.value)}
              placeholder="Filter menu..."
              aria-label="Filter navigation menu"
              className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114]"
            />
          </div>
        </div>
      )}

      <nav data-lenis-prevent className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        {filteredNavGroups.map((group) => (
          <div key={group.group} className="space-y-1">
            {!compact && (
              <div className="px-3 text-[10px] font-semibold tracking-wider text-[#858B95] uppercase">
                {group.group}
              </div>
            )}
            {group.items.map((item) => {
              const Icon = item.icon;
              const active =
                activeTab === item.id ||
                (activeTab === 'shop-product-detail' && item.id === 'shop-products');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  title={compact ? item.label : undefined}
                  className={`relative w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors duration-200 ${
                    active
                      ? 'text-[var(--accent-foreground)]'
                      : 'text-[#525866] dark:text-[#A1A5AE] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] hover:text-[#17191C] dark:hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={`sidebar-active-pill-${layoutScope}`}
                      transition={LIQUID_SPRING}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-xl bg-[var(--accent)]"
                    />
                  )}
                  <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    {!compact && <span className="truncate">{item.label}</span>}
                  </div>
                  {!compact && item.id === 'shop-cart' ? (
                    <AnimatedCartBadge
                      count={item.badge || 0}
                      signature={cartSignature}
                      wrapperClassName="relative z-10 inline-flex shrink-0"
                      badgeClassName={`text-[10px] font-mono-num font-semibold px-2 py-0.5 rounded-full inline-flex items-center justify-center ${
                        active
                          ? 'bg-black/15 text-[var(--accent-foreground)]'
                          : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      }`}
                    />
                  ) : (
                    !compact &&
                    typeof item.badge === 'number' &&
                    item.badge > 0 && (
                      <span
                        className={`relative z-10 text-[10px] font-mono-num font-semibold px-2 py-0.5 rounded-full ${
                          active
                            ? 'bg-black/15 text-[var(--accent-foreground)]'
                            : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-[#E9EBEF] dark:border-[#30333A] space-y-2">
        {isSignedIn ? (
          <>
            <button
              type="button"
              onClick={() => handleNavigate(isSuperAdmin ? 'admin-profile' : 'shop-profile')}
              title={compact ? currentUser?.fullName || 'My Profile' : undefined}
              aria-label="Open my profile"
              className={`w-full flex items-center gap-2.5 p-2 rounded-xl transition-colors text-left ${
                activeTab === 'shop-profile' || activeTab === 'admin-profile'
                  ? 'bg-[var(--accent-soft)] text-[#17191C] dark:text-white'
                  : 'hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]'
              }`}
            >
              <UserAvatar
                src={effectiveCurrentUserAvatar}
                fallbackSrc={googleAvatarFallback}
                name={currentUser?.fullName}
                fallbackName={currentUser?.shopName || currentUser?.email}
                size="sm"
                shape="circle"
                tone="accent"
              />
              {!compact && (
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold truncate">
                    {currentUser?.fullName || 'Account'}
                  </span>
                  <span className="block text-[11px] text-[#858B95] truncate">
                    {isSuperAdmin
                      ? currentUser?.businessTitle || 'Super Admin'
                      : currentUser?.shopName || currentUser?.email}
                  </span>
                </span>
              )}
            </button>
            {layoutScope === 'mobile' && (
              <button
                type="button"
                onClick={toggleTheme}
                className="w-full flex items-center justify-between gap-2.5 px-3 py-2 min-h-[42px] rounded-xl text-xs font-medium text-[#525866] dark:text-[#A1A5AE] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
              >
                <span className="inline-flex items-center gap-2.5">
                  {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                  <span>{theme === 'light' ? 'Dark Mode' : 'Light Mode'}</span>
                </span>
                <span className="text-[11px] text-[#858B95]">{theme === 'light' ? 'Off' : 'On'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full flex items-center gap-2.5 px-3 py-2 min-h-[42px] rounded-xl text-xs font-medium text-[#858B95] hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              {!compact && <span>Sign Out</span>}
            </button>
          </>
        ) : (
          <div className="space-y-2">
            {layoutScope === 'mobile' && (
              <button
                type="button"
                onClick={toggleTheme}
                className="w-full flex items-center justify-between gap-2.5 px-3 py-2 min-h-[42px] rounded-xl text-xs font-medium text-[#525866] dark:text-[#A1A5AE] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
              >
                <span className="inline-flex items-center gap-2.5">
                  {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                  <span>{theme === 'light' ? 'Dark Mode' : 'Light Mode'}</span>
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                setShowAuthScreen(true);
              }}
              className="w-full flex items-center justify-center gap-2 px-3 py-2.5 min-h-[42px] rounded-xl text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] hover:opacity-95 transition-opacity"
            >
              <LogIn className="w-4 h-4 shrink-0" />
              {!compact && <span>Sign In / Register</span>}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const googleAvatarFallback =
    extractGooglePhotoUrl(auth.currentUser, readCachedGooglePhotoUrl(currentUser?.uid)) ||
    currentUser?.googlePhotoUrl ||
    '';
  const effectiveCurrentUserAvatar = resolveEffectiveAvatarUrl(
    currentUser,
    googleAvatarFallback
  );
  const isMessagesView = activeTab === 'messages' && isSignedIn;

  return (
    <div
      className={
        isMessagesView
          ? 'h-[100dvh] overflow-hidden flex bg-[#F7F8FA] dark:bg-[#101114] text-[#17191C] dark:text-[#F5F5F5]'
          : 'min-h-screen flex bg-[#F7F8FA] dark:bg-[#101114] text-[#17191C] dark:text-[#F5F5F5]'
      }
    >
      <LiquidSmoothScroll scrollKey={`${isSuperAdmin ? 'admin' : 'shop'}-${activeTab}`} />
      {/* Docked Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 sticky top-0 ${
          isMessagesView ? 'h-[100dvh]' : 'h-screen'
        } bg-white dark:bg-[#191B20] border-r border-[#E9EBEF] dark:border-[#30333A] transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[264px]'
        }`}
      >
        <SidebarContent compact={sidebarCollapsed} layoutScope="desktop" />
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileNavOpen && (
          <div data-lenis-prevent className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: LIQUID_EASE }}
              className="fixed inset-0 bg-black/50 backdrop-blur-xs"
              onClick={() => setMobileNavOpen(false)}
            />
            <motion.aside
              data-lenis-prevent
              initial={{ x: -290 }}
              animate={{ x: 0 }}
              exit={{ x: -290 }}
              transition={LIQUID_SPRING}
              className="relative z-10 w-[276px] max-w-[85vw] h-full bg-white dark:bg-[#191B20] border-r border-[#E9EBEF] dark:border-[#30333A] shadow-2xl"
            >
              <SidebarContent compact={false} layoutScope="mobile" />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Column */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        <header
          className={`flex sticky top-0 z-30 bg-white/95 dark:bg-[#191B20]/95 backdrop-blur-sm border-b border-[#E9EBEF] dark:border-[#30333A] px-3 sm:px-6 ${
            isMessagesView && isSuperAdmin ? 'h-[52px] md:h-16' : 'h-14 sm:h-16'
          } items-center justify-between gap-2 sm:gap-3 shrink-0`}
        >
          <LiquidScrollProgress />
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="hidden md:flex lg:hidden min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <BrandLogo src={settings.logoUrl} brandName={settings.brandName} size="sm" className="lg:hidden shrink-0" />
            <div className="min-w-0 flex-1 md:hidden overflow-hidden">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={activeNavLabel}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  transition={{ duration: 0.16, ease: LIQUID_EASE }}
                  className="text-[13px] font-semibold truncate"
                >
                  {activeNavLabel}
                </motion.div>
              </AnimatePresence>
            </div>
            <div className="min-w-0 hidden md:block">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={activeNavLabel}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  transition={{ duration: 0.16, ease: LIQUID_EASE }}
                  className="text-sm font-semibold truncate"
                >
                  {activeNavLabel}
                </motion.div>
              </AnimatePresence>
              <div className="text-[11px] text-[#858B95] truncate">
                {settings.brandName} ·{' '}
                {isSuperAdmin
                  ? 'Super Admin'
                  : isSignedIn
                  ? currentUser?.shopName || currentUser?.fullName
                  : 'Foods & Beverages'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Global search"
              className="inline-flex items-center justify-center gap-2 px-3 min-h-[40px] min-w-[40px] text-xs text-[#858B95] rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] whitespace-nowrap hover:text-[#17191C] dark:hover:text-white transition-colors"
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Search...</span>
              <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded-md bg-[#F7F8FA] dark:bg-[#22252B] border border-[#E9EBEF] dark:border-[#30333A] text-[10px] font-sans font-medium leading-none tracking-normal text-[#858B95] whitespace-nowrap shrink-0">
                Ctrl K
              </kbd>
            </button>

            {isSuperAdmin && (
              <div className="relative hidden md:block">
                <button
                  type="button"
                  onClick={() => setAccentMenuOpen((v) => !v)}
                  aria-label="Change accent color"
                  aria-expanded={accentMenuOpen}
                  className="min-h-[40px] min-w-[40px] px-2.5 flex items-center justify-center gap-1.5 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] transition-colors"
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                    style={{ backgroundColor: normalizeHexColor(settings.accentColor) }}
                  />
                  <Palette className="w-3.5 h-3.5 hidden sm:block text-[#858B95]" />
                </button>
                <AnimatePresence>
                  {accentMenuOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-40"
                        onClick={() => setAccentMenuOpen(false)}
                      />
                      <motion.div
                        initial={{ opacity: 0, scale: 0.95, y: -6 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.96, y: -4 }}
                        transition={LIQUID_SPRING}
                        style={{ transformOrigin: 'top right' }}
                        className="absolute right-0 mt-2.5 w-64 z-50 bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A] shadow-xl rounded-2xl p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold">Platform Accent Color</span>
                          <span className="text-[10px] font-mono-num text-[#858B95]">
                            {normalizeHexColor(settings.accentColor)}
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-2">
                          {ACCENT_THEME_PRESETS.map((preset) => {
                            const active = normalizeHexColor(settings.accentColor) === preset.hex;
                            return (
                              <button
                                key={preset.hex}
                                type="button"
                                title={preset.name}
                                aria-label={`Set accent to ${preset.name}`}
                                onClick={() => {
                                  void updateSiteSettings({ accentColor: preset.hex });
                                  setAccentMenuOpen(false);
                                }}
                                className={`h-8 rounded-lg border-2 transition-transform ${
                                  active
                                    ? 'scale-105 border-[#17191C] dark:border-white'
                                    : 'border-transparent hover:scale-105'
                                }`}
                                style={{ backgroundColor: preset.hex }}
                              />
                            );
                          })}
                        </div>
                        <div className="pt-2.5 border-t border-[#E9EBEF] dark:border-[#30333A] space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-2 text-xs text-[#858B95] cursor-pointer">
                              <span>Custom</span>
                              <input
                                type="color"
                                value={normalizeHexColor(customAccentDraft)}
                                onChange={(e) => setCustomAccentDraft(normalizeHexColor(e.target.value))}
                                aria-label="Pick custom platform accent color"
                                className="w-7 h-7 rounded-lg cursor-pointer bg-transparent border-0"
                              />
                              <span className="text-[11px] font-mono-num text-[#17191C] dark:text-[#F5F5F5]">
                                {normalizeHexColor(customAccentDraft)}
                              </span>
                            </label>
                            <button
                              type="button"
                              disabled={
                                applyingHeaderAccent ||
                                normalizeHexColor(customAccentDraft) ===
                                  normalizeHexColor(settings.accentColor)
                              }
                              onClick={async () => {
                                setApplyingHeaderAccent(true);
                                try {
                                  await updateSiteSettings({
                                    accentColor: normalizeHexColor(customAccentDraft),
                                  });
                                  setAccentMenuOpen(false);
                                } finally {
                                  setApplyingHeaderAccent(false);
                                }
                              }}
                              className="px-3 py-1 rounded-lg text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 disabled:opacity-45 transition-opacity"
                            >
                              {applyingHeaderAccent ? 'Applying...' : 'Apply'}
                            </button>
                          </div>
                          <div className="flex items-center justify-end">
                            <button
                              type="button"
                              onClick={() => {
                                setAccentMenuOpen(false);
                                handleNavigate('customization');
                              }}
                              className="text-xs font-semibold text-[var(--accent)] hover:underline"
                            >
                              All Branding
                            </button>
                          </div>
                        </div>
                      </motion.div>
                    </>
                  )}
                </AnimatePresence>
              </div>
            )}

            {!isSuperAdmin && (
              <button
                type="button"
                onClick={() => handleNavigate('shop-cart')}
                aria-label="Open shopping cart"
                className="hidden md:flex relative min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] transition-colors"
              >
                <ShoppingCart className="w-4 h-4" />
                <AnimatedCartBadge count={cartCount} signature={cartSignature} />
              </button>
            )}

            <NotificationPopover
              onNavigate={handleNavigate}
              onOpenChat={(shopId) => {
                setChatShopFocus(shopId);
                handleNavigate('messages');
              }}
              onRequireSignIn={() => setShowAuthScreen(true)}
            />

            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              className="hidden sm:flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] transition-colors overflow-hidden"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={theme}
                  initial={{ opacity: 0, rotate: -30, scale: 0.7 }}
                  animate={{ opacity: 1, rotate: 0, scale: 1 }}
                  exit={{ opacity: 0, rotate: 30, scale: 0.7 }}
                  transition={{ duration: 0.18, ease: LIQUID_EASE }}
                  className="flex items-center justify-center"
                >
                  {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                </motion.span>
              </AnimatePresence>
            </motion.button>

            {isSignedIn ? (
              <ProfilePopover
                avatarUrl={effectiveCurrentUserAvatar}
                fallbackAvatarUrl={googleAvatarFallback}
                activeTab={activeTab}
                unreadMessages={unreadMessages}
                pendingOrdersCount={pendingOrdersCount}
                onOpenProfile={(tab) => {
                  handleNavigate(isSuperAdmin ? 'admin-profile' : 'shop-profile', {
                    profileTab: tab,
                  });
                }}
                onNavigate={handleNavigate}
              />
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthScreen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 min-h-[40px] rounded-xl text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] hover:opacity-95 whitespace-nowrap shrink-0 transition-opacity"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </header>

        <main
          className={
            isMessagesView
              ? isSuperAdmin
                ? 'flex-1 flex flex-col w-full max-w-none mx-auto min-w-0 min-h-0 p-0 pb-[calc(4rem+env(safe-area-inset-bottom,0px))] md:p-0 overflow-hidden'
                : 'flex-1 flex flex-col justify-center w-full max-w-[1600px] mx-auto min-w-0 min-h-0 px-2.5 pt-2.5 pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:p-5 lg:p-6 overflow-hidden'
              : 'flex-1 p-3.5 sm:p-6 lg:p-8 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] md:pb-8 max-w-[1600px] w-full mx-auto min-w-0'
          }
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={`${isSuperAdmin ? 'admin' : 'shop'}-${activeTab}-${
                activeTab === 'shop-product-detail' ? selectedProductId || '' : ''
              }`}
              initial={PAGE_TRANSITION.initial}
              animate={PAGE_TRANSITION.animate}
              exit={PAGE_TRANSITION.exit}
              className={
                isMessagesView
                  ? `liquid-page-stage flex-1 flex flex-col ${
                      isSuperAdmin ? '' : 'justify-center'
                    } min-h-0 w-full h-full`
                  : 'liquid-page-stage'
              }
            >
              {renderContent()}
            </motion.div>
          </AnimatePresence>
        </main>

        <LiquidBackToTop hidden={isMessagesView} />

        {/* Mobile Docked Bottom Navigation (icon-only quick bar) */}
        <nav
          aria-label="Mobile quick navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white dark:bg-[#191B20] border-t border-[#E9EBEF] dark:border-[#30333A] pb-safe"
        >
          <div className="grid grid-cols-5 h-16 items-center px-1">
            {(isSuperAdmin
              ? [
                  { id: 'overview', label: 'Overview', icon: LayoutDashboard, badge: 0 },
                  { id: 'orders', label: 'Orders', icon: ShoppingBag, badge: pendingOrdersCount },
                  { id: 'products', label: 'Products', icon: Package, badge: 0 },
                  { id: 'payments', label: 'Payments', icon: Banknote, badge: 0 },
                ]
              : [
                  { id: 'shop-products', label: 'Catalog', icon: Package, badge: 0 },
                  { id: 'shop-categories', label: 'Categories', icon: FolderKanban, badge: 0 },
                  { id: 'shop-cart', label: 'Cart', icon: ShoppingCart, badge: cartCount },
                  { id: 'shop-dues', label: 'Due', icon: Wallet, badge: 0 },
                ]
            ).map((item) => {
              const Icon = item.icon;
              const isActive =
                activeTab === item.id ||
                (activeTab === 'shop-product-detail' && item.id === 'shop-products');
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  whileTap={{ scale: 0.9 }}
                  transition={LIQUID_SPRING}
                  aria-label={item.label}
                  title={item.label}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => handleNavigate(item.id)}
                  className={`relative flex items-center justify-center min-h-[44px] mx-1 rounded-xl transition-colors duration-200 ${
                    isActive
                      ? 'text-[var(--accent)]'
                      : 'text-[#5A6170] dark:text-[#A8B0BE] hover:text-[var(--accent)] dark:hover:text-white'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="mobile-nav-active-pill"
                      transition={LIQUID_SPRING}
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-xl bg-[var(--accent-soft)]"
                    />
                  )}
                  <motion.span
                    animate={isActive ? { scale: 1.06, y: -1 } : { scale: 1, y: 0 }}
                    transition={LIQUID_SPRING}
                    className="relative z-10 flex items-center justify-center"
                  >
                    <Icon className="w-5 h-5" strokeWidth={isActive ? 2.25 : 1.9} />
                    {item.id === 'shop-cart' ? (
                      <AnimatedCartBadge
                        count={item.badge}
                        signature={cartSignature}
                        wrapperClassName="absolute -top-1.5 -right-2.5 pointer-events-none"
                        badgeClassName="min-w-[15px] h-[15px] px-1 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-[9px] font-mono-num font-semibold flex items-center justify-center shadow-xs"
                      />
                    ) : (
                      item.badge > 0 && (
                        <span className="absolute -top-1.5 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-[9px] font-mono-num font-semibold flex items-center justify-center shadow-xs">
                          {item.badge}
                        </span>
                      )
                    )}
                  </motion.span>
                </motion.button>
              );
            })}
            <button
              type="button"
              aria-label="Menu"
              title="Menu"
              onClick={() => setMobileNavOpen(true)}
              className="relative flex items-center justify-center min-h-[44px] mx-1 rounded-xl text-[#5A6170] dark:text-[#A8B0BE] hover:text-[#111318] dark:hover:text-white transition-colors duration-150"
            >
              <Menu className="w-5 h-5" strokeWidth={1.9} />
            </button>
          </div>
        </nav>
      </div>

      {/* Global Search & Command Palette */}
      <Modal
        open={searchOpen}
        onClose={() => {
          setSearchOpen(false);
          setGlobalQuery('');
        }}
        title="Command Palette & Global Search"
        maxWidth="max-w-xl"
        placement="top"
      >
        <div className="flex flex-col flex-1 min-h-0 gap-3.5">
          <div className="relative shrink-0">
            <Search className="w-4 h-4 text-[#858B95] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              autoFocus
              type="search"
              enterKeyHint="search"
              value={globalQuery}
              onChange={(e) => setGlobalQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  if (searchResults.actions.length > 0 && globalQuery.trim()) {
                    searchResults.actions[0].run();
                    setSearchOpen(false);
                    setGlobalQuery('');
                  } else if (searchResults.pages.length > 0) {
                    handleNavigate(searchResults.pages[0].id);
                    setSearchOpen(false);
                    setGlobalQuery('');
                  }
                }
              }}
              placeholder={
                isSuperAdmin
                  ? 'Run a command, jump to section, or search order #, SKU, or shop...'
                  : 'Run a command, jump to section, or search order # or SKU...'
              }
              className="w-full pl-10 pr-9 py-2.5 text-base sm:text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
            {globalQuery && (
              <button
                type="button"
                onClick={() => setGlobalQuery('')}
                aria-label="Clear search query"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-[#858B95] hover:text-[#17191C] dark:hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="space-y-3 flex-1 min-h-0 overflow-y-auto overscroll-contain pr-0.5">
            {searchResults.actions.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-[#858B95] uppercase">Quick Actions</div>
                {searchResults.actions.map((act) => (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => {
                      act.run();
                      setSearchOpen(false);
                      setGlobalQuery('');
                    }}
                    className="w-full text-left px-3 py-2 text-sm rounded-xl hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] flex items-center gap-2.5"
                  >
                    <Zap className="w-4 h-4 text-[var(--accent)] shrink-0" />
                    <span>{act.label}</span>
                  </button>
                ))}
              </div>
            )}

            {searchResults.pages.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-[#858B95] uppercase">Navigation</div>
                {searchResults.pages.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      handleNavigate(p.id);
                      setSearchOpen(false);
                      setGlobalQuery('');
                    }}
                    className="w-full text-left px-3 py-2 text-sm rounded-xl hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] flex items-center gap-2.5"
                  >
                    <p.icon className="w-4 h-4 text-[#858B95]" />
                    <span>{p.label}</span>
                  </button>
                ))}
              </div>
            )}

            {searchResults.matchedShops.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-[#858B95] uppercase">Registered Shops</div>
                {searchResults.matchedShops.map((s) => (
                  <button
                    key={s.uid}
                    type="button"
                    onClick={() => {
                      setLedgerShopFocus(s.uid);
                      setPaymentsTabFocus('collections');
                      handleNavigate('payments');
                      setSearchOpen(false);
                      setGlobalQuery('');
                    }}
                    className="w-full text-left px-3 py-2 text-xs rounded-xl hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <UserAvatar
                        src={resolveEffectiveAvatarUrl(s)}
                        name={s.shopName || s.fullName}
                        fallbackName={s.fullName}
                        size="xs"
                      />
                      <span className="font-medium truncate">{s.shopName || s.fullName}</span>
                    </span>
                    <span className="text-[#858B95] shrink-0">{s.businessTitle} · Collections</span>
                  </button>
                ))}
              </div>
            )}

            {searchResults.matchedOrders.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-[#858B95] uppercase">Orders</div>
                {searchResults.matchedOrders.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => {
                      handleNavigate(isSuperAdmin ? 'orders' : 'shop-orders');
                      setSearchOpen(false);
                      setGlobalQuery('');
                    }}
                    className="w-full text-left px-3 py-2 text-xs rounded-xl hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] flex justify-between"
                  >
                    <span className="font-mono-num font-medium">{o.orderNumber} · {o.shopName}</span>
                    <span className="text-[#858B95]">{o.status}</span>
                  </button>
                ))}
              </div>
            )}

            {searchResults.matchedProducts.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-[#858B95] uppercase">Products</div>
                {searchResults.matchedProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      if (isSuperAdmin) {
                        handleNavigate('products');
                      } else {
                        handleOpenProduct(p.id);
                      }
                      setSearchOpen(false);
                      setGlobalQuery('');
                    }}
                    className="w-full text-left px-3 py-2 text-xs rounded-xl hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] flex justify-between"
                  >
                    <span>{p.name}</span>
                    <span className="font-mono-num text-[#858B95]">{p.sku}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </Modal>

      {/* Executive Admin Low-Stock Alert Popup (never shown to shop/guest users) */}
      {isSuperAdmin && <AdminLowStockAlertModal onNavigate={handleNavigate} />}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <MapsProviderWrapper>
          <AppProvider>
            <MapsQuotaBanner />
            <AppShell />
            <OfflineIndicator />
          </AppProvider>
        </MapsProviderWrapper>
      </MotionConfig>
    </ErrorBoundary>
  );
}
