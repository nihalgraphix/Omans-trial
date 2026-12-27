import type { SiteSettings } from '../types';
import { DEFAULT_LOW_STOCK_CONFIG } from '../utils/lowStockAlerts';
import { DEFAULT_BRAND_LOGO_URL } from '../utils/brandLogo';
import { DEFAULT_DEPOT_ADDRESS, DEFAULT_MAP_COORDS } from '../utils/mapLocation';
import { DEFAULT_NOTIFICATION_SETTINGS } from '../utils/pwaNotifications';

export const BRAND_HERO_IMAGE = '/src/assets/images/hero_wholesale_depot_1796651055180.jpg';

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  brandName: "Oman's",
  tagline: 'Foods & Beverages & Direct Trade Distribution',
  logoUrl: DEFAULT_BRAND_LOGO_URL,
  headerText: 'Scheduled dispatch across metro zones · Cash on Delivery & Trade Ledger',
  homepageTitle: 'Direct Wholesale Supply for Modern Retail Partners',
  homepageDescription:
    'Manage wholesale catalog pricing, live inventory reservations, cash ledgers, offline counter sales, and route deliveries in one unified workspace.',
  heroSlides: [],
  heroAutoplaySeconds: 6,
  welcomeMessage: 'Welcome to your wholesale trade portal.',
  announcement: '',
  accentColor: '#2563EB',
  contactPhone: '',
  contactEmail: '',
  businessAddress: DEFAULT_DEPOT_ADDRESS,
  depotLat: DEFAULT_MAP_COORDS.lat,
  depotLng: DEFAULT_MAP_COORDS.lng,
  invoiceFooter: 'Cash Settlement Only',
  footerText: "© 2026 Oman's Foods & Beverages. All rights reserved.",
  currencySymbol: '₹',
  showOutOfStock: true,
  enforceStorefrontStock: true,
  lowStockConfig: { ...DEFAULT_LOW_STOCK_CONFIG },
  notificationSettings: { ...DEFAULT_NOTIFICATION_SETTINGS },
  updatedAt: new Date().toISOString(),
};
