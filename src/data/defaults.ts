import type { SiteSettings } from '../types';
import { DEFAULT_LOW_STOCK_CONFIG } from '../utils/lowStockAlerts';

export const BRAND_HERO_IMAGE = '/src/assets/images/hero_wholesale_depot_1796651055180.jpg';

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  brandName: "Oman's",
  tagline: 'Food Products & Direct Trade Distribution',
  logoUrl: '',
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
  businessAddress: 'Central Distribution Hub',
  depotLat: 12.9716,
  depotLng: 77.5946,
  invoiceFooter: 'Cash Settlement Only',
  footerText: "© 2026 Oman's Food Products. All rights reserved.",
  currencySymbol: '₹',
  showOutOfStock: true,
  enforceStorefrontStock: true,
  lowStockConfig: { ...DEFAULT_LOW_STOCK_CONFIG },
  updatedAt: new Date().toISOString(),
};
