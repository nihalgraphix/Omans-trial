import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BarChart3,
  BookOpen,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Edit3,
  FileText,
  Layers,
  MapPin,
  MessageSquare,
  Navigation,
  Package,
  Phone,
  RefreshCw,
  Save,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  Truck,
  Upload,
  User,
  X,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { auth } from '../../firebase/config';
import { ROLE_CONFIGS } from '../../types';
import { formatCurrency } from '../../utils/accounting';
import { computeShopPendingDuesSummary } from '../../utils/shopDues';
import { generateOrderInvoicePdf } from '../../utils/pdf';
import {
  compressAvatarFile,
  computeDistanceKm,
  computeProfileCompletion,
  extractGooglePhotoUrl,
  readCachedGooglePhotoUrl,
  resolveEffectiveAvatarUrl,
  validateAvatarUrl,
} from '../../utils/profileUtils';
import { DEFAULT_DEPOT_ADDRESS, DEFAULT_MAP_COORDS } from '../../utils/mapLocation';
import { DeliveryLocationPicker } from '../maps/GoogleMapsWidgets';
import { ClearCacheControl } from '../ui/ClearCacheControl';
import { StatusText, UserAvatar } from '../ui/Primitives';
import { LIQUID_SPRING, TAB_PANEL_TRANSITION } from '../../utils/liquidMotion';

export type ProfileTab = 'overview' | 'map' | 'edit' | 'account';

interface UserProfileHubProps {
  onNavigate?: (tab: string) => void;
  initialTab?: ProfileTab;
  initialTabKey?: number;
}

export function UserProfileHub({
  onNavigate,
  initialTab,
  initialTabKey,
}: UserProfileHubProps) {
  const {
    currentUser,
    isSuperAdmin,
    settings,
    orders,
    users,
    products,
    completeShopProfile,
    syncGoogleProfilePhoto,
    updateSiteSettings,
    addToCart,
    notifyToast,
  } = useApp();

  const [activeTab, setActiveTab] = useState<ProfileTab>(initialTab || 'overview');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab, initialTabKey]);
  const [inlineEditingName, setInlineEditingName] = useState(false);
  const [inlineNameDraft, setInlineNameDraft] = useState(currentUser?.fullName || '');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingMap, setSavingMap] = useState(false);
  const [avatarUrlInput, setAvatarUrlInput] = useState(currentUser?.avatarUrl || '');
  const [photoError, setPhotoError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [form, setForm] = useState({
    fullName: currentUser?.fullName || '',
    shopName: currentUser?.shopName || '',
    ownerName: currentUser?.ownerName || currentUser?.fullName || '',
    phone: currentUser?.phone || '',
    contactPerson: currentUser?.contactPerson || currentUser?.fullName || '',
    gstNumber: currentUser?.gstNumber || '',
    businessReg: currentUser?.businessReg || '',
    shopAddress: currentUser?.shopAddress || '',
    deliveryAddress: isSuperAdmin
      ? settings.businessAddress || currentUser?.deliveryAddress || DEFAULT_DEPOT_ADDRESS
      : currentUser?.deliveryAddress || '',
    deliveryLat: isSuperAdmin
      ? settings.depotLat ?? DEFAULT_MAP_COORDS.lat
      : currentUser?.deliveryLat ?? settings.depotLat ?? DEFAULT_MAP_COORDS.lat,
    deliveryLng: isSuperAdmin
      ? settings.depotLng ?? DEFAULT_MAP_COORDS.lng
      : currentUser?.deliveryLng ?? settings.depotLng ?? DEFAULT_MAP_COORDS.lng,
    avatarUrl: currentUser?.avatarUrl || '',
    notifyOrders: currentUser?.notifyOrders ?? true,
    notifyPayments: currentUser?.notifyPayments ?? true,
    notifyChat: currentUser?.notifyChat ?? true,
  });

  // Keep form synced when currentUser or depot settings update from Firestore
  useEffect(() => {
    if (!currentUser) return;
    const resolvedPhoto = resolveEffectiveAvatarUrl(
      currentUser,
      extractGooglePhotoUrl(auth.currentUser, readCachedGooglePhotoUrl(currentUser.uid))
    );
    setInlineNameDraft(currentUser.fullName || '');
    setAvatarUrlInput(resolvedPhoto);
    setForm((prev) => ({
      ...prev,
      fullName: currentUser.fullName || prev.fullName,
      shopName: currentUser.shopName || '',
      ownerName: currentUser.ownerName || currentUser.fullName || '',
      phone: currentUser.phone || '',
      contactPerson: currentUser.contactPerson || currentUser.fullName || '',
      gstNumber: currentUser.gstNumber || '',
      businessReg: currentUser.businessReg || '',
      shopAddress: currentUser.shopAddress || '',
      deliveryAddress: isSuperAdmin
        ? settings.businessAddress || currentUser.deliveryAddress || DEFAULT_DEPOT_ADDRESS
        : currentUser.deliveryAddress || '',
      deliveryLat: isSuperAdmin
        ? settings.depotLat ?? DEFAULT_MAP_COORDS.lat
        : currentUser.deliveryLat ?? settings.depotLat ?? DEFAULT_MAP_COORDS.lat,
      deliveryLng: isSuperAdmin
        ? settings.depotLng ?? DEFAULT_MAP_COORDS.lng
        : currentUser.deliveryLng ?? settings.depotLng ?? DEFAULT_MAP_COORDS.lng,
      avatarUrl: resolvedPhoto,
      notifyOrders: currentUser.notifyOrders ?? true,
      notifyPayments: currentUser.notifyPayments ?? true,
      notifyChat: currentUser.notifyChat ?? true,
    }));
  }, [currentUser, isSuperAdmin, settings.businessAddress, settings.depotLat, settings.depotLng]);

  // System-connected metrics
  const roleCfg = ROLE_CONFIGS[currentUser?.role || 'shop'] || ROLE_CONFIGS.shop;
  const activeShopOrders = useMemo(
    () => orders.filter((o) => !['Rejected', 'Cancelled', 'Returned'].includes(o.status)),
    [orders]
  );
  const totalSpend = useMemo(
    () => activeShopOrders.reduce((s, o) => s + o.grandTotal, 0),
    [activeShopOrders]
  );
  const duesSummary = useMemo(
    () => computeShopPendingDuesSummary(orders, currentUser?.creditLimit || 0),
    [orders, currentUser?.creditLimit]
  );
  const outstandingDue = duesSummary.totalDue;
  const creditLimit = currentUser?.creditLimit || 0;
  const availableCredit = duesSummary.availableCredit;
  const creditUtilPct = duesSummary.creditUtilizationPct;

  const shopUsersCount = useMemo(
    () => users.filter((u) => u.role !== 'super_admin').length,
    [users]
  );
  const activeProductsCount = useMemo(
    () => products.filter((p) => !p.archived && p.enabled).length,
    [products]
  );
  const pendingOrdersCount = useMemo(
    () => orders.filter((o) => o.status === 'Pending' || o.status === 'Amendment Requested').length,
    [orders]
  );

  const savedLists = currentUser?.savedLists || [];
  const completion = useMemo(() => computeProfileCompletion(currentUser), [currentUser]);
  const distanceFromDepotKm = useMemo(
    () =>
      computeDistanceKm(
        settings.depotLat ?? DEFAULT_MAP_COORDS.lat,
        settings.depotLng ?? DEFAULT_MAP_COORDS.lng,
        form.deliveryLat,
        form.deliveryLng
      ),
    [settings.depotLat, settings.depotLng, form.deliveryLat, form.deliveryLng]
  );

  const googlePhotoCandidate = (
    extractGooglePhotoUrl(auth.currentUser, readCachedGooglePhotoUrl(currentUser?.uid)) ||
    currentUser?.googlePhotoUrl ||
    ''
  ).trim();
  const displayAvatar = resolveEffectiveAvatarUrl(
    {
      avatarUrl: form.avatarUrl || currentUser?.avatarUrl,
      googlePhotoUrl: googlePhotoCandidate,
      avatarCustomized: currentUser?.avatarCustomized,
    },
    googlePhotoCandidate
  );

  const handlePhotoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError(null);
    setUploadingPhoto(true);
    try {
      const compressedDataUrl = await compressAvatarFile(file, 256, 0.82);
      const check = validateAvatarUrl(compressedDataUrl);
      if (!check.valid) {
        setPhotoError(check.error || 'Invalid profile image.');
        return;
      }
      setForm((prev) => ({ ...prev, avatarUrl: check.normalized }));
      setAvatarUrlInput(check.normalized);
      await completeShopProfile({
        ...form,
        avatarUrl: check.normalized,
        avatarCustomized: true,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to process image.';
      setPhotoError(msg);
      notifyToast('error', msg);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleApplyAvatarUrl = async () => {
    setPhotoError(null);
    const check = validateAvatarUrl(avatarUrlInput);
    if (!check.valid) {
      setPhotoError(check.error || 'Please enter a valid image URL.');
      return;
    }
    setUploadingPhoto(true);
    try {
      setForm((prev) => ({ ...prev, avatarUrl: check.normalized }));
      await completeShopProfile({
        ...form,
        avatarUrl: check.normalized,
        avatarCustomized: check.normalized !== googlePhotoCandidate,
      });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSyncGooglePhotoNow = async () => {
    setPhotoError(null);
    setUploadingPhoto(true);
    try {
      await syncGoogleProfilePhoto();
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleUseGooglePhoto = async () => {
    if (!googlePhotoCandidate) {
      await handleSyncGooglePhotoNow();
      return;
    }
    setPhotoError(null);
    setUploadingPhoto(true);
    try {
      setForm((prev) => ({ ...prev, avatarUrl: googlePhotoCandidate }));
      setAvatarUrlInput(googlePhotoCandidate);
      await completeShopProfile({
        ...form,
        avatarUrl: googlePhotoCandidate,
        googlePhotoUrl: googlePhotoCandidate,
        avatarCustomized: false,
      });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setPhotoError(null);
    setUploadingPhoto(true);
    try {
      const nextUrl = googlePhotoCandidate || '';
      setForm((prev) => ({ ...prev, avatarUrl: nextUrl }));
      setAvatarUrlInput(nextUrl);
      await completeShopProfile({ ...form, avatarUrl: nextUrl, avatarCustomized: false });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleInlineNameSave = async () => {
    const trimmed = inlineNameDraft.trim();
    if (trimmed.length < 2) {
      notifyToast('error', 'Name must be at least 2 characters.');
      return;
    }
    setSavingProfile(true);
    try {
      setForm((prev) => ({ ...prev, fullName: trimmed }));
      await completeShopProfile({ ...form, fullName: trimmed });
      setInlineEditingName(false);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveFullProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.fullName.trim().length < 2) {
      notifyToast('error', 'Please enter your full name.');
      return;
    }
    const avatarCheck = validateAvatarUrl(form.avatarUrl);
    if (!avatarCheck.valid) {
      setPhotoError(avatarCheck.error || 'Invalid profile photo.');
      return;
    }
    setSavingProfile(true);
    try {
      await completeShopProfile({
        ...form,
        fullName: form.fullName.trim(),
        avatarUrl: avatarCheck.normalized,
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveMapLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMap(true);
    try {
      if (isSuperAdmin) {
        await updateSiteSettings({
          businessAddress: form.deliveryAddress.trim() || settings.businessAddress,
          depotLat: form.deliveryLat,
          depotLng: form.deliveryLng,
        });
        await completeShopProfile({
          ...form,
          deliveryAddress: form.deliveryAddress.trim(),
          deliveryLat: form.deliveryLat,
          deliveryLng: form.deliveryLng,
        });
      } else {
        await completeShopProfile({
          ...form,
          shopAddress: form.shopAddress.trim(),
          deliveryAddress: form.deliveryAddress.trim(),
          deliveryLat: form.deliveryLat,
          deliveryLng: form.deliveryLng,
        });
      }
    } finally {
      setSavingMap(false);
    }
  };

  const recentOrders = useMemo(() => orders.slice(0, 6), [orders]);

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Hidden File Input for Avatar Upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        onChange={(e) => void handlePhotoFileSelected(e)}
        className="hidden"
        aria-label="Upload profile picture"
      />

      {/* Editorial Portfolia-Inspired Profile Card Shell */}
      <div className="card-shell overflow-hidden">
        {/* Soft Luminous Mesh Gradient Cover Banner */}
        <div
          className="relative h-32 sm:h-44 w-full overflow-hidden"
          style={{
            background:
              'radial-gradient(62% 110% at 28% 85%, var(--accent-ring) 0%, transparent 65%), radial-gradient(50% 95% at 78% 15%, rgba(236, 72, 153, 0.16) 0%, transparent 62%), linear-gradient(125deg, var(--accent-soft) 0%, rgba(247, 248, 250, 0.4) 55%, rgba(255, 255, 255, 0.08) 100%)',
          }}
        >
          <div className="absolute inset-0 bg-gradient-to-t from-white/75 via-transparent to-transparent dark:from-[#191B20]/90" />
          <div className="relative z-10 h-full px-5 sm:px-8 py-4 flex items-start justify-between gap-3">
            <div className="text-xs font-medium text-[#525866] dark:text-[#D1D5DB]">
              {settings.brandName} · {isSuperAdmin ? 'Executive Account' : 'Verified Partner Profile'}
            </div>
            {!isSuperAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab(completion.missing.includes('Pinned Map Coordinates') ? 'map' : 'edit')}
                className="text-xs font-medium text-[#17191C] dark:text-[#F5F5F5] bg-white/95 dark:bg-[#191B20]/95 px-3 py-1.5 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)] transition-colors tabular-nums"
              >
                Profile {completion.percent}% Complete
              </button>
            )}
          </div>
        </div>

        {/* Overlapping Squircle Avatar + Identity + System Metrics Row */}
        <div className="px-5 sm:px-8 pb-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            {/* Left Cluster: Avatar + Name + Bio + Actions */}
            <div className="flex flex-col sm:flex-row sm:items-end gap-4 sm:gap-6 min-w-0">
              {/* Squircle Portrait Avatar (matches reference) */}
              <div className="relative -mt-14 sm:-mt-20 shrink-0 self-start">
                <div className="w-24 h-24 sm:w-36 sm:h-36 rounded-2xl overflow-hidden ring-[5px] ring-white dark:ring-[#191B20] shadow-lg bg-[#F0F2F6] dark:bg-[#22252B] flex items-center justify-center">
                  <UserAvatar
                    src={displayAvatar}
                    fallbackSrc={googlePhotoCandidate}
                    name={currentUser?.fullName}
                    fallbackName={currentUser?.shopName || currentUser?.email}
                    size="hero"
                    shape="squircle"
                    tone="accent"
                    className="border-0"
                  />
                </div>
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Change profile picture"
                  title="Upload new profile picture"
                  className="absolute -bottom-1.5 -right-1.5 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] ring-[3px] ring-white dark:ring-[#191B20] shadow-md flex items-center justify-center hover:scale-105 active:scale-95 transition-transform disabled:opacity-60"
                >
                  {uploadingPhoto ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Camera className="w-4 h-4" />
                  )}
                </button>
              </div>

              {/* Name, Inline Edit, Role Tag, Location & CTA Buttons */}
              <div className="space-y-2.5 min-w-0 pt-1 sm:pb-1">
                {inlineEditingName ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={inlineNameDraft}
                      onChange={(e) => setInlineNameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleInlineNameSave();
                        if (e.key === 'Escape') {
                          setInlineEditingName(false);
                          setInlineNameDraft(currentUser?.fullName || '');
                        }
                      }}
                      autoFocus
                      aria-label="Edit display name"
                      className="px-3 py-1.5 text-lg font-display font-bold rounded-xl border border-[var(--accent)] bg-white dark:bg-[#101114] min-w-[180px]"
                    />
                    <button
                      type="button"
                      disabled={savingProfile}
                      onClick={() => void handleInlineNameSave()}
                      aria-label="Save display name"
                      className="min-h-[38px] min-w-[38px] rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] flex items-center justify-center"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setInlineEditingName(false);
                        setInlineNameDraft(currentUser?.fullName || '');
                      }}
                      aria-label="Cancel name edit"
                      className="min-h-[38px] min-w-[38px] rounded-xl border border-[#E9EBEF] dark:border-[#30333A] flex items-center justify-center text-[#858B95]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="text-2xl sm:text-[28px] font-display font-bold tracking-tight leading-tight truncate">
                      {currentUser?.fullName || 'Account User'}
                    </h1>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] whitespace-nowrap">
                      {isSuperAdmin ? 'ADMIN' : roleCfg.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setInlineNameDraft(currentUser?.fullName || '');
                        setInlineEditingName(true);
                      }}
                      aria-label="Quick edit name"
                      title="Edit display name"
                      className="p-1.5 rounded-lg text-[#858B95] hover:text-[#17191C] dark:hover:text-white hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div className="space-y-0.5 text-sm text-[#525866] dark:text-[#A1A5AE]">
                  <p className="truncate">
                    {currentUser?.shopName || (isSuperAdmin ? `${settings.brandName} Headquarters` : 'Shop Partner')}
                    {' · '}
                    {roleCfg.creditTermsLabel}
                  </p>
                  <p className="flex items-center gap-1.5 text-xs sm:text-sm truncate">
                    <MapPin className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                    <span className="truncate">
                      {form.deliveryAddress
                        ? form.deliveryAddress
                        : isSuperAdmin
                        ? 'Pin central warehouse coordinates on Google Maps'
                        : 'Set your exact shop delivery pin on Google Maps'}
                    </span>
                    {!isSuperAdmin && distanceFromDepotKm > 0 && (
                      <span className="text-xs font-mono-num text-[#858B95] shrink-0">
                        · {distanceFromDepotKm} km from hub
                      </span>
                    )}
                  </p>
                </div>

                {/* Primary & Secondary Action Buttons (matching Follow + Get in touch in reference) */}
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('edit')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 transition-opacity whitespace-nowrap"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit Profile</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('map')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-semibold border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] transition-colors whitespace-nowrap"
                  >
                    <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span>{isSuperAdmin ? 'Set Depot Map' : 'Pin Shop Location'}</span>
                  </button>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate(isSuperAdmin ? 'routes' : 'messages')}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl text-xs sm:text-sm font-medium border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] transition-colors whitespace-nowrap"
                    >
                      {isSuperAdmin ? (
                        <>
                          <Truck className="w-3.5 h-3.5 text-[#858B95]" />
                          <span>Routes</span>
                        </>
                      ) : (
                        <>
                          {settings.adminAvatarUrl ? (
                            <UserAvatar
                              src={settings.adminAvatarUrl}
                              name={settings.adminDisplayName || settings.brandName}
                              size="xs"
                              tone="accent"
                            />
                          ) : (
                            <MessageSquare className="w-3.5 h-3.5 text-[#858B95]" />
                          )}
                          <span>
                            Message {settings.adminDisplayName ? settings.adminDisplayName.split(' ')[0] : 'Desk'}
                          </span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Right Cluster: 3 Real System Seals + 3 Bold Tabular Metrics (matches reference) */}
            <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-4 pt-3 lg:pt-0 border-t lg:border-t-0 border-[#E9EBEF] dark:border-[#30333A] shrink-0">
              {/* 3 Real System Seals */}
              <div className="flex items-center gap-2">
                <div
                  title={isSuperAdmin ? 'Active Registered Shops' : 'Total Wholesale Orders'}
                  className="w-9 h-9 rounded-full bg-[#F97316] text-white flex items-center justify-center text-xs font-mono-num font-bold shadow-xs"
                >
                  {isSuperAdmin ? shopUsersCount : activeShopOrders.length}
                </div>
                <div
                  title={isSuperAdmin ? 'Pending Orders' : 'Saved Reorder Lists'}
                  className="w-9 h-9 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] flex items-center justify-center text-xs font-mono-num font-bold shadow-xs"
                >
                  {isSuperAdmin ? pendingOrdersCount : savedLists.length}
                </div>
                <div
                  title={
                    isSuperAdmin
                      ? 'Active Catalog SKUs'
                      : roleCfg.discountBonusPct > 0
                      ? `${roleCfg.discountBonusPct}% Partner Tier Discount`
                      : 'Profile Completion Score'
                  }
                  className="w-9 h-9 rounded-full bg-[#17191C] text-white dark:bg-[#F5F5F5] dark:text-[#101114] flex items-center justify-center text-[11px] font-mono-num font-bold shadow-xs"
                >
                  {isSuperAdmin
                    ? activeProductsCount
                    : roleCfg.discountBonusPct > 0
                    ? `${roleCfg.discountBonusPct}%`
                    : `${completion.percent}%`}
                </div>
              </div>

              {/* 3 Bold Tabular Headline Stats */}
              <div className="grid grid-cols-3 gap-5 sm:gap-7 text-left lg:text-right">
                {isSuperAdmin ? (
                  <>
                    <div>
                      <div className="text-[11px] text-[#858B95]">Shops</div>
                      <div className="text-xl sm:text-2xl font-display font-bold tabular-nums">
                        {shopUsersCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#858B95]">Orders</div>
                      <div className="text-xl sm:text-2xl font-display font-bold tabular-nums">
                        {orders.length}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#858B95]">Products</div>
                      <div className="text-xl sm:text-2xl font-display font-bold tabular-nums">
                        {activeProductsCount}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <div className="text-[11px] text-[#858B95]">Orders</div>
                      <div className="text-xl sm:text-2xl font-display font-bold tabular-nums">
                        {activeShopOrders.length}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#858B95]">Total Spend</div>
                      <div className="text-xl sm:text-2xl font-display font-bold tabular-nums">
                        {formatCurrency(totalSpend, settings.currencySymbol)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#858B95]">
                        {creditLimit > 0 ? 'Avail. Credit' : 'Balance Due'}
                      </div>
                      <div className="text-xl sm:text-2xl font-display font-bold tabular-nums">
                        {formatCurrency(
                          creditLimit > 0 ? availableCredit : outstandingDue,
                          settings.currencySymbol
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Rounded Liquid Pill Tab Navigation */}
          <div className="mt-6 max-w-full overflow-x-auto no-scrollbar">
            <div
              role="tablist"
              aria-label="Profile sections"
              className="inline-flex items-center p-1 rounded-full bg-[#EFEFF2] dark:bg-[#1E2128] gap-0.5"
            >
              {(
                [
                  {
                    id: 'overview',
                    label: isSuperAdmin ? 'Workspace' : 'Orders & Lists',
                    count: isSuperAdmin ? orders.length : orders.length + savedLists.length,
                  },
                  {
                    id: 'map',
                    label: isSuperAdmin ? 'Depot Map' : 'Delivery Map',
                  },
                  {
                    id: 'edit',
                    label: 'Edit Profile',
                  },
                  {
                    id: 'account',
                    label: isSuperAdmin ? 'Security' : 'Account & Credit',
                  },
                ] as { id: ProfileTab; label: string; count?: number }[]
              ).map((t) => {
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(t.id)}
                    className={`relative px-4 py-2 text-xs font-semibold rounded-full whitespace-nowrap transition-colors flex items-center gap-1.5 ${
                      active
                        ? 'text-[var(--accent-foreground)]'
                        : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#17191C] dark:hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="profile-active-tab-pill"
                        transition={LIQUID_SPRING}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-full bg-[var(--accent)] shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{t.label}</span>
                    {typeof t.count === 'number' && t.count > 0 && (
                      <span
                        className={`relative z-10 text-[10px] font-mono-num px-1.5 py-0.5 rounded-full ${
                          active
                            ? 'bg-white/20 text-[var(--accent-foreground)]'
                            : 'bg-white dark:bg-[#2A2E37] text-[#5B606A] dark:text-[#C4C8D0]'
                        }`}
                      >
                        {t.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={TAB_PANEL_TRANSITION.initial}
          animate={TAB_PANEL_TRANSITION.animate}
          exit={TAB_PANEL_TRANSITION.exit}
        >
      {/* TAB 1: OVERVIEW (3-Column Showcase Grid connected to the entire Oman's system) */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {!isSuperAdmin ? (
            <>
              {/* Quick System Hub Shortcuts */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  {
                    label: 'Browse Foods & Beverages',
                    sub: `${activeProductsCount} active SKUs`,
                    icon: Package,
                    tab: 'shop-products',
                  },
                  {
                    label: 'Pending Dues',
                    sub: outstandingDue > 0 ? `${formatCurrency(outstandingDue, settings.currencySymbol)} due` : 'All settled',
                    icon: CreditCard,
                    tab: 'shop-dues',
                  },
                  {
                    label: 'Tax Invoices',
                    sub: `${orders.length} order bills`,
                    icon: FileText,
                    tab: 'shop-invoices',
                  },
                  {
                    label: 'Spend Analytics',
                    sub: 'Trends & categories',
                    icon: BarChart3,
                    tab: 'shop-analytics',
                  },
                ].map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.tab}
                      type="button"
                      onClick={() => onNavigate?.(card.tab)}
                      className="card-shell p-4 text-left hover:border-[var(--accent)] transition-colors flex items-start gap-3"
                    >
                      <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{card.label}</div>
                        <div className="text-[11px] text-[#858B95] truncate mt-0.5">{card.sub}</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 3-Column Showcase Cards: Recent Wholesale Orders (echoing reference bottom showcase grid) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-display font-semibold">Recent Orders</h2>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => onNavigate('shop-orders')}
                      className="text-xs font-semibold text-[var(--accent)] hover:underline"
                    >
                      View all orders
                    </button>
                  )}
                </div>

                {recentOrders.length === 0 ? (
                  <div className="card-shell p-8 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-[#F7F8FA] dark:bg-[#22252B] text-[#858B95] flex items-center justify-center mx-auto">
                      <ShoppingBag className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold">No wholesale orders placed yet</h3>
                      <p className="text-xs text-[#858B95] max-w-md mx-auto">
                        Pin your exact delivery gate in the Delivery Map tab, then browse Oman's Foods & Beverages to submit your first order.
                      </p>
                    </div>
                    <div className="flex flex-wrap justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onNavigate?.('shop-products')}
                        className="px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)]"
                      >
                        Browse Products
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('map')}
                        className="px-4 py-2 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A]"
                      >
                        Set Delivery Pin
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {recentOrders.map((order) => (
                      <div key={order.id} className="card-shell overflow-hidden flex flex-col justify-between">
                        {/* Clean Tinted Card Preview Header */}
                        <div className="p-4 bg-[#F7F8FA] dark:bg-[#14161B] border-b border-[#E9EBEF] dark:border-[#30333A] space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-num text-xs font-semibold">
                              {order.orderNumber}
                            </span>
                            <StatusText status={order.status} />
                          </div>
                          <div className="text-2xl font-display font-bold tabular-nums">
                            {formatCurrency(order.grandTotal, settings.currencySymbol)}
                          </div>
                          <div className="text-[11px] text-[#858B95] flex items-center gap-2">
                            <span>{order.items.length} line items</span>
                            <span aria-hidden="true">·</span>
                            <span>{new Date(order.createdAt).toLocaleDateString()}</span>
                          </div>
                        </div>

                        <div className="p-4 space-y-3">
                          <div className="text-xs text-[#525866] dark:text-[#A1A5AE] truncate flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-[#858B95] shrink-0" />
                            <span className="truncate">{order.deliveryAddress}</span>
                          </div>
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                order.items.forEach((item) => addToCart(item.productId, item.quantity));
                                notifyToast('success', `Added ${order.items.length} items from ${order.orderNumber} to cart.`);
                                onNavigate?.('shop-cart');
                              }}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95"
                            >
                              <ShoppingCart className="w-3.5 h-3.5" />
                              <span>Reorder</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => generateOrderInvoicePdf(order, settings, currentUser)}
                              aria-label={`Download invoice for ${order.orderNumber}`}
                              className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>PDF</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Saved Reorder Templates */}
              {savedLists.length > 0 && (
                <div className="space-y-3">
                  <h2 className="text-base font-display font-semibold">Saved Reorder Lists</h2>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {savedLists.map((list) => (
                      <div key={list.id} className="card-shell p-4 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{list.name}</div>
                          <div className="text-xs text-[#858B95]">{list.items.length} products saved</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            list.items.forEach((item) => addToCart(item.productId, item.quantity));
                            notifyToast('success', `Loaded "${list.name}" into your cart.`);
                            onNavigate?.('shop-cart');
                          }}
                          className="px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-foreground)] transition-colors shrink-0"
                        >
                          Load Cart
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Super Admin Connected Control Cards */
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                {
                  title: 'Incoming Shop Orders',
                  metric: `${pendingOrdersCount} pending`,
                  desc: 'Approve, pack, dispatch, and track live wholesale orders.',
                  icon: ShoppingBag,
                  tab: 'orders',
                },
                {
                  title: 'Registered Shops',
                  metric: `${shopUsersCount} partners`,
                  desc: 'Manage partner roles, custom pricing, credit limits, and locations.',
                  icon: Building2,
                  tab: 'shops',
                },
                {
                  title: 'Delivery Route Planner',
                  metric: `${settings.depotLat.toFixed(3)}, ${settings.depotLng.toFixed(3)}`,
                  desc: 'Optimize multi-stop delivery routes from your pinned depot HQ.',
                  icon: Truck,
                  tab: 'routes',
                },
                {
                  title: 'Foods & Beverages Catalog',
                  metric: `${activeProductsCount} active SKUs`,
                  desc: 'Update wholesale pricing, stock levels, and catalog products.',
                  icon: Package,
                  tab: 'products',
                },
                {
                  title: 'Website & Accent Color',
                  metric: settings.accentColor,
                  desc: 'Customize hero slides, live brand colors, and site identity.',
                  icon: Layers,
                  tab: 'customization',
                },
                {
                  title: 'Financial Reports',
                  metric: 'Online + Offline',
                  desc: 'Review profit & loss, cash receipts, ledgers, and PDF reports.',
                  icon: BarChart3,
                  tab: 'financial-reports',
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.tab}
                    type="button"
                    onClick={() => onNavigate?.(card.tab)}
                    className="card-shell p-5 text-left hover:border-[var(--accent)] transition-colors space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="text-xs font-mono-num text-[#858B95]">{card.metric}</span>
                    </div>
                    <div>
                      <div className="text-sm font-semibold">{card.title}</div>
                      <p className="text-xs text-[#858B95] mt-1 leading-relaxed">{card.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: GOOGLE MAPS SHOP / DELIVERY LOCATION STUDIO */}
      {activeTab === 'map' && (
        <form onSubmit={handleSaveMapLocation} className="card-shell p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E9EBEF] dark:border-[#30333A]">
            <div>
              <h2 className="text-base sm:text-lg font-display font-semibold flex items-center gap-2">
                <Navigation className="w-4 h-4 text-[var(--accent)]" />
                {isSuperAdmin
                  ? 'Central Warehouse & Dispatch Depot Pin'
                  : 'Precision Shop & Delivery Location (Google Maps)'}
              </h2>
              <p className="text-xs text-[#858B95] mt-0.5">
                {isSuperAdmin
                  ? 'All delivery routes and distance calculations start from this pinned HQ warehouse.'
                  : 'Search your address, tap Use GPS, or switch to Satellite view to drop the pin directly on your unloading gate.'}
              </p>
            </div>
            {!isSuperAdmin && (
              <div className="text-xs font-mono-num text-[#525866] dark:text-[#A1A5AE] bg-[#F7F8FA] dark:bg-[#101114] px-3 py-2 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] shrink-0">
                Hub Distance: <strong className="text-[#17191C] dark:text-white">{distanceFromDepotKm} km</strong>
              </div>
            )}
          </div>

          <DeliveryLocationPicker
            lat={form.deliveryLat}
            lng={form.deliveryLng}
            address={form.deliveryAddress}
            heightClass="h-72 sm:h-96"
            accentColor={settings.accentColor || '#2563EB'}
            pinLabel={form.shopName || form.fullName || 'Delivery Gate'}
            depotCoords={
              !isSuperAdmin
                ? {
                    lat: settings.depotLat ?? DEFAULT_MAP_COORDS.lat,
                    lng: settings.depotLng ?? DEFAULT_MAP_COORDS.lng,
                    label: `${settings.brandName} Central Hub`,
                  }
                : undefined
            }
            onChange={(loc) =>
              setForm((prev) => ({
                ...prev,
                deliveryLat: loc.lat,
                deliveryLng: loc.lng,
                deliveryAddress: loc.address,
              }))
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className={isSuperAdmin ? 'sm:col-span-2' : ''}>
              <label htmlFor="profile-delivery-addr" className="block text-xs font-medium text-[#858B95] mb-1">
                {isSuperAdmin ? 'Warehouse / HQ Address' : 'Formatted Delivery Address & Gate Landmark'}
              </label>
              <input
                id="profile-delivery-addr"
                type="text"
                required
                value={form.deliveryAddress}
                onChange={(e) => setForm({ ...form, deliveryAddress: e.target.value })}
                placeholder="Shop number, street, building, and unloading gate instructions"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              />
            </div>

            {!isSuperAdmin && (
              <div>
                <label htmlFor="profile-shop-addr" className="block text-xs font-medium text-[#858B95] mb-1">
                  Registered Billing / Shop Address (Optional)
                </label>
                <input
                  id="profile-shop-addr"
                  type="text"
                  value={form.shopAddress}
                  onChange={(e) => setForm({ ...form, shopAddress: e.target.value })}
                  placeholder="Same as delivery address if left blank"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                />
              </div>
            )}

            <div>
              <label htmlFor="profile-lat" className="block text-xs font-medium text-[#858B95] mb-1">
                Exact Latitude
              </label>
              <input
                id="profile-lat"
                type="number"
                step="0.000001"
                value={form.deliveryLat}
                onChange={(e) => setForm({ ...form, deliveryLat: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="profile-lng" className="block text-xs font-medium text-[#858B95] mb-1">
                Exact Longitude
              </label>
              <input
                id="profile-lng"
                type="number"
                step="0.000001"
                value={form.deliveryLng}
                onChange={(e) => setForm({ ...form, deliveryLng: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E9EBEF] dark:border-[#30333A]">
            <p className="text-xs text-[#858B95]">
              Saved coordinates sync directly with checkout orders and dispatch route planning.
            </p>
            <button
              type="submit"
              disabled={savingMap}
              className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[42px] text-sm font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{savingMap ? 'Saving Pin...' : 'Save Map Location'}</span>
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: EDIT PROFILE (Photo Uploader + Name + Business Info + Alerts) */}
      {activeTab === 'edit' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Profile Picture Studio */}
          <div className="lg:col-span-4 card-shell p-5 sm:p-6 space-y-5 self-start">
            <div>
              <h2 className="text-base font-display font-semibold">Profile Picture</h2>
              <p className="text-xs text-[#858B95] mt-0.5">
                Shown in the header, chat messages, invoices, and partner directory.
              </p>
            </div>

            <div className="flex items-center gap-4">
              <UserAvatar
                src={displayAvatar}
                fallbackSrc={googlePhotoCandidate}
                name={currentUser?.fullName}
                fallbackName={currentUser?.shopName || currentUser?.email}
                size="xl"
                shape="squircle"
                tone="accent"
              />
              <div className="space-y-2 flex-1 min-w-0">
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 disabled:opacity-60"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingPhoto ? 'Uploading...' : 'Upload Photo'}</span>
                </button>
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() =>
                    void (googlePhotoCandidate && displayAvatar !== googlePhotoCandidate
                      ? handleUseGooglePhoto()
                      : handleSyncGooglePhotoNow())
                  }
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)] transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${uploadingPhoto ? 'animate-spin' : ''}`} />
                  <span>
                    {googlePhotoCandidate && displayAvatar !== googlePhotoCandidate
                      ? 'Use Google Photo'
                      : 'Sync Google Photo'}
                  </span>
                </button>
                {displayAvatar && (!googlePhotoCandidate || displayAvatar !== googlePhotoCandidate) && (
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => void handleRemoveAvatar()}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{googlePhotoCandidate ? 'Remove Custom Photo' : 'Remove Photo'}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t border-[#E9EBEF] dark:border-[#30333A]">
              <label htmlFor="avatar-url-input" className="block text-xs font-medium text-[#858B95]">
                Or paste direct image URL
              </label>
              <div className="flex gap-2">
                <input
                  id="avatar-url-input"
                  type="url"
                  value={avatarUrlInput.startsWith('data:image/') ? '' : avatarUrlInput}
                  onChange={(e) => setAvatarUrlInput(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                />
                <button
                  type="button"
                  disabled={uploadingPhoto || !avatarUrlInput.trim()}
                  onClick={() => void handleApplyAvatarUrl()}
                  className="px-3 py-2 rounded-xl text-xs font-semibold border border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)] disabled:opacity-50"
                >
                  Apply
                </button>
              </div>
              {photoError && <p className="text-xs text-red-600 dark:text-red-400">{photoError}</p>}
            </div>
          </div>

          {/* Right: Name, Contact & Business Identity Form */}
          <form onSubmit={handleSaveFullProfile} className="lg:col-span-8 card-shell p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-base font-display font-semibold">Identity & Contact Details</h2>
              <p className="text-xs text-[#858B95] mt-0.5">
                Keep your name, shop title, and contact details updated across orders, chat, and PDF invoices.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="edit-fullname" className="block text-xs font-medium text-[#858B95] mb-1">
                  Display Full Name *
                </label>
                <input
                  id="edit-fullname"
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                />
              </div>

              <div>
                <label htmlFor="edit-shopname" className="block text-xs font-medium text-[#858B95] mb-1">
                  {isSuperAdmin ? 'Organization / HQ Name' : 'Shop / Business Name *'}
                </label>
                <input
                  id="edit-shopname"
                  required={!isSuperAdmin}
                  value={form.shopName}
                  onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                />
              </div>

              {!isSuperAdmin && (
                <div>
                  <label htmlFor="edit-owner" className="block text-xs font-medium text-[#858B95] mb-1">
                    Owner Name
                  </label>
                  <input
                    id="edit-owner"
                    value={form.ownerName}
                    onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  />
                </div>
              )}

              <div>
                <label htmlFor="edit-phone" className="block text-xs font-medium text-[#858B95] mb-1">
                  Phone Number
                </label>
                <input
                  id="edit-phone"
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+91 98765 43210"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
                />
              </div>

              {!isSuperAdmin && (
                <>
                  <div>
                    <label htmlFor="edit-contact" className="block text-xs font-medium text-[#858B95] mb-1">
                      Receiving Contact Person
                    </label>
                    <input
                      id="edit-contact"
                      value={form.contactPerson}
                      onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                    />
                  </div>
                  <div>
                    <label htmlFor="edit-gst" className="block text-xs font-medium text-[#858B95] mb-1">
                      GST / Tax Registration Number
                    </label>
                    <input
                      id="edit-gst"
                      value={form.gstNumber}
                      onChange={(e) => setForm({ ...form, gstNumber: e.target.value })}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
                    />
                  </div>
                </>
              )}
            </div>

            {!isSuperAdmin && (
              <div className="pt-3 border-t border-[#E9EBEF] dark:border-[#30333A] space-y-2.5">
                <div className="text-xs font-semibold text-[#858B95]">Notification Preferences</div>
                <div className="flex flex-wrap gap-5 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.notifyOrders}
                      onChange={(e) => setForm({ ...form, notifyOrders: e.target.checked })}
                    />
                    Order Status Alerts
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.notifyPayments}
                      onChange={(e) => setForm({ ...form, notifyPayments: e.target.checked })}
                    />
                    Cash Receipt Alerts
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.notifyChat}
                      onChange={(e) => setForm({ ...form, notifyChat: e.target.checked })}
                    />
                    Admin Dispatch Messages
                  </label>
                </div>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 px-6 py-2.5 min-h-[42px] text-sm font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>{savingProfile ? 'Saving Changes...' : 'Save Profile Changes'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 4: ACCOUNT, CREDIT TERMS & SECURITY */}
      {activeTab === 'account' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="card-shell p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
                {isSuperAdmin ? <Shield className="w-4 h-4" /> : <CreditCard className="w-4 h-4" />}
              </div>
              <div>
                <h2 className="text-base font-display font-semibold">
                  {isSuperAdmin ? 'Super Admin Security Lock' : 'Trade Credit & Partner Tier'}
                </h2>
                <p className="text-xs text-[#858B95]">{currentUser?.email}</p>
              </div>
            </div>

            {isSuperAdmin ? (
              <div className="space-y-3 text-xs text-[#525866] dark:text-[#A1A5AE]">
                <div className="p-3.5 rounded-2xl bg-[#F7F8FA] dark:bg-[#101114] space-y-1">
                  <div className="font-semibold text-[#17191C] dark:text-white flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    Verified Primary Administrator
                  </div>
                  <p>
                    Firestore security rules enforce single Super Admin governance bound strictly to your verified email address.
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#F7F8FA] dark:bg-[#101114] space-y-1">
                  <div className="font-semibold text-[#17191C] dark:text-white">
                    Per-Shop Cloud Data Isolation
                  </div>
                  <p>
                    Each shop operates inside isolated Firestore subcollections while your Admin workspace aggregates live metrics across the network.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-2xl bg-[#F7F8FA] dark:bg-[#101114]">
                    <div className="text-[#858B95]">Partner Tier</div>
                    <div className="text-sm font-semibold mt-1">{roleCfg.title}</div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-[#F7F8FA] dark:bg-[#101114]">
                    <div className="text-[#858B95]">Tier Discount</div>
                    <div className="text-sm font-semibold font-mono-num mt-1">
                      {roleCfg.discountBonusPct}% off wholesale
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-[#F7F8FA] dark:bg-[#101114]">
                    <div className="text-[#858B95]">Credit Limit</div>
                    <div className="text-sm font-semibold font-mono-num mt-1">
                      {formatCurrency(creditLimit, settings.currencySymbol)}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-[#F7F8FA] dark:bg-[#101114]">
                    <div className="text-[#858B95]">Outstanding Balance</div>
                    <div className="text-sm font-semibold font-mono-num mt-1">
                      {formatCurrency(outstandingDue, settings.currencySymbol)}
                    </div>
                  </div>
                </div>

                {creditLimit > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-[#858B95]">Credit Utilization</span>
                      <span className="font-mono-num font-semibold">{creditUtilPct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#E9EBEF] dark:bg-[#2A2D34] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-all"
                        style={{ width: `${creditUtilPct}%` }}
                      />
                    </div>
                  </div>
                )}

                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('shop-dues')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Open Pending Payment Dues</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="card-shell p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-display font-semibold flex items-center gap-2">
              <User className="w-4 h-4 text-[var(--accent)]" />
              Account Snapshot
            </h2>
            <dl className="divide-y divide-[#E9EBEF] dark:divide-[#30333A] text-xs">
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[#858B95]">Account Status</dt>
                <dd className="font-semibold capitalize text-emerald-600 dark:text-emerald-400">
                  {currentUser?.accountStatus || 'active'}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[#858B95]">Email</dt>
                <dd className="font-medium truncate">{currentUser?.email}</dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[#858B95]">Phone</dt>
                <dd className="font-mono-num flex items-center gap-1">
                  <Phone className="w-3 h-3 text-[#858B95]" />
                  {currentUser?.phone || 'Not set'}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[#858B95]">Pinned Coordinates</dt>
                <dd className="font-mono-num">
                  {form.deliveryLat.toFixed(5)}, {form.deliveryLng.toFixed(5)}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[#858B95]">Member Since</dt>
                <dd className="font-mono-num flex items-center gap-1">
                  <Clock className="w-3 h-3 text-[#858B95]" />
                  {currentUser?.createdAt ? new Date(currentUser.createdAt).toLocaleDateString() : '—'}
                </dd>
              </div>
            </dl>
            {completion.missing.length > 0 && !isSuperAdmin && (
              <div className="p-3.5 rounded-2xl bg-[#F7F8FA] dark:bg-[#101114] text-xs space-y-1">
                <div className="font-semibold">Still to complete:</div>
                <p className="text-[#858B95]">{completion.missing.join(' · ')}</p>
              </div>
            )}
            <ClearCacheControl compact />
          </div>
        </div>
      )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
