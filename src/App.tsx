import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  Banknote,
  BarChart3,
  Bell,
  Boxes,
  ChevronDown,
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
  MessageSquare,
  Moon,
  MoreVertical,
  NotebookPen,
  Package,
  Palette,
  PanelLeft,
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
import { FlyingCartOverlay } from './components/shop/FlyingCartOverlay';
import { toggleThemeWithReveal } from './utils/themeTransition';
const SignInScreen = lazy(() =>
  import('./pages/auth/AuthScreens').then((m) => ({ default: m.SignInScreen }))
);
const EmailVerificationScreen = lazy(() =>
  import('./pages/auth/AuthScreens').then((m) => ({ default: m.EmailVerificationScreen }))
);
const ShopProfileSetupScreen = lazy(() =>
  import('./pages/auth/AuthScreens').then((m) => ({ default: m.ShopProfileSetupScreen }))
);
const AdminOverview = lazy(() =>
  import('./pages/admin/AdminOverviewAndBusiness').then((m) => ({ default: m.AdminOverview }))
);
const OnlineBusinessView = lazy(() =>
  import('./pages/admin/AdminOverviewAndBusiness').then((m) => ({ default: m.OnlineBusinessView }))
);
const OfflineBusinessView = lazy(() =>
  import('./pages/admin/AdminOverviewAndBusiness').then((m) => ({ default: m.OfflineBusinessView }))
);
const CombinedBusinessView = lazy(() =>
  import('./pages/admin/AdminOverviewAndBusiness').then((m) => ({ default: m.CombinedBusinessView }))
);
const AdminOrdersView = lazy(() =>
  import('./pages/admin/AdminOrdersAndCatalog').then((m) => ({ default: m.AdminOrdersView }))
);
const AdminProductsView = lazy(() =>
  import('./pages/admin/AdminOrdersAndCatalog').then((m) => ({ default: m.AdminProductsView }))
);
const AdminCategoriesView = lazy(() =>
  import('./pages/admin/AdminOrdersAndCatalog').then((m) => ({ default: m.AdminCategoriesView }))
);
const AdminInventoryView = lazy(() =>
  import('./pages/admin/AdminOrdersAndCatalog').then((m) => ({ default: m.AdminInventoryView }))
);
const AdminProductCodesView = lazy(() =>
  import('./components/admin/AdminProductCodesView').then((m) => ({ default: m.AdminProductCodesView }))
);
import { PWAInstallButton } from './components/pwa/PWAInstallButton';
import { OfflineIndicator } from './components/pwa/OfflineIndicator';
const AdminShopsView = lazy(() =>
  import('./pages/admin/AdminShopsFleetSuppliers').then((m) => ({ default: m.AdminShopsView }))
);
const AdminDeliveryRoutesView = lazy(() =>
  import('./pages/admin/AdminShopsFleetSuppliers').then((m) => ({ default: m.AdminDeliveryRoutesView }))
);
const AdminPaymentsView = lazy(() =>
  import('./pages/admin/AdminFinanceDocsSettings').then((m) => ({ default: m.AdminPaymentsView }))
);
const AdminExpensesView = lazy(() =>
  import('./pages/admin/AdminFinanceDocsSettings').then((m) => ({ default: m.AdminExpensesView }))
);
const AdminFinancialReportsView = lazy(() =>
  import('./pages/admin/AdminFinanceDocsSettings').then((m) => ({ default: m.AdminFinancialReportsView }))
);
const AdminInvoicesView = lazy(() =>
  import('./pages/admin/AdminFinanceDocsSettings').then((m) => ({ default: m.AdminInvoicesView }))
);
const AdminPdfReportsView = lazy(() =>
  import('./pages/admin/AdminFinanceDocsSettings').then((m) => ({ default: m.AdminPdfReportsView }))
);
const WebsiteCustomizationView = lazy(() =>
  import('./pages/admin/AdminFinanceDocsSettings').then((m) => ({ default: m.WebsiteCustomizationView }))
);
const AdminProfileView = lazy(() =>
  import('./pages/admin/AdminFinanceDocsSettings').then((m) => ({ default: m.AdminProfileView }))
);
const SystemSettingsView = lazy(() =>
  import('./pages/admin/AdminFinanceDocsSettings').then((m) => ({ default: m.SystemSettingsView }))
);
const ActivityLogsView = lazy(() =>
  import('./pages/admin/AdminFinanceDocsSettings').then((m) => ({ default: m.ActivityLogsView }))
);
const BackupExportView = lazy(() =>
  import('./pages/admin/AdminFinanceDocsSettings').then((m) => ({ default: m.BackupExportView }))
);
import type { UnifiedFinanceTab } from './utils/unifiedPaymentsLedger';
const ShopDashboardView = lazy(() =>
  import('./pages/shop/ShopWorkspace').then((m) => ({ default: m.ShopDashboardView }))
);
const ShopCatalogView = lazy(() =>
  import('./pages/shop/ShopWorkspace').then((m) => ({ default: m.ShopCatalogView }))
);
const ShopCategoriesView = lazy(() =>
  import('./pages/shop/ShopWorkspace').then((m) => ({ default: m.ShopCategoriesView }))
);
const ShopCartView = lazy(() =>
  import('./pages/shop/ShopWorkspace').then((m) => ({ default: m.ShopCartView }))
);
const ShopOrdersView = lazy(() =>
  import('./pages/shop/ShopWorkspace').then((m) => ({ default: m.ShopOrdersView }))
);
const ShopAnalyticsView = lazy(() =>
  import('./pages/shop/ShopAnalyticsLedgerInvoices').then((m) => ({ default: m.ShopAnalyticsView }))
);
const ShopDuesView = lazy(() =>
  import('./pages/shop/ShopAnalyticsLedgerInvoices').then((m) => ({ default: m.ShopDuesView }))
);
const ShopInvoicesView = lazy(() =>
  import('./pages/shop/ShopAnalyticsLedgerInvoices').then((m) => ({ default: m.ShopInvoicesView }))
);
const ShopProfileView = lazy(() =>
  import('./pages/shop/ShopAnalyticsLedgerInvoices').then((m) => ({ default: m.ShopProfileView }))
);
const ProductDetailView = lazy(() =>
  import('./pages/shop/ProductDetailView').then((m) => ({ default: m.ProductDetailView }))
);
const MessagesView = lazy(() =>
  import('./pages/shared/ChatAndNotifications').then((m) => ({ default: m.MessagesView }))
);
const NotificationsView = lazy(() =>
  import('./pages/shared/ChatAndNotifications').then((m) => ({ default: m.NotificationsView }))
);
const QuickNotesView = lazy(() =>
  import('./pages/shared/QuickNotesView').then((m) => ({ default: m.QuickNotesView }))
);
import { ShopAccountGate } from './components/shop/ShopAccountGate';
import { ProfilePopover } from './components/profile/ProfilePopover';
import type { ProfileTab } from './components/profile/UserProfileHub';
import { BrandLogo, Modal, UserAvatar } from './components/ui/Primitives';
import { BrandStartupSplash } from './components/ui/BrandStartupSplash';
const AdminLowStockAlertModal = lazy(() =>
  import('./components/admin/AdminLowStockAlertModal').then((m) => ({
    default: m.AdminLowStockAlertModal,
  }))
);
import { MobileFloatingBottomNav } from './components/layout/MobileFloatingBottomNav';
import { ACCENT_THEME_PRESETS, normalizeHexColor } from './utils/themeColor';
import { resolveBrandLogoUrl } from './utils/brandLogo';
import { readLastSessionRole } from './utils/publicCatalogCache';

// Preload the likely first route chunk immediately in parallel with Firebase Auth init
if (typeof window !== 'undefined') {
  if (readLastSessionRole() === 'super_admin') {
    void import('./pages/admin/AdminOverviewAndBusiness');
  } else {
    void import('./pages/shop/ShopWorkspace');
  }
}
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
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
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
  'quick-notes',
  'messages',
  'notifications',
]);

function RouteLoadingFallback() {
  return (
    <div className="space-y-4 animate-pulse py-2" aria-busy="true" aria-label="Loading view">
      <div className="h-8 w-48 rounded-xl bg-black/[0.06] dark:bg-white/[0.07]" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="h-24 rounded-2xl bg-black/[0.05] dark:bg-white/[0.06]" />
        <div className="h-24 rounded-2xl bg-black/[0.05] dark:bg-white/[0.06]" />
        <div className="h-24 rounded-2xl bg-black/[0.05] dark:bg-white/[0.06]" />
        <div className="h-24 rounded-2xl bg-black/[0.05] dark:bg-white/[0.06]" />
      </div>
      <div className="h-64 rounded-2xl bg-black/[0.04] dark:bg-white/[0.05]" />
    </div>
  );
}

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
    markNotificationRead,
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
  const [sidebarFilterOpen, setSidebarFilterOpen] = useState(false);
  const [sidebarUserMenuOpen, setSidebarUserMenuOpen] = useState<'desktop' | 'mobile' | null>(null);
  const [sidebarBrandMenuOpen, setSidebarBrandMenuOpen] = useState<'desktop' | 'mobile' | null>(null);
  const [orderNotifBounceSeq, setOrderNotifBounceSeq] = useState(0);
  const sidebarFilterInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onOrderArrived = () => setOrderNotifBounceSeq((n) => n + 1);
    window.addEventListener('omans:order-notification-arrived', onOrderArrived);
    return () => window.removeEventListener('omans:order-notification-arrived', onOrderArrived);
  }, []);

  useEffect(() => {
    setCustomAccentDraft(normalizeHexColor(settings.accentColor));
  }, [settings.accentColor, accentMenuOpen]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [ledgerShopFocus, setLedgerShopFocus] = useState<string | null>(null);
  const [paymentsTabFocus, setPaymentsTabFocus] = useState<UnifiedFinanceTab | null>(null);
  const [chatShopFocus, setChatShopFocus] = useState<string | null>(null);
  const [adminChatThreadOpen, setAdminChatThreadOpen] = useState(false);
  const [catalogCategoryFocus, setCatalogCategoryFocus] = useState<string | null>(null);
  const [profileTabFocus, setProfileTabFocus] = useState<{ tab: ProfileTab; key: number }>({
    tab: 'overview',
    key: 0,
  });
  const lastNonMessagesTabRef = useRef<string>(isSuperAdmin ? 'overview' : 'shop-products');

  useEffect(() => {
    lastNonMessagesTabRef.current = isSuperAdmin ? 'overview' : 'shop-products';
  }, [isSuperAdmin]);

  useEffect(() => {
    if (activeTab !== 'messages' || !isSignedIn || !isSuperAdmin) {
      setAdminChatThreadOpen(false);
    }
  }, [activeTab, isSignedIn, isSuperAdmin]);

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
    const navigateFromNotification = (payload?: {
      tab?: string | null;
      chatShopId?: string | null;
      notificationId?: string | null;
    } | null) => {
      if (!payload) return;
      if (payload.notificationId) {
        void markNotificationRead(payload.notificationId);
      }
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

    const onCustomNotificationOpen = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          tab?: string | null;
          chatShopId?: string | null;
          notificationId?: string | null;
        }>
      ).detail;
      navigateFromNotification(detail);
    };

    window.addEventListener('omans:open-notification', onCustomNotificationOpen);

    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return () => {
        window.removeEventListener('omans:open-notification', onCustomNotificationOpen);
      };
    }

    const onSwMessage = (event: MessageEvent) => {
      const payload = event.data as {
        type?: string;
        tab?: string | null;
        chatShopId?: string | null;
        notificationId?: string | null;
      } | null;
      if (!payload || payload.type !== 'NOTIFICATION_CLICK') return;
      navigateFromNotification(payload);
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => {
      window.removeEventListener('omans:open-notification', onCustomNotificationOpen);
      navigator.serviceWorker.removeEventListener('message', onSwMessage);
    };
  }, [isSuperAdmin, markNotificationRead]);

  // Global Cmd+K shortcut & close sidebar popovers on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setSidebarUserMenuOpen(null);
        setSidebarBrandMenuOpen(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (sidebarFilterOpen && !sidebarCollapsed) {
      const id = window.setTimeout(() => sidebarFilterInputRef.current?.focus(), 80);
      return () => window.clearTimeout(id);
    }
  }, [sidebarFilterOpen, sidebarCollapsed]);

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
        group: 'CORE',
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
          { id: 'quick-notes', label: 'Quick Notes', icon: NotebookPen },
        ],
      },
      {
        group: 'DOCUMENTS',
        items: [
          { id: 'invoices', label: 'Invoices', icon: Receipt },
          { id: 'pdf-reports', label: 'PDF Reports', icon: FileBarChart2 },
          { id: 'activity-logs', label: 'Activity Logs', icon: Activity },
        ],
      },
      {
        group: 'PREFERENCES',
        items: [
          { id: 'customization', label: 'Website Customization', icon: Palette },
          { id: 'system-settings', label: 'System Settings', icon: Sliders },
          { id: 'backup-export', label: 'Backup & Export', icon: Database },
          { id: 'admin-profile', label: 'Admin Profile', icon: Shield },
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
        group: 'COMMUNICATION',
        items: [
          { id: 'quick-notes', label: 'Quick Notes', icon: NotebookPen },
          { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadNotifs },
          { id: 'messages', label: 'Messages', icon: MessageSquare, badge: unreadMessages },
        ],
      },
      {
        group: 'PREFERENCES',
        items: [
          { id: 'shop-profile', label: 'My Profile', icon: User },
        ],
      },
    ],
    [cartCount, unreadNotifs, unreadMessages]
  );

  const navGroups = isSuperAdmin ? adminNavGroups : shopNavGroups;

  const { mainNavGroups, preferenceGroup } = useMemo(() => {
    const q = sidebarFilter.trim().toLowerCase();
    const filtered = !q
      ? navGroups
      : navGroups
          .map((g) => ({
            ...g,
            items: g.items.filter((i) => i.label.toLowerCase().includes(q)),
          }))
          .filter((g) => g.items.length > 0);

    const pref = filtered.find((g) => g.group === 'PREFERENCES');
    const main = filtered.filter((g) => g.group !== 'PREFERENCES');
    // Admin Profile lives in the bottom profile card & menu to keep Preferences airy like the reference
    const visiblePrefItems = pref
      ? pref.items.filter((i) => i.id !== 'admin-profile')
      : [];

    return {
      mainNavGroups: main,
      preferenceGroup:
        pref && visiblePrefItems.length > 0
          ? { ...pref, items: visiblePrefItems }
          : null,
    };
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

  const [splashTimedOut, setSplashTimedOut] = useState(false);
  const isBrowserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const expectingAdminSession =
    !authReady && !splashTimedOut && !isBrowserOffline && readLastSessionRole() === 'super_admin';

  useEffect(() => {
    if (authReady || isBrowserOffline || readLastSessionRole() !== 'super_admin') return;
    const timer = window.setTimeout(() => setSplashTimedOut(true), 700);
    return () => window.clearTimeout(timer);
  }, [authReady, isBrowserOffline]);

  const showStartupSplash = expectingAdminSession;

  if (expectingAdminSession) {
    return (
      <BrandStartupSplash
        visible
        brandName={settings.brandName}
        tagline={settings.tagline}
        logoUrl={settings.logoUrl}
      />
    );
  }

  if (pendingVerificationEmail && !isSignedIn) {
    return (
      <Suspense fallback={<BrandStartupSplash visible brandName={settings.brandName} tagline={settings.tagline} logoUrl={settings.logoUrl} />}>
        <EmailVerificationScreen />
      </Suspense>
    );
  }

  if (!isSignedIn && showAuthScreen) {
    return (
      <Suspense fallback={<BrandStartupSplash visible brandName={settings.brandName} tagline={settings.tagline} logoUrl={settings.logoUrl} />}>
        <SignInScreen onBackToShop={() => setShowAuthScreen(false)} />
      </Suspense>
    );
  }

  if (isSignedIn && !isSuperAdmin && !currentUser?.profileComplete) {
    return (
      <Suspense fallback={<BrandStartupSplash visible brandName={settings.brandName} tagline={settings.tagline} logoUrl={settings.logoUrl} />}>
        <ShopProfileSetupScreen />
      </Suspense>
    );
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
      if (activeTab === 'quick-notes') {
        return <QuickNotesView />;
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

    if (activeTab === 'quick-notes') {
      return <QuickNotesView />;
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
          onChatThreadOpenChange={setAdminChatThreadOpen}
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

  const renderSidebarNavItem = (
    item: NavItem,
    compact: boolean,
    layoutScope: 'desktop' | 'mobile'
  ) => {
    const Icon = item.icon;
    const active =
      activeTab === item.id ||
      (activeTab === 'shop-product-detail' && item.id === 'shop-products');
    const hasBadge = typeof item.badge === 'number' && item.badge > 0;

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          setSidebarUserMenuOpen(null);
          setSidebarBrandMenuOpen(null);
          handleNavigate(item.id);
        }}
        title={compact ? item.label : undefined}
        aria-label={compact ? item.label : undefined}
        aria-current={active ? 'page' : undefined}
        className={`group/nav relative flex items-center ${
          compact
            ? 'mx-auto w-10 h-10 justify-center rounded-[11px]'
            : 'w-full justify-between gap-2.5 px-3 py-2 min-h-[38px] rounded-[11px] text-[13px]'
        } transition-colors duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          active
            ? 'font-semibold text-[#111827] dark:text-white'
            : 'font-medium text-[#3F4550] dark:text-[#A1A7B3] hover:bg-[#F4F5F7] dark:hover:bg-white/[0.055] hover:text-[#111827] dark:hover:text-white'
        }`}
      >
        {active && (
          <motion.span
            layoutId={`sidebar-active-pill-${layoutScope}`}
            transition={LIQUID_SPRING}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[11px] bg-[#F2F3F5] dark:bg-white/[0.095] border border-black/[0.045] dark:border-white/[0.08] shadow-[0_1px_2px_rgba(15,23,42,0.03),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
          />
        )}
        <span className="relative z-10 flex items-center gap-2.5 min-w-0">
          <Icon
            strokeWidth={active ? 1.95 : 1.55}
            className={`w-[17px] h-[17px] shrink-0 transition-colors duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              active
                ? 'text-[#111827] dark:text-white'
                : 'text-[#5A606B] dark:text-[#8B92A0] group-hover/nav:text-[#111827] dark:group-hover/nav:text-white'
            }`}
          />
          {!compact && <span className="truncate leading-tight">{item.label}</span>}
        </span>

        {compact && hasBadge && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 z-20 w-2 h-2 rounded-full bg-[var(--accent)] ring-2 ring-white dark:ring-[#14161B]"
          />
        )}

        {!compact && item.id === 'shop-cart' ? (
          <AnimatedCartBadge
            count={item.badge || 0}
            signature={cartSignature}
            wrapperClassName="relative z-10 inline-flex shrink-0"
            badgeClassName={`rounded-full px-1.5 py-0.5 text-[10.5px] font-mono-num font-semibold leading-none ${
              active
                ? 'bg-[#111827]/10 dark:bg-white/15 text-[#111827] dark:text-white'
                : 'bg-[#ECEEF1] dark:bg-white/10 text-[#374151] dark:text-[#E5E7EB]'
            }`}
          />
        ) : (
          !compact &&
          hasBadge && (
            <motion.span
              key={
                item.id === 'orders' || item.id === 'notifications'
                  ? `${item.id}-${item.badge}-${orderNotifBounceSeq}`
                  : `${item.id}-${item.badge}`
              }
              initial={
                (item.id === 'orders' || item.id === 'notifications') && orderNotifBounceSeq > 0
                  ? { scale: 0.78, y: 2 }
                  : false
              }
              animate={
                (item.id === 'orders' || item.id === 'notifications') && orderNotifBounceSeq > 0
                  ? { scale: [0.78, 1.3, 0.92, 1.08, 1], y: [2, -3, 0, -1, 0] }
                  : { scale: 1, y: 0 }
              }
              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
              className={`relative z-10 rounded-full px-1.5 py-0.5 text-[10.5px] font-mono-num font-semibold leading-none ${
                active
                  ? 'bg-[#111827]/10 dark:bg-white/15 text-[#111827] dark:text-white'
                  : 'bg-[#ECEEF1] dark:bg-white/10 text-[#374151] dark:text-[#E5E7EB]'
              }`}
            >
              {item.badge}
            </motion.span>
          )
        )}
      </button>
    );
  };

  const renderSidebarContent = (
    compact = false,
    layoutScope: 'desktop' | 'mobile' = 'desktop'
  ) => {
    const brandMenuOpen = sidebarBrandMenuOpen === layoutScope;
    const userMenuOpen = sidebarUserMenuOpen === layoutScope;

    return (
      <div className="flex flex-col h-full select-none">
        {/* Top Brand Header */}
        <div
          className={`relative h-[60px] shrink-0 flex items-center border-b border-[#EFEFF1] dark:border-white/[0.07] ${
            compact ? 'px-2 justify-center' : 'px-3.5 justify-between gap-2'
          }`}
        >
          {compact ? (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="w-11 h-10 flex items-center justify-center rounded-xl hover:bg-[#F3F4F6] dark:hover:bg-white/[0.07] transition-colors duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
            >
              <BrandLogo
                src={settings.logoUrl}
                brandName={settings.brandName}
                size="sm"
                className="h-8 w-auto max-w-[46px] object-contain"
              />
            </button>
          ) : (
            <div className="relative min-w-0 flex-1">
              <button
                type="button"
                onClick={() =>
                  setSidebarBrandMenuOpen((prev) => {
                    const next = prev === layoutScope ? null : layoutScope;
                    if (next) setSidebarFilterOpen(false);
                    return next;
                  })
                }
                aria-expanded={brandMenuOpen}
                aria-label="Open workspace menu"
                className="flex items-center gap-2 min-w-0 max-w-full rounded-xl px-1 py-1 -ml-1 hover:bg-[#F4F5F7] dark:hover:bg-white/[0.05] transition-colors duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
              >
                <BrandLogo
                  src={settings.logoUrl}
                  brandName={settings.brandName}
                  size="sm"
                  className="h-7 w-auto max-w-[54px] object-contain shrink-0"
                />
                <span className="font-display font-semibold text-[14px] tracking-[-0.015em] text-[#111827] dark:text-white truncate">
                  {settings.brandName}
                </span>
                <ChevronDown
                  strokeWidth={1.8}
                  className={`w-3.5 h-3.5 shrink-0 text-[#9CA3AF] dark:text-[#6B7280] transition-transform duration-300 ${
                    brandMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <AnimatePresence>
                {brandMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setSidebarBrandMenuOpen(null)}
                    />
                    <motion.div
                      initial={{ opacity: 0, y: -6, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.97 }}
                      transition={LIQUID_SPRING}
                      style={{ transformOrigin: 'top left' }}
                      className="absolute left-0 top-full mt-2 w-52 z-50 rounded-2xl bg-white dark:bg-[#1B1E25] border border-black/[0.08] dark:border-white/[0.1] shadow-[0_14px_34px_-10px_rgba(15,23,42,0.18)] dark:shadow-[0_18px_42px_-12px_rgba(0,0,0,0.65)] p-1.5"
                    >
                      <div className="px-2.5 py-2 border-b border-[#EFEFF1] dark:border-white/[0.07] mb-1">
                        <div className="text-[12px] font-semibold text-[#111827] dark:text-white truncate">
                          {settings.brandName}
                        </div>
                        <div className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] truncate">
                          {isSuperAdmin
                            ? 'Admin Control Center'
                            : isSignedIn
                            ? currentUser?.businessTitle || 'Shop Portal'
                            : 'Foods & Beverages'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSidebarBrandMenuOpen(null);
                          handleNavigate(isSuperAdmin ? 'overview' : 'shop-products');
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[12.5px] font-medium text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-white/[0.07] hover:text-[#111827] dark:hover:text-white transition-colors"
                      >
                        <LayoutDashboard strokeWidth={1.65} className="w-4 h-4 text-[#6B7280]" />
                        <span>{isSuperAdmin ? 'Dashboard Home' : 'Browse Catalog'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSidebarBrandMenuOpen(null);
                          setMobileNavOpen(false);
                          setSearchOpen(true);
                        }}
                        className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-[12.5px] font-medium text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-white/[0.07] hover:text-[#111827] dark:hover:text-white transition-colors"
                      >
                        <span className="flex items-center gap-2.5">
                          <Search strokeWidth={1.65} className="w-4 h-4 text-[#6B7280]" />
                          <span>Quick Search</span>
                        </span>
                        <span className="text-[10px] font-mono-num text-[#9CA3AF]">⌘K</span>
                      </button>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          )}

          {!compact && (
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSidebarBrandMenuOpen(null);
                  setSidebarFilterOpen((v) => {
                    if (v) setSidebarFilter('');
                    return !v;
                  });
                }}
                aria-label="Filter menu"
                aria-expanded={sidebarFilterOpen}
                title="Filter menu"
                className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  sidebarFilterOpen || sidebarFilter
                    ? 'bg-[#F2F3F5] dark:bg-white/[0.09] text-[#111827] dark:text-white'
                    : 'text-[#8B929E] dark:text-[#7E8594] hover:bg-[#F4F5F7] dark:hover:bg-white/[0.06] hover:text-[#111827] dark:hover:text-white'
                }`}
              >
                <Search strokeWidth={1.7} className="w-[15px] h-[15px]" />
              </button>

              {layoutScope === 'mobile' ? (
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation menu"
                  className="lg:hidden w-8 h-8 flex items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F4F5F7] dark:hover:bg-white/[0.06] hover:text-[#111827] dark:hover:text-white transition-colors"
                >
                  <X strokeWidth={1.75} className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSidebarBrandMenuOpen(null);
                    setSidebarUserMenuOpen(null);
                    setSidebarFilterOpen(false);
                    setSidebarFilter('');
                    setSidebarCollapsed(true);
                  }}
                  aria-label="Collapse sidebar"
                  title="Collapse sidebar"
                  className="hidden lg:flex w-7 h-7 items-center justify-center rounded-lg text-[#8B929E] dark:text-[#7E8594] hover:bg-[#F4F5F7] dark:hover:bg-white/[0.06] hover:text-[#111827] dark:hover:text-white transition-colors duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                >
                  <PanelLeft strokeWidth={1.65} className="w-[16px] h-[16px]" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* On-demand collapsible filter input (keeps resting sidebar airy like reference) */}
        <AnimatePresence initial={false}>
          {!compact && sidebarFilterOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.24, ease: LIQUID_EASE }}
              className="overflow-hidden shrink-0"
            >
              <div className="px-3 pt-2.5 pb-1">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={layoutScope === 'desktop' ? sidebarFilterInputRef : undefined}
                    type="text"
                    value={sidebarFilter}
                    onChange={(e) => setSidebarFilter(e.target.value)}
                    placeholder="Filter menu..."
                    aria-label="Filter navigation menu"
                    className="w-full pl-8 pr-7 py-1.5 text-[12.5px] rounded-xl border border-[#EAECEF] dark:border-white/[0.08] bg-[#F7F8FA] dark:bg-white/[0.04] text-[#111827] dark:text-[#F5F5F5] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-black/[0.06] dark:focus:ring-white/[0.1]"
                  />
                  {sidebarFilter && (
                    <button
                      type="button"
                      onClick={() => setSidebarFilter('')}
                      aria-label="Clear filter"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#111827] dark:hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Scrollable Primary Nav Groups */}
        <nav
          data-lenis-prevent
          aria-label="Main navigation"
          className={`flex-1 min-h-0 overflow-y-auto no-scrollbar ${
            compact ? 'px-2 py-3' : 'px-2.5 py-3.5 space-y-5'
          }`}
        >
          {mainNavGroups.length === 0 && !preferenceGroup && (
            <div className="px-3 py-6 text-center text-[12px] text-[#9CA3AF]">
              No matching pages
            </div>
          )}

          {mainNavGroups.map((group, groupIdx) => (
            <div key={group.group}>
              {compact && groupIdx > 0 && (
                <div
                  aria-hidden="true"
                  className="my-2.5 mx-2 h-px bg-[#EFEFF1] dark:bg-white/[0.07]"
                />
              )}
              {!compact && (
                <div className="px-3 pb-1.5 text-[10.5px] font-medium tracking-[0.06em] text-[#9CA3AF] dark:text-[#6B7280] uppercase">
                  {group.group}
                </div>
              )}
              <div className={compact ? 'space-y-1' : 'space-y-0.5'}>
                {group.items.map((item) => renderSidebarNavItem(item, compact, layoutScope))}
              </div>
            </div>
          ))}
        </nav>

        {/* Pinned Bottom Preferences + User Card */}
        <div
          className={`shrink-0 ${
            compact ? 'px-2 pb-2.5 pt-2' : 'px-2.5 pb-2.5 pt-2.5'
          } border-t border-[#EFEFF1] dark:border-white/[0.07] space-y-2.5`}
        >
          {(preferenceGroup || layoutScope === 'mobile' || !isSuperAdmin) && (
            <div>
              {!compact && (
                <div className="px-3 pb-1.5 text-[10.5px] font-medium tracking-[0.06em] text-[#9CA3AF] dark:text-[#6B7280] uppercase">
                  PREFERENCES
                </div>
              )}
              <div className={compact ? 'space-y-1' : 'space-y-0.5'}>
                {preferenceGroup?.items.map((item) =>
                  renderSidebarNavItem(item, compact, layoutScope)
                )}
                {(!isSuperAdmin || layoutScope === 'mobile') && (
                  <button
                    type="button"
                    onClick={(e) => toggleThemeWithReveal(toggleTheme, e)}
                    title={compact ? (theme === 'light' ? 'Dark Mode' : 'Light Mode') : undefined}
                    aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
                    className={`group/nav flex items-center ${
                      compact
                        ? 'mx-auto w-10 h-10 justify-center rounded-[11px]'
                        : 'w-full justify-between gap-2.5 px-3 py-2 min-h-[38px] rounded-[11px] text-[13px]'
                    } font-medium text-[#3F4550] dark:text-[#A1A7B3] hover:bg-[#F4F5F7] dark:hover:bg-white/[0.055] hover:text-[#111827] dark:hover:text-white transition-colors duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {theme === 'light' ? (
                        <Moon
                          strokeWidth={1.55}
                          className="w-[17px] h-[17px] shrink-0 text-[#5A606B] dark:text-[#8B92A0] group-hover/nav:text-[#111827] dark:group-hover/nav:text-white transition-colors duration-500"
                        />
                      ) : (
                        <Sun
                          strokeWidth={1.55}
                          className="w-[17px] h-[17px] shrink-0 text-[#5A606B] dark:text-[#8B92A0] group-hover/nav:text-[#111827] dark:group-hover/nav:text-white transition-colors duration-500"
                        />
                      )}
                      {!compact && (
                        <span className="truncate leading-tight">
                          {theme === 'light' ? 'Dark Mode' : 'Light Mode'}
                        </span>
                      )}
                    </span>
                    {!compact && (
                      <span className="text-[11px] text-[#9CA3AF] dark:text-[#6B7280]">
                        {theme === 'light' ? 'Off' : 'On'}
                      </span>
                    )}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* User Profile Card / Guest Sign-In Card */}
          <div className="relative">
            {isSignedIn ? (
              compact ? (
                <button
                  type="button"
                  onClick={() =>
                    setSidebarUserMenuOpen((prev) => (prev === layoutScope ? null : layoutScope))
                  }
                  title={currentUser?.fullName || 'Account menu'}
                  aria-label="Open account menu"
                  aria-expanded={userMenuOpen}
                  className={`mx-auto w-10 h-10 flex items-center justify-center rounded-[12px] transition-colors duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    userMenuOpen || activeTab === 'admin-profile' || activeTab === 'shop-profile'
                      ? 'ring-2 ring-black/10 dark:ring-white/20'
                      : 'hover:ring-2 hover:ring-black/[0.06] dark:hover:ring-white/10'
                  }`}
                >
                  <UserAvatar
                    src={effectiveCurrentUserAvatar}
                    fallbackSrc={googleAvatarFallback}
                    name={currentUser?.fullName}
                    fallbackName={currentUser?.shopName || currentUser?.email}
                    size="sm"
                    shape="squircle"
                    tone="neutral"
                    className="w-9 h-9 rounded-[10px]"
                  />
                </button>
              ) : (
                <div
                  className={`flex items-center gap-2 p-2 rounded-[16px] border transition-colors duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    activeTab === 'admin-profile' || activeTab === 'shop-profile'
                      ? 'bg-[#F0F1F4] dark:bg-white/[0.08] border-black/[0.06] dark:border-white/[0.1]'
                      : 'bg-[#F7F8FA] dark:bg-white/[0.04] border-black/[0.04] dark:border-white/[0.06] hover:bg-[#F1F2F5] dark:hover:bg-white/[0.065]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSidebarUserMenuOpen(null);
                      handleNavigate(isSuperAdmin ? 'admin-profile' : 'shop-profile');
                    }}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                  >
                    <UserAvatar
                      src={effectiveCurrentUserAvatar}
                      fallbackSrc={googleAvatarFallback}
                      name={currentUser?.fullName}
                      fallbackName={currentUser?.shopName || currentUser?.email}
                      size="sm"
                      shape="squircle"
                      tone="neutral"
                      className="w-9 h-9 rounded-[10px]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-semibold truncate text-[#111827] dark:text-white leading-tight">
                        {currentUser?.fullName || currentUser?.shopName || 'Account'}
                      </div>
                      <div className="text-[11px] text-[#6B7280] dark:text-[#8E95A2] truncate mt-0.5 leading-tight">
                        {currentUser?.email || currentUser?.businessTitle || currentUser?.shopName}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSidebarUserMenuOpen((prev) => (prev === layoutScope ? null : layoutScope))
                    }
                    aria-label="Account options"
                    aria-expanded={userMenuOpen}
                    className="w-7 h-7 shrink-0 flex items-center justify-center rounded-lg text-[#6B7280] dark:text-[#8E95A2] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-[#111827] dark:hover:text-white transition-colors"
                  >
                    <MoreVertical strokeWidth={1.75} className="w-4 h-4" />
                  </button>
                </div>
              )
            ) : compact ? (
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setShowAuthScreen(true);
                }}
                title="Sign In / Register"
                aria-label="Sign In / Register"
                className="mx-auto w-10 h-10 flex items-center justify-center rounded-[12px] bg-[#111827] dark:bg-white text-white dark:text-[#111827] hover:opacity-90 transition-opacity"
              >
                <LogIn strokeWidth={1.8} className="w-4 h-4" />
              </button>
            ) : (
              <div className="flex items-center justify-between gap-2.5 p-2.5 rounded-[16px] bg-[#F7F8FA] dark:bg-white/[0.04] border border-black/[0.04] dark:border-white/[0.06]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-[10px] bg-white dark:bg-white/[0.08] border border-black/[0.05] dark:border-white/[0.08] flex items-center justify-center text-[#5A606B] dark:text-[#D1D5DB] shrink-0">
                    <User strokeWidth={1.65} className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold text-[#111827] dark:text-white truncate leading-tight">
                      Guest Account
                    </div>
                    <div className="text-[11px] text-[#6B7280] dark:text-[#8E95A2] truncate mt-0.5 leading-tight">
                      Sign in to order
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    setShowAuthScreen(true);
                  }}
                  className="shrink-0 px-3 py-1.5 rounded-xl text-[11.5px] font-semibold bg-[#111827] dark:bg-white text-white dark:text-[#111827] hover:opacity-90 transition-opacity"
                >
                  Sign In
                </button>
              </div>
            )}

            {/* Account Dropdown Popover */}
            <AnimatePresence>
              {isSignedIn && userMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setSidebarUserMenuOpen(null)}
                  />
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.96, filter: 'blur(3px)' }}
                    animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, y: 6, scale: 0.97, filter: 'blur(2px)' }}
                    transition={LIQUID_SPRING}
                    style={{ transformOrigin: compact ? 'bottom left' : 'bottom right' }}
                    className={`dropdown-glass-panel absolute z-50 w-52 rounded-2xl p-1.5 ${
                      compact ? 'left-full bottom-0 ml-3' : 'bottom-full right-0 mb-2'
                    }`}
                  >
                    <div className="px-2.5 py-2 border-b border-[#EFEFF1] dark:border-white/[0.07] mb-1">
                      <div className="text-[12px] font-semibold text-[#111827] dark:text-white truncate">
                        {currentUser?.fullName || currentUser?.shopName}
                      </div>
                      <div className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] truncate">
                        {currentUser?.email}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSidebarUserMenuOpen(null);
                        handleNavigate(isSuperAdmin ? 'admin-profile' : 'shop-profile');
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[12.5px] font-medium text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-white/[0.07] hover:text-[#111827] dark:hover:text-white transition-colors"
                    >
                      <User strokeWidth={1.65} className="w-4 h-4 text-[#6B7280]" />
                      <span>{isSuperAdmin ? 'Admin Profile' : 'My Profile'}</span>
                    </button>
                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setSidebarUserMenuOpen(null);
                          handleNavigate('system-settings');
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[12.5px] font-medium text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-white/[0.07] hover:text-[#111827] dark:hover:text-white transition-colors"
                      >
                        <Sliders strokeWidth={1.65} className="w-4 h-4 text-[#6B7280]" />
                        <span>System Settings</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        toggleThemeWithReveal(toggleTheme, e);
                        setSidebarUserMenuOpen(null);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[12.5px] font-medium text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-white/[0.07] hover:text-[#111827] dark:hover:text-white transition-colors"
                    >
                      {theme === 'light' ? (
                        <Moon strokeWidth={1.65} className="w-4 h-4 text-[#6B7280]" />
                      ) : (
                        <Sun strokeWidth={1.65} className="w-4 h-4 text-[#6B7280]" />
                      )}
                      <span>{theme === 'light' ? 'Dark Mode' : 'Light Mode'}</span>
                    </button>
                    <div className="my-1 h-px bg-[#EFEFF1] dark:bg-white/[0.07]" />
                    <button
                      type="button"
                      onClick={() => {
                        setSidebarUserMenuOpen(null);
                        setMobileNavOpen(false);
                        void logout();
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[12.5px] font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/35 transition-colors"
                    >
                      <LogOut strokeWidth={1.65} className="w-4 h-4" />
                      <span>Sign Out</span>
                    </button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    );
  };

  const googleAvatarFallback =
    extractGooglePhotoUrl(auth.currentUser, readCachedGooglePhotoUrl(currentUser?.uid)) ||
    currentUser?.googlePhotoUrl ||
    '';
  const effectiveCurrentUserAvatar = resolveEffectiveAvatarUrl(
    currentUser,
    googleAvatarFallback
  );
  const isMessagesView = activeTab === 'messages' && isSignedIn;
  const hideMobileBottomNav = isMessagesView && (!isSuperAdmin || adminChatThreadOpen);

  return (
    <div
      className={
        isMessagesView
          ? 'relative h-[100dvh] overflow-hidden flex bg-[#F7F8FA] dark:bg-[#0D0E11] text-[#17191C] dark:text-[#F5F5F5]'
          : 'relative min-h-screen flex bg-[#F7F8FA] dark:bg-[#0D0E11] text-[#17191C] dark:text-[#F5F5F5]'
      }
    >
      <div aria-hidden="true" className="liquid-ambient-bg" />
      {!isMessagesView && (
        <LiquidSmoothScroll scrollKey={`${isSuperAdmin ? 'admin' : 'shop'}-${activeTab}`} />
      )}
      {/* Desktop Floating Sidebar */}
      <aside
        className={`relative z-30 hidden lg:flex flex-col shrink-0 sticky top-3 ml-3 my-3 ${
          isMessagesView ? 'h-[calc(100dvh-1.5rem)]' : 'h-[calc(100vh-1.5rem)]'
        } rounded-[24px] bg-white/95 dark:bg-[#14161B]/95 backdrop-blur-xl border border-black/[0.06] dark:border-white/[0.08] shadow-[0_12px_36px_-18px_rgba(15,23,42,0.13),0_2px_8px_-4px_rgba(15,23,42,0.05)] dark:shadow-[0_18px_44px_-16px_rgba(0,0,0,0.68)] transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          sidebarCollapsed ? 'w-[68px]' : 'w-[258px]'
        }`}
      >
        {renderSidebarContent(sidebarCollapsed, 'desktop')}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileNavOpen && (
          <div data-lenis-prevent className="fixed inset-0 z-50 lg:hidden flex p-2.5">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.24, ease: LIQUID_EASE }}
              className="fixed inset-0 bg-black/35 dark:bg-black/60 backdrop-blur-[4px]"
              onClick={() => setMobileNavOpen(false)}
            />
            <motion.aside
              data-lenis-prevent
              initial={{ x: -300, opacity: 0.8 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -300, opacity: 0.8 }}
              transition={LIQUID_SPRING}
              className="relative z-10 w-[280px] max-w-[85vw] h-full rounded-[24px] bg-white dark:bg-[#14161B] border border-black/[0.07] dark:border-white/[0.09] shadow-[0_24px_60px_-16px_rgba(15,23,42,0.28)] dark:shadow-[0_24px_64px_-14px_rgba(0,0,0,0.75)] overflow-hidden"
            >
              {renderSidebarContent(false, 'mobile')}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Column */}
      <div className="relative z-10 flex-1 min-w-0 min-h-0 flex flex-col">
        <header
          className={`flex sticky top-2.5 lg:top-3 z-30 mx-2.5 sm:mx-4 lg:mx-6 mt-2.5 lg:mt-3 rounded-[20px] lg:rounded-[24px] bg-white/95 dark:bg-[#14161B]/95 backdrop-blur-xl border border-black/[0.06] dark:border-white/[0.08] shadow-[0_10px_32px_-16px_rgba(15,23,42,0.12),0_2px_6px_-2px_rgba(15,23,42,0.04)] dark:shadow-[0_16px_42px_-16px_rgba(0,0,0,0.65)] px-3.5 sm:px-5 ${
            isMessagesView && isSuperAdmin ? 'h-[54px] md:h-[60px] mb-2' : 'h-[56px] sm:h-[60px]'
          } items-center justify-between gap-2 sm:gap-3 shrink-0`}
        >
          <LiquidScrollProgress />
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 shrink-0 md:flex-1">
            <BrandLogo
              src={settings.logoUrl}
              brandName={settings.brandName}
              size="sm"
              className="flex lg:hidden shrink-0 max-h-8 sm:max-h-9 max-w-[84px] sm:max-w-[116px]"
            />
            <div className="min-w-0 hidden md:block">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={activeNavLabel}
                  initial={{ opacity: 0, y: 6, filter: 'blur(3px)' }}
                  animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, y: -5, filter: 'blur(2px)' }}
                  transition={{ duration: 0.2, ease: LIQUID_EASE }}
                  className="font-display text-[14.5px] font-semibold tracking-[-0.015em] text-[#111827] dark:text-white truncate leading-tight"
                >
                  {activeNavLabel}
                </motion.div>
              </AnimatePresence>
              <div className="text-[11px] text-[#6B7280] dark:text-[#8E95A2] truncate mt-0.5 leading-tight">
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
              className="inline-flex items-center justify-center gap-2 px-0 md:px-3.5 min-h-[36px] min-w-[36px] md:min-h-[38px] md:min-w-[38px] text-[12.5px] font-medium text-[#3F4550] dark:text-[#D1D5DB] rounded-full bg-[#F4F5F7] dark:bg-white/[0.06] border border-black/[0.04] dark:border-white/[0.06] hover:bg-[#ECEEEF] dark:hover:bg-white/[0.1] whitespace-nowrap hover:text-[#111827] dark:hover:text-white transition-colors duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
            >
              <Search strokeWidth={1.7} className="w-[15px] h-[15px] md:w-3.5 md:h-3.5 shrink-0" />
              <span className="hidden sm:inline">Search...</span>
              <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded-full bg-white dark:bg-[#1F232B] border border-black/[0.05] dark:border-white/[0.08] text-[10px] font-sans font-medium leading-none tracking-normal text-[#6B7280] dark:text-[#9CA3AF] whitespace-nowrap shrink-0">
                Ctrl K
              </kbd>
            </button>

            {isSuperAdmin && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAccentMenuOpen((v) => !v)}
                  aria-label="Change accent color"
                  aria-expanded={accentMenuOpen}
                  className="min-h-[36px] min-w-[36px] md:min-h-[38px] md:min-w-[38px] px-2 md:px-2.5 flex items-center justify-center gap-1.5 rounded-full bg-[#F4F5F7] dark:bg-white/[0.06] border border-black/[0.04] dark:border-white/[0.06] hover:bg-[#ECEEEF] dark:hover:bg-white/[0.1] transition-colors duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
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
                        className="absolute right-0 mt-2.5 w-64 z-50 liquid-glass-panel rounded-2xl p-4 space-y-3"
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
                data-cart-target="true"
                onClick={() => handleNavigate('shop-cart')}
                aria-label="Open shopping cart"
                className="hidden md:flex relative min-h-[38px] min-w-[38px] items-center justify-center rounded-full bg-[#F4F5F7] dark:bg-white/[0.06] border border-black/[0.04] dark:border-white/[0.06] hover:bg-[#ECEEEF] dark:hover:bg-white/[0.1] text-[#3F4550] dark:text-[#E5E7EB] hover:text-[#111827] dark:hover:text-white transition-colors duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
              >
                <ShoppingCart strokeWidth={1.7} className="w-[17px] h-[17px]" />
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
              onClick={(e) => toggleThemeWithReveal(toggleTheme, e)}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              className="hidden sm:flex min-h-[38px] min-w-[38px] items-center justify-center rounded-full bg-[#F4F5F7] dark:bg-white/[0.06] border border-black/[0.04] dark:border-white/[0.06] hover:bg-[#ECEEEF] dark:hover:bg-white/[0.1] text-[#3F4550] dark:text-[#E5E7EB] hover:text-[#111827] dark:hover:text-white transition-colors duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] overflow-hidden"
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
                className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 min-h-[34px] md:min-h-[38px] rounded-full text-[11.5px] sm:text-xs font-semibold text-[var(--accent-foreground)] bg-[var(--accent)] hover:opacity-90 whitespace-nowrap shrink-0 transition-opacity"
              >
                <LogIn className="w-3.5 h-3.5 hidden md:block" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </header>

        <main
          className={
            isMessagesView
              ? isSuperAdmin
                ? `flex-1 flex flex-col w-full max-w-none mx-auto min-w-0 min-h-0 p-0 ${
                    hideMobileBottomNav
                      ? 'pb-0'
                      : 'pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))]'
                  } md:p-0 overflow-hidden`
                : 'flex-1 flex flex-col md:justify-center w-full max-w-[1600px] mx-auto min-w-0 min-h-0 p-0 md:p-5 lg:p-6 overflow-hidden'
              : 'flex-1 p-3.5 sm:p-6 lg:p-8 pb-[calc(6.25rem+env(safe-area-inset-bottom,0px))] md:pb-8 max-w-[1600px] w-full mx-auto min-w-0'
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
                      isSuperAdmin ? '' : 'md:justify-center'
                    } min-h-0 w-full h-full`
                  : 'liquid-page-stage'
              }
            >
              <Suspense fallback={<RouteLoadingFallback />}>
                {renderContent()}
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </main>

        <LiquidBackToTop hidden={isMessagesView} />

        {/* Floating Mobile Bottom Navigation with expandable "+" grid */}
        {!hideMobileBottomNav &&
          (() => {
            const primaryItems = isSuperAdmin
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
                ];
            const primaryIds = new Set(primaryItems.map((i) => i.id));
            const otherItems = (isSuperAdmin ? adminNavGroups : shopNavGroups)
              .flatMap((g) => g.items)
              .filter((item) => !primaryIds.has(item.id));
            return (
              <MobileFloatingBottomNav
                primaryItems={primaryItems}
                otherItems={otherItems}
                activeTab={activeTab}
                cartSignature={cartSignature}
                onNavigate={handleNavigate}
              />
            );
          })()}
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
      {isSuperAdmin && (
        <Suspense fallback={null}>
          <AdminLowStockAlertModal onNavigate={handleNavigate} />
        </Suspense>
      )}

      {/* Smooth Animated Brand Startup Splash */}
      <BrandStartupSplash
        visible={showStartupSplash}
        brandName={settings.brandName}
        tagline={settings.tagline}
        logoUrl={settings.logoUrl}
      />

      {/* Non-blocking curved arc thumbnail portal for Add-to-Cart feedback */}
      <FlyingCartOverlay />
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
