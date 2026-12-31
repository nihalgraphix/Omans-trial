export type UserRole = 'super_admin' | 'shop' | 'vip_shop' | 'distributor' | 'retail_partner';

export type AccountStatus = 'pending' | 'active' | 'suspended' | 'deactivated';

export type OrderStatus =
  | 'Pending'
  | 'Approved'
  | 'Delivered'
  | 'Completed'
  | 'Rejected'
  | 'Cancelled'
  | 'Amendment Requested'
  | 'Delivery Failed'
  | 'Returned';

export type PaymentStatus = 'Unpaid' | 'Partial' | 'Paid';

export type PaymentMethod = 'Cash on Delivery' | 'Cash Collection' | 'Cash Settlement';

export type UnitType =
  | 'Piece'
  | 'Kilogram'
  | 'Gram'
  | 'Litre'
  | 'Millilitre'
  | 'Box'
  | 'Packet'
  | 'Carton'
  | 'Dozen'
  | 'Custom';

export type ExpenseCategory =
  | 'Fuel'
  | 'Staff Salary'
  | 'Rent'
  | 'Electricity'
  | 'Loading & Unloading'
  | 'Packaging'
  | 'Transportation'
  | 'Miscellaneous';

export type DateRangePreset =
  | 'today'
  | 'yesterday'
  | 'last7'
  | 'thisMonth'
  | 'prevMonth'
  | 'thisYear'
  | 'all'
  | 'custom';

export interface RoleChangeRecord {
  fromRole: UserRole;
  toRole: UserRole;
  fromTitle: string;
  toTitle: string;
  changedBy: string;
  changedAt: string;
  note?: string;
}

export interface SavedShoppingList {
  id: string;
  name: string;
  items: { productId: string; quantity: number }[];
  createdAt: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  businessTitle: string;
  accountStatus: AccountStatus;
  profileComplete: boolean;
  shopName?: string;
  ownerName?: string;
  phone?: string;
  contactPerson?: string;
  shopAddress?: string;
  deliveryAddress?: string;
  deliveryLat?: number;
  deliveryLng?: number;
  gstNumber?: string;
  businessReg?: string;
  creditLimit: number;
  avatarUrl?: string;
  googlePhotoUrl?: string;
  avatarCustomized?: boolean;
  notifyOrders?: boolean;
  notifyPayments?: boolean;
  notifyChat?: boolean;
  customPrices?: Record<string, number>;
  roleHistory?: RoleChangeRecord[];
  savedLists?: SavedShoppingList[];
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  imageUrl?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  barcode?: string;
  description?: string;
  categoryId: string;
  categoryName: string;
  unitType: UnitType | string;
  purchaseCost: number;
  wholesalePrice: number;
  discountPercent?: number;
  availableStock: number;
  reservedStock: number;
  damagedStock?: number;
  expiredStock?: number;
  returnedStock?: number;
  minStockLevel: number;
  expiryDate?: string;
  enabled: boolean;
  featured: boolean;
  archived: boolean;
  promoLabel?: string;
  imageUrl?: string;
  images?: string[];
  shopPrices?: Record<string, number>;
  createdAt: string;
  updatedAt: string;
}

export interface OrderItem {
  productId: string;
  productName: string;
  sku: string;
  unitType: string;
  quantity: number;
  unitPrice: number;
  purchaseCost: number;
  discountPercent: number;
  lineTotal: number;
  lineCost: number;
}

export interface OrderStatusEvent {
  status: OrderStatus;
  timestamp: string;
  actor: string;
  note?: string;
}

export interface DeliveryProof {
  recipientName: string;
  deliveredAt: string;
  remarks?: string;
  signatureText?: string;
  photoUrl?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  shopId: string;
  shopName: string;
  shopPhone?: string;
  deliveryAddress: string;
  deliveryLat?: number;
  deliveryLng?: number;
  status: OrderStatus;
  items: OrderItem[];
  subtotal: number;
  discountTotal: number;
  deliveryCharge: number;
  grandTotal: number;
  costOfGoods: number;
  cashReceived: number;
  outstandingBalance: number;
  paymentStatus: PaymentStatus;
  notes?: string;
  rejectionReason?: string;
  amendmentNote?: string;
  routeId?: string;
  driverName?: string;
  deliveryProof?: DeliveryProof;
  statusHistory: OrderStatusEvent[];
  createdAt: string;
  updatedAt: string;
}

export type StockMovementType =
  | 'reserve'
  | 'release'
  | 'deduct'
  | 'purchase'
  | 'return'
  | 'damage'
  | 'expiry'
  | 'adjustment';

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  type: StockMovementType;
  quantityDelta: number;
  referenceId?: string;
  note?: string;
  actorUid: string;
  createdAt: string;
}

export type PaymentCollectionStatus = 'Not Completed' | 'Pending Payment' | 'Completed';

export interface PaymentRecordItem {
  productId: string;
  productName: string;
  sku: string;
  unitType: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface PaymentCashHistoryEntry {
  id: string;
  amount: number;
  previousAmount: number;
  delta: number;
  method: PaymentMethod;
  collectedBy?: string;
  notes?: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  receiptNumber: string;
  shopId: string;
  shopName: string;
  orderId?: string;
  orderNumber?: string;
  items?: PaymentRecordItem[];
  orderTotal?: number;
  cumulativeCashReceived?: number;
  remainingBalance?: number;
  collectionStatus?: PaymentCollectionStatus;
  amount: number;
  method: PaymentMethod;
  source: 'online' | 'offline';
  collectedBy?: string;
  notes?: string;
  cashHistory?: PaymentCashHistoryEntry[];
  idempotencyKey: string;
  createdAt: string;
  updatedAt?: string;
}

export type LedgerEntryType =
  | 'order_debit'
  | 'cash_credit'
  | 'return_adjustment'
  | 'discount_adjustment'
  | 'credit_note'
  | 'manual_correction';

export interface ShopLedgerEntry {
  id: string;
  shopId: string;
  shopName: string;
  entryType: LedgerEntryType;
  referenceId?: string;
  description: string;
  debit: number;
  credit: number;
  createdAt: string;
}

export interface OfflineSaleItem {
  productId: string;
  productName: string;
  sku: string;
  unitType?: string;
  quantity: number;
  unitPrice: number;
  purchaseCost: number;
  lineTotal: number;
  lineCost: number;
}

export interface OfflineSaleCollectionEntry {
  id: string;
  receiptNumber: string;
  amount: number;
  method: string;
  collectedBy?: string;
  notes?: string;
  createdAt: string;
}

export interface OfflineSale {
  id: string;
  transactionId: string;
  customerName: string;
  customerPhone?: string;
  items: OfflineSaleItem[];
  subtotal: number;
  discount: number;
  grandTotal: number;
  costOfGoods: number;
  cashReceived: number;
  outstandingBalance: number;
  paymentStatus?: PaymentStatus;
  paymentMethod: string;
  collectionHistory?: OfflineSaleCollectionEntry[];
  reversed: boolean;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface Expense {
  id: string;
  transactionId: string;
  category: ExpenseCategory | string;
  amount: number;
  description: string;
  paymentMethod: string;
  source: 'online' | 'offline' | 'shared';
  reversed: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface DeliveryStop {
  stopIndex: number;
  shopId: string;
  shopName: string;
  address: string;
  lat: number;
  lng: number;
  orderIds: string[];
  orderNumbers: string[];
  expectedCash: number;
  status: 'pending' | 'delivered' | 'failed';
  proof?: DeliveryProof;
}

export interface DeliveryRoute {
  id: string;
  routeName: string;
  driverName: string;
  status: 'planned' | 'in_progress' | 'completed';
  stops: DeliveryStop[];
  estimatedDistanceKm: number;
  estimatedDurationMin: number;
  actualDistanceKm?: number;
  routeExpenses?: number;
  expectedCash: number;
  actualCashCollected?: number;
  settlementDate?: string;
  settlementNotes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface Conversation {
  id: string;
  shopId: string;
  shopName: string;
  lastMessage: string;
  unreadByAdmin: number;
  unreadByShop: number;
  status?: 'open' | 'closed';
  assignedToName?: string;
  bookmarked?: boolean;
  mutedByAdmin?: boolean;
  flagged?: boolean;
  flagReason?: string;
  blocked?: boolean;
  adminNote?: string;
  updatedAt: string;
}

export type ChatAttachmentType =
  | 'image'
  | 'pdf'
  | 'document'
  | 'video'
  | 'camera'
  | 'audio'
  | 'contact'
  | 'poll'
  | 'event'
  | 'sticker';

export interface ChatMessage {
  id: string;
  senderUid: string;
  senderRole: 'super_admin' | 'shop';
  senderName: string;
  text: string;
  orderNumber?: string;
  attachmentName?: string;
  attachmentType?: ChatAttachmentType;
  attachmentUrl?: string;
  replyToId?: string;
  replyToSender?: string;
  replyToText?: string;
  pinned?: boolean;
  reactions?: Record<string, string[]>;
  editedAt?: string;
  read: boolean;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  recipientUid: string;
  recipientRole: 'super_admin' | 'shop';
  title: string;
  body: string;
  category: 'order' | 'shop' | 'payment' | 'inventory' | 'delivery' | 'chat' | 'system';
  referenceId?: string;
  read: boolean;
  archived?: boolean;
  createdAt: string;
}

export type HeroSlideCtaAction = 'catalog' | 'categories' | 'cart' | 'quick-order' | 'sign-in';

export interface HeroSlide {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  imageUrl: string;
  ctaLabel?: string;
  ctaAction?: HeroSlideCtaAction;
  active: boolean;
}

export interface NotificationSettings {
  inAppToasts: boolean;
  osPushEnabled: boolean;
  orders: boolean;
  payments: boolean;
  chat: boolean;
  inventory: boolean;
  system: boolean;
}

export interface SiteSettings {
  brandName: string;
  tagline: string;
  logoUrl?: string;
  headerText: string;
  homepageTitle: string;
  homepageDescription: string;
  heroSlides?: HeroSlide[];
  heroAutoplaySeconds?: number;
  welcomeMessage: string;
  announcement: string;
  accentColor: string;
  contactPhone: string;
  contactEmail: string;
  businessAddress: string;
  depotLat: number;
  depotLng: number;
  invoiceFooter: string;
  footerText: string;
  currencySymbol: string;
  showOutOfStock?: boolean;
  /** Single switch: when true (default), show stock counts on the shopping web and block orders when out of stock; when false, hide stock counts on the shopping web and allow ordering even when out of stock. */
  enforceStorefrontStock?: boolean;
  lowStockConfig?: LowStockThresholdConfig;
  notificationSettings?: NotificationSettings;
  adminDisplayName?: string;
  adminAvatarUrl?: string;
  adminTitle?: string;
  updatedAt: string;
}

export interface LowStockThresholdConfig {
  mode: 'per_product' | 'global';
  globalThreshold: number;
  criticalPercent: number;
  watchBufferPercent: number;
  showHealthyBadge: boolean;
  outOfStockLabel: string;
  criticalLabel: string;
  lowLabel: string;
  watchLabel: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId?: string;
  details: string;
  createdAt: string;
}

export interface CartItem {
  productId: string;
  quantity: number;
}

export interface RolePrivilegeConfig {
  role: UserRole;
  title: string;
  discountBonusPct: number;
  priorityDispatch: boolean;
  bulkCsvOrder: boolean;
  creditTermsLabel: string;
}

export const SUPER_ADMIN_EMAIL = 'nihal.graphix@gmail.com';

export const ROLE_CONFIGS: Record<UserRole, RolePrivilegeConfig> = {
  super_admin: {
    role: 'super_admin',
    title: 'Super Administrator',
    discountBonusPct: 0,
    priorityDispatch: true,
    bulkCsvOrder: true,
    creditTermsLabel: 'Full System Control',
  },
  shop: {
    role: 'shop',
    title: 'Registered Shop',
    discountBonusPct: 0,
    priorityDispatch: false,
    bulkCsvOrder: false,
    creditTermsLabel: 'Cash on Delivery',
  },
  retail_partner: {
    role: 'retail_partner',
    title: 'Retail Partner',
    discountBonusPct: 2,
    priorityDispatch: false,
    bulkCsvOrder: true,
    creditTermsLabel: '7-Day Cash Credit',
  },
  vip_shop: {
    role: 'vip_shop',
    title: 'VIP Wholesale Shop',
    discountBonusPct: 5,
    priorityDispatch: true,
    bulkCsvOrder: true,
    creditTermsLabel: '14-Day Priority Settlement',
  },
  distributor: {
    role: 'distributor',
    title: 'Regional Distributor',
    discountBonusPct: 8,
    priorityDispatch: true,
    bulkCsvOrder: true,
    creditTermsLabel: '30-Day Trade Ledger',
  },
};
