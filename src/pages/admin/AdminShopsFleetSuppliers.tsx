import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Edit3,
  FileText,
  MapPin,
  MessageSquare,
  Navigation,
  Search,
  ShieldCheck,
  Store,
  Trash2,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { ROLE_CONFIGS, type AccountStatus, type DeliveryRoute, type DeliveryStop, type UserProfile, type UserRole } from '../../types';
import { buildChronologicalLedger, formatCurrency, roundMoney } from '../../utils/accounting';
import { calculateDriverSettlement, groupOrdersIntoStops, optimizeStopSequence } from '../../utils/routing';
import { generateDeliveryRoutePdf } from '../../utils/pdf';
import { resolveEffectiveAvatarUrl } from '../../utils/profileUtils';
import { resolveOrderCoordinates } from '../../utils/mapLocation';
import { DeliveryLocationPicker, DeliveryRouteMap } from '../../components/maps/GoogleMapsWidgets';
import { OrderDeliveryRouteMap } from '../../components/maps/DetailedMapViews';
import { DailyDeliveryPlanPanel } from '../../components/admin/DailyDeliveryPlanPanel';
import { EmptyState, Modal, SectionHeader, StatCard, StatusText, UserAvatar } from '../../components/ui/Primitives';
import { ExpandableMobileCard } from '../../components/ui/ExpandableMobileCard';
import { ConfirmDeleteModal } from '../../components/ui/ConfirmDeleteModal';
import { BulkActionBar, SelectToggleButton, SelectionCheckbox } from '../../components/ui/BulkActionBar';
import {
  clearSelection,
  getSelectedVisibleIds,
  getSelectionState,
  pruneSelection,
  runBulkDelete,
  toggleSelectAllVisible,
  toggleSelectionId,
} from '../../utils/bulkSelection';
import { AnimatedSelect } from '../../components/ui/AnimatedSelect';

const ASSIGNABLE_ROLES: UserRole[] = ['shop', 'retail_partner', 'vip_shop', 'distributor'];

export function AdminShopsView({
  onOpenChat,
  onOpenLedger,
}: {
  onOpenChat: (shopId: string) => void;
  onOpenLedger: (shopId: string) => void;
}) {
  const { users, orders, shopLedgers, products, settings, adminUpdateShop, adminDeleteShop, notifyToast } = useApp();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AccountStatus>('all');
  const [selectedShop, setSelectedShop] = useState<UserProfile | null>(null);
  const [deletingShop, setDeletingShop] = useState<UserProfile | null>(null);
  const [selectShopMode, setSelectShopMode] = useState(false);
  const [selectedShopIds, setSelectedShopIds] = useState<Set<string>>(() => clearSelection());
  const [bulkDeleteShops, setBulkDeleteShops] = useState<UserProfile[] | null>(null);
  const [mapPreviewShop, setMapPreviewShop] = useState<UserProfile | null>(null);

  // Edit form state inside modal
  const [editStatus, setEditStatus] = useState<AccountStatus>('active');
  const [editRole, setEditRole] = useState<UserRole>('shop');
  const [editTitle, setEditTitle] = useState('');
  const [editCreditLimit, setEditCreditLimit] = useState('0');
  const [roleNote, setRoleNote] = useState('');
  const [editShopAddress, setEditShopAddress] = useState('');
  const [editDeliveryAddress, setEditDeliveryAddress] = useState('');
  const [editDeliveryLat, setEditDeliveryLat] = useState<number>(12.9716);
  const [editDeliveryLng, setEditDeliveryLng] = useState<number>(77.5946);
  const [customPricesDraft, setCustomPricesDraft] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const shops = useMemo(
    () => users.filter((u) => u.role !== 'super_admin'),
    [users]
  );

  const shopMetrics = useMemo(() => {
    const map: Record<
      string,
      { orderCount: number; totalPurchases: number; cashPaid: number; outstanding: number }
    > = {};
    for (const s of shops) {
      const sOrders = orders.filter((o) => o.shopId === s.uid);
      const validOrders = sOrders.filter(
        (o) => !['Pending', 'Rejected', 'Cancelled', 'Returned'].includes(o.status)
      );
      const ledger = buildChronologicalLedger(shopLedgers, s.uid);
      map[s.uid] = {
        orderCount: sOrders.length,
        totalPurchases: validOrders.reduce((sum, o) => sum + o.grandTotal, 0),
        cashPaid: validOrders.reduce((sum, o) => sum + o.cashReceived, 0),
        outstanding: ledger.closingBalance > 0 ? ledger.closingBalance : validOrders.reduce((sum, o) => sum + o.outstandingBalance, 0),
      };
    }
    return map;
  }, [shops, orders, shopLedgers]);

  const filteredShops = useMemo(() => {
    const q = search.trim().toLowerCase();
    return shops.filter((s) => {
      if (statusFilter !== 'all' && s.accountStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        (s.shopName || '').toLowerCase().includes(q) ||
        s.fullName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q) ||
        s.businessTitle.toLowerCase().includes(q)
      );
    });
  }, [shops, search, statusFilter]);

  const visibleShopIds = useMemo(() => filteredShops.map((s) => s.uid), [filteredShops]);
  const shopSelection = useMemo(
    () => getSelectionState(selectedShopIds, visibleShopIds),
    [selectedShopIds, visibleShopIds]
  );

  useEffect(() => {
    setSelectedShopIds((prev) => pruneSelection(prev, visibleShopIds));
  }, [visibleShopIds]);

  const openShopModal = (shop: UserProfile) => {
    setSelectedShop(shop);
    setEditStatus(shop.accountStatus);
    setEditRole(shop.role);
    setEditTitle(shop.businessTitle || ROLE_CONFIGS[shop.role]?.title || 'Registered Shop');
    setEditCreditLimit(String(shop.creditLimit ?? 0));
    setEditShopAddress(shop.shopAddress || '');
    setEditDeliveryAddress(shop.deliveryAddress || shop.shopAddress || '');
    setEditDeliveryLat(typeof shop.deliveryLat === 'number' ? shop.deliveryLat : settings.depotLat);
    setEditDeliveryLng(typeof shop.deliveryLng === 'number' ? shop.deliveryLng : settings.depotLng);
    setRoleNote('');
    const draft: Record<string, string> = {};
    if (shop.customPrices) {
      Object.entries(shop.customPrices).forEach(([pid, price]) => {
        draft[pid] = String(price);
      });
    }
    setCustomPricesDraft(draft);
  };

  const handleSaveShop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedShop) return;
    setSaving(true);
    try {
      const cleanedCustomPrices: Record<string, number> = {};
      Object.entries(customPricesDraft).forEach(([pid, val]) => {
        const num = Number(val);
        if (num > 0) cleanedCustomPrices[pid] = roundMoney(num);
      });
      await adminUpdateShop(selectedShop.uid, {
        accountStatus: editStatus,
        role: editRole,
        businessTitle: editTitle.trim() || ROLE_CONFIGS[editRole].title,
        creditLimit: Math.max(0, Number(editCreditLimit) || 0),
        shopAddress: editShopAddress.trim() || editDeliveryAddress.trim(),
        deliveryAddress: editDeliveryAddress.trim() || selectedShop.deliveryAddress,
        deliveryLat: editDeliveryLat,
        deliveryLng: editDeliveryLng,
        customPrices: cleanedCustomPrices,
        roleChangeNote: roleNote.trim() || undefined,
      });
      setSelectedShop(null);
    } finally {
      setSaving(false);
    }
  };

  const totalReceivables = Object.values(shopMetrics).reduce((s, m) => s + m.outstanding, 0);
  const activeCount = shops.filter((s) => s.accountStatus === 'active').length;
  const pendingCount = shops.filter((s) => s.accountStatus === 'pending').length;

  const depotCoords = useMemo(
    () => ({ lat: settings.depotLat, lng: settings.depotLng, label: settings.brandName }),
    [settings.depotLat, settings.depotLng, settings.brandName]
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Shops & Wholesale Accounts"
        description="Manage registered shops, account status, trade titles, role privileges, credit limits, and shop-specific wholesale rates."
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          label="Registered Shops"
          value={String(shops.length)}
          subtext={`${activeCount} active · ${pendingCount} pending`}
          icon={<Store className="w-4 h-4" />}
        />
        <StatCard
          label="VIP & Distributors"
          value={String(shops.filter((s) => s.role === 'vip_shop' || s.role === 'distributor').length)}
          subtext="Priority dispatch tiers"
          tone="accent"
          icon={<UserCheck className="w-4 h-4" />}
        />
        <StatCard
          label="Total Receivables"
          value={formatCurrency(totalReceivables, settings.currencySymbol)}
          subtext="Across all shop accounts"
          tone={totalReceivables > 0 ? 'warning' : 'positive'}
          icon={<Wallet className="w-4 h-4" />}
        />
        <StatCard
          label="Active Super Admin"
          value="1 Locked"
          subtext="Public admin signup blocked"
          tone="positive"
          icon={<ShieldCheck className="w-4 h-4" />}
        />
      </div>

      <div className="card-shell p-5 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3 justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#858B95] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search shop name, owner, phone, or title..."
              className="w-full pl-10 pr-4 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
            />
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {(['all', 'active', 'pending', 'suspended', 'deactivated'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-xl capitalize transition-colors ${
                  statusFilter === st
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                    : 'text-[#858B95] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {filteredShops.length > 0 && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SelectToggleButton
                  active={selectShopMode || shopSelection.count > 0}
                  label="Select Shops"
                  onToggle={() => {
                    if (selectShopMode || shopSelection.count > 0) {
                      setSelectShopMode(false);
                      setSelectedShopIds(clearSelection());
                    } else {
                      setSelectShopMode(true);
                    }
                  }}
                />
                {(selectShopMode || shopSelection.count > 0) && (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedShopIds((prev) =>
                        toggleSelectAllVisible(prev, visibleShopIds)
                      )
                    }
                    className="text-xs font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
                  >
                    {shopSelection.allVisibleSelected
                      ? 'Deselect all'
                      : `Select all (${visibleShopIds.length})`}
                  </button>
                )}
              </div>
            </div>
            <BulkActionBar
              compact
              selectedCount={shopSelection.count}
              totalVisibleCount={visibleShopIds.length}
              allVisibleSelected={shopSelection.allVisibleSelected}
              itemLabel="shop"
              onToggleSelectAll={() =>
                setSelectedShopIds((prev) =>
                  toggleSelectAllVisible(prev, visibleShopIds)
                )
              }
              onClear={() => setSelectedShopIds(clearSelection())}
              onDeleteSelected={() => {
                const ids = getSelectedVisibleIds(selectedShopIds, visibleShopIds);
                const targets = filteredShops.filter((s) => ids.includes(s.uid));
                if (targets.length > 0) setBulkDeleteShops(targets);
              }}
            />
          </div>
        )}

        {filteredShops.length === 0 ? (
          <EmptyState
            title="No shops match this filter"
            description="Registered wholesale shops will appear here as soon as they complete onboarding."
          />
        ) : (
          <>
            <div className="md:hidden divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
              {filteredShops.map((shop) => {
                const m = shopMetrics[shop.uid] ?? { orderCount: 0, totalPurchases: 0, cashPaid: 0, outstanding: 0 };
                return (
                  <div key={shop.uid} className="py-3.5 first:pt-0 last:pb-0 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {(selectShopMode || shopSelection.count > 0) && (
                          <SelectionCheckbox
                            size="sm"
                            checked={selectedShopIds.has(shop.uid)}
                            ariaLabel={`Select shop ${shop.shopName || shop.fullName}`}
                            onChange={() =>
                              setSelectedShopIds((prev) => toggleSelectionId(prev, shop.uid))
                            }
                          />
                        )}
                        <UserAvatar
                          src={resolveEffectiveAvatarUrl(shop)}
                          name={shop.shopName || shop.fullName}
                          fallbackName={shop.fullName}
                          size="md"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-sm truncate">{shop.shopName || shop.fullName}</div>
                          <div className="text-xs text-[#858B95] truncate">
                            {shop.businessTitle} · {shop.phone || shop.email}
                          </div>
                        </div>
                      </div>
                      <StatusText status={shop.accountStatus} />
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="p-2 rounded-xl bg-[#F7F8FA] dark:bg-[#101114]">
                        <div className="text-[10px] text-[#858B95]">Orders</div>
                        <div className="font-mono-num font-semibold">{m.orderCount}</div>
                      </div>
                      <div className="p-2 rounded-xl bg-[#F7F8FA] dark:bg-[#101114]">
                        <div className="text-[10px] text-[#858B95]">Purchases</div>
                        <div className="font-mono-num font-semibold truncate">
                          {formatCurrency(m.totalPurchases, settings.currencySymbol)}
                        </div>
                      </div>
                      <div className="p-2 rounded-xl bg-[#F7F8FA] dark:bg-[#101114]">
                        <div className="text-[10px] text-[#858B95]">Due</div>
                        <div className={`font-mono-num font-semibold truncate ${m.outstanding > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                          {formatCurrency(m.outstanding, settings.currencySymbol)}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setMapPreviewShop(shop)}
                        aria-label={`View gate map for ${shop.shopName || shop.fullName}`}
                        className="p-2 min-h-[38px] min-w-[38px] rounded-xl border border-[#E9EBEF] dark:border-[#30333A] text-[var(--accent)] flex items-center justify-center"
                      >
                        <MapPin className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openShopModal(shop)}
                        className="inline-flex items-center gap-1 px-3 py-2 min-h-[38px] text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenLedger(shop.uid)}
                        className="inline-flex items-center gap-1 px-3 py-2 min-h-[38px] text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Payments
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenChat(shop.uid)}
                        aria-label={`Message ${shop.shopName || shop.fullName}`}
                        className="p-2 min-h-[38px] min-w-[38px] rounded-xl border border-[#E9EBEF] dark:border-[#30333A] text-[var(--accent)] flex items-center justify-center"
                      >
                        <MessageSquare className="w-4 h-4" />
                      </button>
                      {shop.role !== 'super_admin' && (
                        <button
                          type="button"
                          onClick={() => setDeletingShop(shop)}
                          aria-label={`Delete shop ${shop.shopName || shop.fullName}`}
                          className="p-2 min-h-[38px] min-w-[38px] rounded-xl border border-[#E9EBEF] dark:border-[#30333A] text-red-600 flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E9EBEF] dark:border-[#30333A] text-left text-xs text-[#858B95]">
                  <th className="pb-3 font-medium">Shop & Contact</th>
                  <th className="pb-3 font-medium">Trade Title & Tier</th>
                  <th className="pb-3 font-medium">Status</th>
                  <th className="pb-3 font-medium text-right">Orders</th>
                  <th className="pb-3 font-medium text-right">Purchases</th>
                  <th className="pb-3 font-medium text-right">Outstanding</th>
                  <th className="pb-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                {filteredShops.map((shop) => {
                  const m = shopMetrics[shop.uid] ?? { orderCount: 0, totalPurchases: 0, cashPaid: 0, outstanding: 0 };
                  const tier = ROLE_CONFIGS[shop.role];
                  return (
                    <tr key={shop.uid} className="hover:bg-[#F7F8FA]/70 dark:hover:bg-[#22252B]/40">
                      <td className="py-3.5 pr-4">
                        <div className="flex items-center gap-3">
                          {(selectShopMode || shopSelection.count > 0) && (
                            <SelectionCheckbox
                              size="sm"
                              checked={selectedShopIds.has(shop.uid)}
                              ariaLabel={`Select shop ${shop.shopName || shop.fullName}`}
                              onChange={() =>
                                setSelectedShopIds((prev) => toggleSelectionId(prev, shop.uid))
                              }
                            />
                          )}
                          <UserAvatar
                            src={resolveEffectiveAvatarUrl(shop)}
                            name={shop.shopName || shop.fullName}
                            fallbackName={shop.fullName}
                            size="md"
                          />
                          <div className="min-w-0">
                            <div className="font-medium truncate">{shop.shopName || shop.fullName}</div>
                            <div className="text-xs text-[#858B95] truncate">
                              {shop.ownerName || shop.fullName} · {shop.phone || shop.email}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 pr-4">
                        <div className="font-medium text-xs">{shop.businessTitle}</div>
                        <div className="text-xs text-[#858B95]">
                          {tier.discountBonusPct > 0 ? `${tier.discountBonusPct}% tier discount` : 'Standard pricing'} · Limit{' '}
                          <span className="font-mono-num">{formatCurrency(shop.creditLimit, settings.currencySymbol)}</span>
                        </div>
                      </td>
                      <td className="py-3.5 pr-4">
                        <StatusText status={shop.accountStatus} />
                      </td>
                      <td className="py-3.5 pr-4 text-right font-mono-num">{m.orderCount}</td>
                      <td className="py-3.5 pr-4 text-right font-mono-num">
                        {formatCurrency(m.totalPurchases, settings.currencySymbol)}
                      </td>
                      <td className="py-3.5 pr-4 text-right font-mono-num font-medium">
                        <span className={m.outstanding > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}>
                          {formatCurrency(m.outstanding, settings.currencySymbol)}
                        </span>
                      </td>
                      <td className="py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setMapPreviewShop(shop)}
                            title="View shop location & route from HQ"
                            aria-label={`View gate map for ${shop.shopName || shop.fullName}`}
                            className="p-2 rounded-xl text-[#858B95] hover:text-[var(--accent)] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
                          >
                            <MapPin className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openShopModal(shop)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenLedger(shop.uid)}
                            title="Open payment collections"
                            aria-label={`Open payment collections for ${shop.shopName || shop.fullName}`}
                            className="p-2 rounded-xl text-[#858B95] hover:text-[#17191C] dark:hover:text-white hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenChat(shop.uid)}
                            title="Message shop"
                            aria-label={`Message ${shop.shopName || shop.fullName}`}
                            className="p-2 rounded-xl text-[#858B95] hover:text-[var(--accent)] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
                          >
                            <MessageSquare className="w-4 h-4" />
                          </button>
                          {shop.role !== 'super_admin' && (
                            <button
                              type="button"
                              onClick={() => setDeletingShop(shop)}
                              title="Delete shop account"
                              aria-label={`Delete shop ${shop.shopName || shop.fullName}`}
                              className="p-2 rounded-xl text-[#858B95] hover:text-red-600 hover:bg-red-50/70 dark:hover:bg-red-500/10"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      <Modal
        open={Boolean(selectedShop)}
        onClose={() => setSelectedShop(null)}
        title={selectedShop ? `Manage ${selectedShop.shopName || selectedShop.fullName}` : 'Manage Shop'}
        subtitle="Changing a shop's role or business title immediately updates its portal interface, pricing discount tier, and permissions."
        maxWidth="max-w-3xl"
      >
        {selectedShop && (
          <form onSubmit={handleSaveShop} className="space-y-5">
            <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-[#F7F8FA] dark:bg-[#101114] border border-[#E9EBEF] dark:border-[#30333A]">
              <UserAvatar
                src={resolveEffectiveAvatarUrl(selectedShop)}
                name={selectedShop.shopName || selectedShop.fullName}
                fallbackName={selectedShop.fullName}
                size="lg"
                shape="squircle"
              />
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">
                  {selectedShop.shopName || selectedShop.fullName}
                </div>
                <div className="text-xs text-[#858B95] truncate">
                  {selectedShop.ownerName || selectedShop.fullName} · {selectedShop.email}
                </div>
                {selectedShop.phone && (
                  <div className="text-xs text-[#858B95] font-mono-num">{selectedShop.phone}</div>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1.5">Account Status</label>
                <AnimatedSelect
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as AccountStatus)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                >
                  <option value="active">Active (Approved)</option>
                  <option value="pending">Pending Approval</option>
                  <option value="suspended">Suspended</option>
                  <option value="deactivated">Deactivated</option>
                </AnimatedSelect>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1.5">Assigned Role / Tier</label>
                <AnimatedSelect
                  value={editRole}
                  onChange={(e) => {
                    const nextRole = e.target.value as UserRole;
                    setEditRole(nextRole);
                    setEditTitle(ROLE_CONFIGS[nextRole].title);
                  }}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                >
                  {ASSIGNABLE_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_CONFIGS[r].title} ({ROLE_CONFIGS[r].discountBonusPct}% tier bonus · {ROLE_CONFIGS[r].creditTermsLabel})
                    </option>
                  ))}
                </AnimatedSelect>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1.5">Custom Business Title</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1.5">Credit Limit ({settings.currencySymbol})</label>
                <input
                  type="number"
                  min={0}
                  step="100"
                  value={editCreditLimit}
                  onChange={(e) => setEditCreditLimit(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1.5">Role / Account Update Reason (Audit Note)</label>
              <input
                type="text"
                value={roleNote}
                onChange={(e) => setRoleNote(e.target.value)}
                placeholder="e.g., Promoted to VIP tier after quarterly volume target"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              />
            </div>

            <div className="rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Shop-Specific Contract Pricing (Optional)</h3>
                <span className="text-xs text-[#858B95]">Overrides catalog price for this shop only</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-48 overflow-y-auto pr-1">
                {products
                  .filter((p) => !p.archived)
                  .slice(0, 8)
                  .map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-medium truncate">{p.name}</div>
                        <div className="text-[#858B95] font-mono-num">
                          Base: {formatCurrency(p.wholesalePrice, settings.currencySymbol)}
                        </div>
                      </div>
                      <input
                        type="number"
                        min={0}
                        step="1"
                        placeholder="Default"
                        value={customPricesDraft[p.id] ?? ''}
                        onChange={(e) =>
                          setCustomPricesDraft((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        className="w-24 px-2.5 py-1.5 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num text-right"
                      />
                    </div>
                  ))}
              </div>
            </div>

            <div className="rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[var(--accent)]" />
                  <h3 className="text-sm font-semibold">Shop Delivery Location & Map Pin</h3>
                </div>
                <span className="text-[11px] text-[#858B95]">Search or drag map to pinpoint shop gate</span>
              </div>
              <DeliveryLocationPicker
                lat={editDeliveryLat}
                lng={editDeliveryLng}
                address={editDeliveryAddress}
                heightClass="h-72"
                accentColor={settings.accentColor || '#2563EB'}
                pinLabel={selectedShop.shopName || selectedShop.fullName}
                depotCoords={{
                  lat: settings.depotLat,
                  lng: settings.depotLng,
                  label: `${settings.brandName} Central Hub`,
                }}
                referencePins={shops
                  .filter(
                    (s) =>
                      s.uid !== selectedShop.uid &&
                      typeof s.deliveryLat === 'number' &&
                      typeof s.deliveryLng === 'number'
                  )
                  .map((s) => ({
                    id: s.uid,
                    label: s.shopName || s.fullName,
                    lat: s.deliveryLat!,
                    lng: s.deliveryLng!,
                    address: s.deliveryAddress || s.shopAddress,
                  }))}
                onChange={(loc) => {
                  setEditDeliveryLat(loc.lat);
                  setEditDeliveryLng(loc.lng);
                  setEditDeliveryAddress(loc.address);
                  if (!editShopAddress.trim() && loc.address.trim()) {
                    setEditShopAddress(loc.address);
                  }
                }}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#858B95] mb-1">Delivery Address</label>
                  <input
                    type="text"
                    value={editDeliveryAddress}
                    onChange={(e) => setEditDeliveryAddress(e.target.value)}
                    placeholder="Street, building, unloading gate"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#858B95] mb-1">Registered Shop Address</label>
                  <input
                    type="text"
                    value={editShopAddress}
                    onChange={(e) => setEditShopAddress(e.target.value)}
                    placeholder="Billing / registered storefront address"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  />
                </div>
              </div>
            </div>

            {selectedShop.roleHistory && selectedShop.roleHistory.length > 0 && (
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold text-[#858B95]">Role Change History</h4>
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {selectedShop.roleHistory.map((rh, i) => (
                    <div key={i} className="text-xs text-[#858B95] flex justify-between gap-2">
                      <span>
                        {rh.fromTitle} → <strong className="text-[#17191C] dark:text-[#F5F5F5]">{rh.toTitle}</strong>
                        {rh.note ? ` · ${rh.note}` : ''}
                      </span>
                      <span className="shrink-0">{new Date(rh.changedAt).toLocaleDateString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setSelectedShop(null)}
                className="px-4 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-sm font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save Account Changes'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(mapPreviewShop)}
        onClose={() => setMapPreviewShop(null)}
        title={mapPreviewShop ? `Shop Gate Map · ${mapPreviewShop.shopName || mapPreviewShop.fullName}` : 'Shop Map'}
        subtitle={mapPreviewShop ? mapPreviewShop.deliveryAddress || mapPreviewShop.shopAddress : undefined}
        maxWidth="max-w-3xl"
      >
        {mapPreviewShop && (() => {
          const resolved = resolveOrderCoordinates({}, mapPreviewShop, depotCoords);
          return (
            <div className="space-y-4">
              <OrderDeliveryRouteMap
                target={{
                  lat: resolved.lat,
                  lng: resolved.lng,
                  label: mapPreviewShop.shopName || mapPreviewShop.fullName,
                  subtitle: mapPreviewShop.businessTitle,
                  address: mapPreviewShop.deliveryAddress || mapPreviewShop.shopAddress,
                  pinSource: resolved.source,
                }}
                depot={depotCoords}
                accentColor={settings.accentColor}
                heightClass="h-[360px]"
                defaultShowInfoWindow={true}
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = mapPreviewShop;
                    setMapPreviewShop(null);
                    openShopModal(target);
                  }}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
                >
                  Edit Pin &amp; Shop Account
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deletingShop || bulkDeleteShops)}
        title={
          bulkDeleteShops && bulkDeleteShops.length > 1
            ? 'Delete Selected Shop Accounts'
            : 'Delete Shop Account'
        }
        itemName={
          deletingShop
            ? `${deletingShop.shopName || deletingShop.fullName} (${deletingShop.email})`
            : bulkDeleteShops?.length === 1
              ? `${bulkDeleteShops[0].shopName || bulkDeleteShops[0].fullName} (${bulkDeleteShops[0].email})`
              : undefined
        }
        itemCount={bulkDeleteShops?.length}
        itemPreview={bulkDeleteShops?.map((s) => `${s.shopName || s.fullName} (${s.email})`)}
        description={
          bulkDeleteShops && bulkDeleteShops.length > 1
            ? 'All selected shop profile documents will be permanently removed from Firestore. Historical orders remain in the archive unless deleted separately.'
            : 'This permanently removes the shop profile document from Firestore. Historical orders remain in the archive unless deleted separately.'
        }
        confirmLabel={
          bulkDeleteShops && bulkDeleteShops.length > 1
            ? `Delete ${bulkDeleteShops.length} Shops`
            : 'Delete Shop'
        }
        onCancel={() => {
          setDeletingShop(null);
          setBulkDeleteShops(null);
        }}
        onConfirm={async () => {
          if (bulkDeleteShops && bulkDeleteShops.length > 0) {
            const res = await runBulkDelete(
              bulkDeleteShops.map((s) => s.uid),
              (uid) => adminDeleteShop(uid)
            );
            setSelectedShopIds(clearSelection());
            setSelectShopMode(false);
            if (res.failed > 0) {
              notifyToast('error', `Deleted ${res.succeeded}, failed to delete ${res.failed}.`);
            } else {
              notifyToast('success', `Deleted ${res.succeeded} shop${res.succeeded === 1 ? '' : 's'}.`);
            }
            return;
          }
          if (deletingShop) {
            await adminDeleteShop(deletingShop.uid);
          }
        }}
      />
    </div>
  );
}

export function AdminDeliveryRoutesView() {
  const {
    users,
    orders,
    deliveryRoutes,
    settings,
    adminUpdateOrderStatus,
    saveDeliveryRoute,
    deleteDeliveryRoute,
    updateRouteSettlement,
    notifyToast,
  } = useApp();

  const usersByUid = useMemo(() => {
    const map: Record<string, UserProfile> = {};
    users.forEach((u) => {
      map[u.uid] = u;
    });
    return map;
  }, [users]);

  const dispatchableOrders = useMemo(
    () =>
      orders.filter((o) => o.status === 'Approved' || o.status === 'Delivery Failed'),
    [orders]
  );

  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>(() =>
    dispatchableOrders.slice(0, 3).map((o) => o.id)
  );
  const [routeName, setRouteName] = useState(`Delivery Route ${new Date().toLocaleDateString('en-IN')}`);
  const [driverName, setDriverName] = useState('');
  const [stops, setStops] = useState<DeliveryStop[]>(() => {
    const initial = groupOrdersIntoStops(dispatchableOrders.slice(0, 3));
    return optimizeStopSequence({ lat: settings.depotLat, lng: settings.depotLng }, initial).orderedStops;
  });
  const [routeMetrics, setRouteMetrics] = useState(() => {
    const initial = groupOrdersIntoStops(dispatchableOrders.slice(0, 3));
    const opt = optimizeStopSequence({ lat: settings.depotLat, lng: settings.depotLng }, initial);
    return { distanceKm: opt.estimatedDistanceKm, durationMin: opt.estimatedDurationMin };
  });
  const [savingRoute, setSavingRoute] = useState(false);

  // Driver settlement modal
  const [settlingRoute, setSettlingRoute] = useState<DeliveryRoute | null>(null);
  const [actualDistanceKm, setActualDistanceKm] = useState('');
  const [routeExpenses, setRouteExpenses] = useState('0');
  const [actualCash, setActualCash] = useState('');
  const [settlementNotes, setSettlementNotes] = useState('');
  const [settlementStatus, setSettlementStatus] = useState<DeliveryRoute['status']>('completed');

  // Edit & Delete route modals
  const [editingRoute, setEditingRoute] = useState<DeliveryRoute | null>(null);
  const [editRouteName, setEditRouteName] = useState('');
  const [editDriverName, setEditDriverName] = useState('');
  const [editRouteStatus, setEditRouteStatus] = useState<DeliveryRoute['status']>('in_progress');
  const [editRouteNotes, setEditRouteNotes] = useState('');
  const [savingEditRoute, setSavingEditRoute] = useState(false);
  const [deletingRoute, setDeletingRoute] = useState<DeliveryRoute | null>(null);
  const [selectRouteMode, setSelectRouteMode] = useState(false);
  const [selectedRouteIds, setSelectedRouteIds] = useState<Set<string>>(() => clearSelection());
  const [bulkDeleteRoutes, setBulkDeleteRoutes] = useState<DeliveryRoute[] | null>(null);
  const [activeStopKey, setActiveStopKey] = useState<string | null>(null);
  const [inspectingRoute, setInspectingRoute] = useState<DeliveryRoute | null>(null);

  const visibleRouteIds = useMemo(() => deliveryRoutes.map((r) => r.id), [deliveryRoutes]);
  const routeSelection = useMemo(
    () => getSelectionState(selectedRouteIds, visibleRouteIds),
    [selectedRouteIds, visibleRouteIds]
  );

  useEffect(() => {
    setSelectedRouteIds((prev) => pruneSelection(prev, visibleRouteIds));
  }, [visibleRouteIds]);

  const rebuildStopsFromSelection = (ids: string[], optimize = true) => {
    const chosen = dispatchableOrders.filter((o) => ids.includes(o.id));
    const grouped = groupOrdersIntoStops(chosen);
    if (optimize) {
      const opt = optimizeStopSequence({ lat: settings.depotLat, lng: settings.depotLng }, grouped);
      setStops(opt.orderedStops);
      setRouteMetrics({ distanceKm: opt.estimatedDistanceKm, durationMin: opt.estimatedDurationMin });
    } else {
      setStops(grouped);
    }
  };

  const toggleOrder = (orderId: string) => {
    const next = selectedOrderIds.includes(orderId)
      ? selectedOrderIds.filter((id) => id !== orderId)
      : [...selectedOrderIds, orderId];
    setSelectedOrderIds(next);
    rebuildStopsFromSelection(next, true);
  };

  const moveStop = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= stops.length) return;
    const copy = [...stops];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    setStops(copy.map((s, idx) => ({ ...s, stopIndex: idx + 1 })));
  };

  const handleOptimize = () => {
    const opt = optimizeStopSequence({ lat: settings.depotLat, lng: settings.depotLng }, stops);
    setStops(opt.orderedStops);
    setRouteMetrics({ distanceKm: opt.estimatedDistanceKm, durationMin: opt.estimatedDurationMin });
    notifyToast('success', 'Stop sequence optimized for shortest driving path.');
  };

  const handleSaveRoute = async () => {
    if (stops.length === 0) {
      notifyToast('error', 'Select at least one order to plan a route.');
      return;
    }
    setSavingRoute(true);
    try {
      const now = new Date().toISOString();
      const expectedCash = roundMoney(stops.reduce((sum, s) => sum + s.expectedCash, 0));
      const newRoute: DeliveryRoute = {
        id: `rt-${Date.now().toString(36)}`,
        routeName: routeName.trim() || 'Wholesale Delivery Route',
        driverName: driverName.trim() || 'Assigned Driver',
        status: 'in_progress',
        stops,
        estimatedDistanceKm: routeMetrics.distanceKm,
        estimatedDurationMin: routeMetrics.durationMin,
        expectedCash,
        createdAt: now,
        updatedAt: now,
      };
      await saveDeliveryRoute(newRoute);
    } finally {
      setSavingRoute(false);
    }
  };

  const openSettlement = (route: DeliveryRoute) => {
    setSettlingRoute(route);
    setActualDistanceKm(String(route.actualDistanceKm ?? route.estimatedDistanceKm));
    setRouteExpenses(String(route.routeExpenses ?? 0));
    setActualCash(String(route.actualCashCollected ?? route.expectedCash));
    setSettlementNotes(route.settlementNotes ?? '');
    setSettlementStatus(route.status === 'completed' ? 'completed' : 'completed');
  };

  const handleConfirmSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settlingRoute) return;
    await updateRouteSettlement(settlingRoute.id, {
      actualDistanceKm: Math.max(0, Number(actualDistanceKm) || 0),
      routeExpenses: Math.max(0, Number(routeExpenses) || 0),
      actualCashCollected: Math.max(0, Number(actualCash) || 0),
      settlementNotes: settlementNotes.trim(),
      status: settlementStatus,
    });
    setSettlingRoute(null);
  };

  const openEditRoute = (route: DeliveryRoute) => {
    setEditingRoute(route);
    setEditRouteName(route.routeName);
    setEditDriverName(route.driverName);
    setEditRouteStatus(
      (route.status as string) === 'dispatched' ? 'in_progress' : route.status
    );
    setEditRouteNotes(route.settlementNotes ?? '');
  };

  const handleSaveRouteEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRoute) return;
    setSavingEditRoute(true);
    try {
      await saveDeliveryRoute({
        ...editingRoute,
        routeName: editRouteName.trim() || editingRoute.routeName,
        driverName: editDriverName.trim() || editingRoute.driverName,
        status: editRouteStatus,
        settlementNotes: editRouteNotes.trim() || undefined,
        updatedAt: new Date().toISOString(),
      });
      setEditingRoute(null);
    } finally {
      setSavingEditRoute(false);
    }
  };

  const settlementPreview = settlingRoute
    ? calculateDriverSettlement(settlingRoute.expectedCash, Number(actualCash) || 0)
    : null;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Delivery & Route Optimization"
        description="Access daily delivery day plan PDFs with calendar history, group approved orders by shop, optimize Google Maps multi-stop routes, and reconcile driver cash settlements."
        actions={
          <button
            type="button"
            onClick={handleOptimize}
            disabled={stops.length < 2}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] disabled:opacity-50"
          >
            <Navigation className="w-4 h-4 text-[var(--accent)]" />
            Optimize Sequence
          </button>
        }
      />

      <DailyDeliveryPlanPanel
        orders={orders}
        usersByUid={usersByUid}
        settings={settings}
        onConfirmDelivery={async (order) => {
          await adminUpdateOrderStatus(order.id, 'Delivered', 'Delivery confirmed from Daily Delivery Day Plan', {
            recipientName: order.shopName,
          });
        }}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-4">
          <div className="card-shell p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold">Live Multi-Stop Delivery Map</div>
              <div className="text-xs text-[#858B95] font-mono-num">
                {stops.length} stops · {routeMetrics.distanceKm} km · ~{routeMetrics.durationMin} mins · Expected COD{' '}
                {formatCurrency(
                  stops.reduce((s, st) => s + st.expectedCash, 0),
                  settings.currencySymbol
                )}
              </div>
            </div>
            <DeliveryRouteMap
              depot={{ lat: settings.depotLat, lng: settings.depotLng, label: settings.brandName }}
              stops={stops}
              accentColor={settings.accentColor}
              title="Live Multi-Stop Delivery Map"
              activeStopKey={activeStopKey}
              onSelectStop={setActiveStopKey}
              onRouteMetrics={(m) =>
                setRouteMetrics((prev) =>
                  prev.distanceKm === m.distanceKm && prev.durationMin === m.durationMin ? prev : m
                )
              }
            />
          </div>

          <div className="card-shell p-5 space-y-3">
            <h3 className="text-sm font-semibold">Stop Sequence (Manual Reorder Supported)</h3>
            {stops.length === 0 ? (
              <p className="text-xs text-[#858B95]">Select approved orders on the right to populate stops.</p>
            ) : (
              <div className="space-y-2">
                {stops.map((stop, idx) => {
                  const stopShop = usersByUid[stop.shopId];
                  const stopKey = `${stop.shopId}-${stop.stopIndex}`;
                  const isFocused = activeStopKey === stopKey;
                  return (
                  <div
                    key={stop.shopId}
                    onClick={() => setActiveStopKey(stopKey)}
                    className={`flex items-center justify-between gap-3 p-3 rounded-2xl border cursor-pointer transition-colors ${
                      isFocused
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[#E9EBEF] dark:border-[#30333A] hover:border-[var(--accent)]/60'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-7 h-7 rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold flex items-center justify-center shrink-0 font-mono-num">
                        {stop.stopIndex}
                      </div>
                      <UserAvatar
                        src={resolveEffectiveAvatarUrl(stopShop)}
                        name={stop.shopName}
                        fallbackName={stopShop?.fullName}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{stop.shopName}</div>
                        <div className="text-xs text-[#858B95] truncate">{stop.address}</div>
                        <div className="text-xs text-[#858B95] mt-0.5 font-mono-num">
                          Orders: {stop.orderNumbers.join(', ')} · COD {formatCurrency(stop.expectedCash, settings.currencySymbol)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => moveStop(idx, -1)}
                        disabled={idx === 0}
                        aria-label={`Move ${stop.shopName} up`}
                        className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] disabled:opacity-30"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveStop(idx, 1)}
                        disabled={idx === stops.length - 1}
                        aria-label={`Move ${stop.shopName} down`}
                        className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] disabled:opacity-30"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="card-shell p-5 space-y-4">
            <h3 className="text-sm font-semibold">Route Configuration</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">Route Name</label>
                <input
                  type="text"
                  value={routeName}
                  onChange={(e) => setRouteName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">Assigned Driver Name</label>
                <input
                  type="text"
                  value={driverName}
                  onChange={(e) => setDriverName(e.target.value)}
                  placeholder="Enter delivery driver name"
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#858B95]">Approved Orders for Route</span>
                <span className="font-mono-num">{selectedOrderIds.length} selected</span>
              </div>
              <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                {dispatchableOrders.map((ord) => {
                  const checked = selectedOrderIds.includes(ord.id);
                  return (
                    <label
                      key={ord.id}
                      className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border cursor-pointer text-xs transition-colors ${
                        checked
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[#E9EBEF] dark:border-[#30333A]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleOrder(ord.id)}
                          className="rounded"
                        />
                        <div className="min-w-0">
                          <div className="font-medium truncate">
                            {ord.orderNumber} · {ord.shopName}
                          </div>
                          <div className="text-[#858B95] truncate">{ord.status}</div>
                        </div>
                      </div>
                      <span className="font-mono-num shrink-0 font-medium">
                        {formatCurrency(ord.outstandingBalance, settings.currencySymbol)}
                      </span>
                    </label>
                  );
                })}
                {dispatchableOrders.length === 0 && (
                  <p className="text-xs text-[#858B95] py-3">No approved orders awaiting delivery.</p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={handleSaveRoute}
              disabled={savingRoute || stops.length === 0}
              className="w-full py-2.5 text-sm font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 disabled:opacity-50"
            >
              {savingRoute ? 'Saving Route...' : 'Save Delivery Route'}
            </button>
          </div>
        </div>
      </div>

      {/* Saved Routes & Settlements */}
      <div className="card-shell p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold">Active & Completed Delivery Routes</h3>
          {deliveryRoutes.length > 0 && (
            <div className="flex items-center gap-2">
              <SelectToggleButton
                active={selectRouteMode || routeSelection.count > 0}
                label="Select Routes"
                onToggle={() => {
                  if (selectRouteMode || routeSelection.count > 0) {
                    setSelectRouteMode(false);
                    setSelectedRouteIds(clearSelection());
                  } else {
                    setSelectRouteMode(true);
                  }
                }}
              />
              {(selectRouteMode || routeSelection.count > 0) && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedRouteIds((prev) =>
                      toggleSelectAllVisible(prev, visibleRouteIds)
                    )
                  }
                  className="text-xs font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
                >
                  {routeSelection.allVisibleSelected
                    ? 'Deselect all'
                    : `Select all (${visibleRouteIds.length})`}
                </button>
              )}
            </div>
          )}
        </div>
        <BulkActionBar
          compact
          selectedCount={routeSelection.count}
          totalVisibleCount={visibleRouteIds.length}
          allVisibleSelected={routeSelection.allVisibleSelected}
          itemLabel="route"
          onToggleSelectAll={() =>
            setSelectedRouteIds((prev) => toggleSelectAllVisible(prev, visibleRouteIds))
          }
          onClear={() => setSelectedRouteIds(clearSelection())}
          onDeleteSelected={() => {
            const ids = getSelectedVisibleIds(selectedRouteIds, visibleRouteIds);
            const targets = deliveryRoutes.filter((r) => ids.includes(r.id));
            if (targets.length > 0) setBulkDeleteRoutes(targets);
          }}
        />
        {deliveryRoutes.length === 0 ? (
          <EmptyState
            title="No routes created yet"
            description="Select orders above to generate an optimized route manifest."
          />
        ) : (
          <>
          <div className="md:hidden space-y-2.5">
            {deliveryRoutes.map((rt, idx) => {
              const variance =
                typeof rt.actualCashCollected === 'number'
                  ? calculateDriverSettlement(rt.expectedCash, rt.actualCashCollected)
                  : null;
              return (
                <ExpandableMobileCard
                  key={`m-rt-${rt.id}`}
                  index={idx}
                  title={rt.routeName}
                  subtitle={`Driver: ${rt.driverName}`}
                  badge={<StatusText status={rt.status} />}
                  primaryValue={formatCurrency(rt.expectedCash, settings.currencySymbol)}
                  primarySub={`${rt.stops.length} stops · ${rt.actualDistanceKm ?? rt.estimatedDistanceKm} km`}
                  details={[
                    { label: 'Expected COD', value: formatCurrency(rt.expectedCash, settings.currencySymbol) },
                    {
                      label: 'Settled Cash',
                      value:
                        typeof rt.actualCashCollected === 'number' ? (
                          <span>
                            {formatCurrency(rt.actualCashCollected, settings.currencySymbol)}
                            {variance && variance.status !== 'Balanced' && (
                              <span className="block text-[10.5px] text-amber-600 dark:text-amber-400">
                                {variance.status}: {formatCurrency(Math.abs(variance.variance), settings.currencySymbol)}
                              </span>
                            )}
                          </span>
                        ) : (
                          'Pending'
                        ),
                      align: 'right',
                    },
                    { label: 'Distance', value: `${rt.actualDistanceKm ?? rt.estimatedDistanceKm} km` },
                    { label: 'Stops', value: String(rt.stops.length), align: 'right' },
                  ]}
                  actions={
                    <>
                      {(selectRouteMode || routeSelection.count > 0) && (
                        <SelectionCheckbox
                          size="sm"
                          checked={selectedRouteIds.has(rt.id)}
                          ariaLabel={`Select route ${rt.routeName}`}
                          onChange={() =>
                            setSelectedRouteIds((prev) => toggleSelectionId(prev, rt.id))
                          }
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => setInspectingRoute(rt)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] text-[var(--accent)]"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        Map
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditRoute(rt)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => openSettlement(rt)}
                        className="px-2.5 py-1.5 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
                      >
                        Settlement
                      </button>
                      <button
                        type="button"
                        onClick={() => generateDeliveryRoutePdf(rt, settings)}
                        className="px-2.5 py-1.5 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
                      >
                        PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingRoute(rt)}
                        aria-label={`Delete route ${rt.routeName}`}
                        className="p-1.5 rounded-xl border border-red-200 dark:border-red-500/30 text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  }
                />
              );
            })}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E9EBEF] dark:border-[#30333A] text-left text-xs text-[#858B95]">
                  <th className="pb-3 font-medium">Route & Driver</th>
                  <th className="pb-3 font-medium">Stops / Distance</th>
                  <th className="pb-3 font-medium">Status</th>
                  <th className="pb-3 font-medium text-right">Expected COD</th>
                  <th className="pb-3 font-medium text-right">Settled Cash</th>
                  <th className="pb-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EBEF] dark:divide-[#30333A]">
                {deliveryRoutes.map((rt) => {
                  const variance =
                    typeof rt.actualCashCollected === 'number'
                      ? calculateDriverSettlement(rt.expectedCash, rt.actualCashCollected)
                      : null;
                  return (
                    <tr key={rt.id}>
                      <td className="py-3.5 pr-4">
                        <div className="flex items-center gap-2.5">
                          {(selectRouteMode || routeSelection.count > 0) && (
                            <SelectionCheckbox
                              size="sm"
                              checked={selectedRouteIds.has(rt.id)}
                              ariaLabel={`Select route ${rt.routeName}`}
                              onChange={() =>
                                setSelectedRouteIds((prev) => toggleSelectionId(prev, rt.id))
                              }
                            />
                          )}
                          <div>
                            <div className="font-medium">{rt.routeName}</div>
                            <div className="text-xs text-[#858B95]">
                              Driver: {rt.driverName}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 pr-4 text-xs font-mono-num">
                        {rt.stops.length} stops · {rt.actualDistanceKm ?? rt.estimatedDistanceKm} km
                      </td>
                      <td className="py-3.5 pr-4">
                        <StatusText status={rt.status} />
                      </td>
                      <td className="py-3.5 pr-4 text-right font-mono-num">
                        {formatCurrency(rt.expectedCash, settings.currencySymbol)}
                      </td>
                      <td className="py-3.5 pr-4 text-right font-mono-num">
                        {typeof rt.actualCashCollected === 'number' ? (
                          <div>
                            <div>{formatCurrency(rt.actualCashCollected, settings.currencySymbol)}</div>
                            {variance && variance.status !== 'Balanced' && (
                              <div className="text-[11px] text-amber-600 dark:text-amber-400">
                                {variance.status}: {formatCurrency(Math.abs(variance.variance), settings.currencySymbol)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-[#858B95]">Pending</span>
                        )}
                      </td>
                      <td className="py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectingRoute(rt)}
                            aria-label={`View map for ${rt.routeName}`}
                            title="View interactive route map"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] text-[var(--accent)] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>Map</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditRoute(rt)}
                            aria-label={`Edit route ${rt.routeName}`}
                            title="Edit route details"
                            className="p-2 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] text-[#858B95] hover:text-[var(--accent)] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openSettlement(rt)}
                            className="px-3 py-1.5 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]"
                          >
                            Driver Settlement
                          </button>
                          <button
                            type="button"
                            onClick={() => generateDeliveryRoutePdf(rt, settings)}
                            className="px-3 py-1.5 text-xs font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
                          >
                            Route PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingRoute(rt)}
                            aria-label={`Delete route ${rt.routeName}`}
                            title="Delete delivery route"
                            className="p-2 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] text-[#858B95] hover:text-red-600 hover:bg-red-50/70 dark:hover:bg-red-500/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      <Modal
        open={Boolean(settlingRoute)}
        onClose={() => setSettlingRoute(null)}
        title={settlingRoute ? `Driver Cash Settlement · ${settlingRoute.routeName}` : 'Driver Settlement'}
        subtitle="Verify driver cash handover against expected COD collections and log route mileage."
      >
        {settlingRoute && (
          <form onSubmit={handleConfirmSettlement} className="space-y-4">
            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-2xl bg-[#F7F8FA] dark:bg-[#101114] text-xs">
              <div>
                <div className="text-[#858B95]">Expected COD Total</div>
                <div className="text-base font-semibold font-mono-num mt-0.5">
                  {formatCurrency(settlingRoute.expectedCash, settings.currencySymbol)}
                </div>
              </div>
              <div>
                <div className="text-[#858B95]">Reconciliation Status</div>
                <div
                  className={`text-base font-semibold mt-0.5 ${
                    settlementPreview?.status === 'Balanced'
                      ? 'text-emerald-600'
                      : settlementPreview?.status === 'Shortage'
                      ? 'text-red-600'
                      : 'text-amber-600'
                  }`}
                >
                  {settlementPreview?.status}{' '}
                  {settlementPreview && settlementPreview.variance !== 0
                    ? `(${formatCurrency(Math.abs(settlementPreview.variance), settings.currencySymbol)})`
                    : ''}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">Actual Cash Collected ({settings.currencySymbol})</label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  required
                  value={actualCash}
                  onChange={(e) => setActualCash(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">Actual Distance (km)</label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={actualDistanceKm}
                  onChange={(e) => setActualDistanceKm(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">Route Fuel / Toll Expense ({settings.currencySymbol})</label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={routeExpenses}
                  onChange={(e) => setRouteExpenses(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">Route Status</label>
                <AnimatedSelect
                  value={settlementStatus}
                  onChange={(e) => setSettlementStatus(e.target.value as DeliveryRoute['status'])}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                >
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed & Settled</option>
                </AnimatedSelect>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">Settlement Notes</label>
              <textarea
                rows={2}
                value={settlementNotes}
                onChange={(e) => setSettlementNotes(e.target.value)}
                placeholder="Note any cash shortage, partial shop handover, or toll receipt..."
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSettlingRoute(null)}
                className="px-4 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-sm font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
              >
                Confirm Settlement
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(editingRoute)}
        onClose={() => setEditingRoute(null)}
        title="Edit Delivery Route"
        subtitle={editingRoute ? `${editingRoute.stops.length} stops · Created ${new Date(editingRoute.createdAt).toLocaleDateString('en-IN')}` : undefined}
        maxWidth="max-w-lg"
      >
        {editingRoute && (
          <form onSubmit={handleSaveRouteEdit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">Route Name</label>
              <input
                type="text"
                required
                value={editRouteName}
                onChange={(e) => setEditRouteName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">Assigned Driver</label>
                <input
                  type="text"
                  required
                  value={editDriverName}
                  onChange={(e) => setEditDriverName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#858B95] mb-1">Status</label>
                <AnimatedSelect
                  value={editRouteStatus}
                  onChange={(e) => setEditRouteStatus(e.target.value as DeliveryRoute['status'])}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                >
                  <option value="planned">Planned</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed</option>
                </AnimatedSelect>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#858B95] mb-1">Route Notes</label>
              <textarea
                rows={2}
                value={editRouteNotes}
                onChange={(e) => setEditRouteNotes(e.target.value)}
                placeholder="Optional dispatch or handover notes..."
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingRoute(null)}
                className="px-4 py-2 text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEditRoute}
                className="px-5 py-2 text-sm font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] disabled:opacity-60"
              >
                {savingEditRoute ? 'Saving...' : 'Save Route'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(inspectingRoute)}
        onClose={() => setInspectingRoute(null)}
        title={inspectingRoute ? `Route Map · ${inspectingRoute.routeName}` : 'Route Map'}
        subtitle={
          inspectingRoute
            ? `Driver: ${inspectingRoute.driverName} · ${inspectingRoute.stops.length} stops · ${
                inspectingRoute.actualDistanceKm ?? inspectingRoute.estimatedDistanceKm
              } km`
            : undefined
        }
        maxWidth="max-w-4xl"
      >
        {inspectingRoute && (
          <DeliveryRouteMap
            depot={{ lat: settings.depotLat, lng: settings.depotLng, label: settings.brandName }}
            stops={inspectingRoute.stops}
            accentColor={settings.accentColor}
            title={inspectingRoute.routeName}
            heightClass="h-[420px]"
          />
        )}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deletingRoute || bulkDeleteRoutes)}
        title={
          bulkDeleteRoutes && bulkDeleteRoutes.length > 1
            ? 'Delete Selected Delivery Routes'
            : 'Delete Delivery Route'
        }
        itemName={
          deletingRoute
            ? `${deletingRoute.routeName} · Driver: ${deletingRoute.driverName}`
            : bulkDeleteRoutes?.length === 1
              ? `${bulkDeleteRoutes[0].routeName} · Driver: ${bulkDeleteRoutes[0].driverName}`
              : undefined
        }
        itemCount={bulkDeleteRoutes?.length}
        itemPreview={bulkDeleteRoutes?.map((r) => `${r.routeName} · Driver: ${r.driverName}`)}
        description={
          bulkDeleteRoutes && bulkDeleteRoutes.length > 1
            ? 'All selected delivery route manifests will be permanently deleted from Firestore.'
            : 'This permanently deletes the saved delivery route manifest from Firestore.'
        }
        confirmLabel={
          bulkDeleteRoutes && bulkDeleteRoutes.length > 1
            ? `Delete ${bulkDeleteRoutes.length} Routes`
            : 'Delete Route'
        }
        onCancel={() => {
          setDeletingRoute(null);
          setBulkDeleteRoutes(null);
        }}
        onConfirm={async () => {
          if (bulkDeleteRoutes && bulkDeleteRoutes.length > 0) {
            const res = await runBulkDelete(
              bulkDeleteRoutes.map((r) => r.id),
              (id) => deleteDeliveryRoute(id)
            );
            setSelectedRouteIds(clearSelection());
            setSelectRouteMode(false);
            if (res.failed > 0) {
              notifyToast('error', `Deleted ${res.succeeded}, failed to delete ${res.failed}.`);
            } else {
              notifyToast('success', `Deleted ${res.succeeded} route${res.succeeded === 1 ? '' : 's'}.`);
            }
            return;
          }
          if (deletingRoute) {
            await deleteDeliveryRoute(deletingRoute.id);
          }
        }}
      />
    </div>
  );
}

