import type { HeroSlide, SiteSettings } from '../types';

export const BRAND_HERO_IMAGE = '/src/assets/images/hero_wholesale_depot_1796651055180.jpg';
export const BULK_PALLETS_HERO_IMAGE = '/src/assets/images/hero_bulk_supply_pallets_1796826543478.jpg';
export const EXPRESS_DISPATCH_HERO_IMAGE = '/src/assets/images/hero_express_dispatch_fleet_1796826543405.jpg';

export const HERO_SLIDE_PRESETS: { label: string; imageUrl: string }[] = [
  { label: 'Central Warehouse & Showroom', imageUrl: BRAND_HERO_IMAGE },
  { label: 'Bulk Goods & Pallet Aisles', imageUrl: BULK_PALLETS_HERO_IMAGE },
  { label: 'Express Dispatch Loading Bay', imageUrl: EXPRESS_DISPATCH_HERO_IMAGE },
];

export const DEFAULT_HERO_SLIDES: HeroSlide[] = [
  {
    id: 'slide-depot-supply',
    eyebrow: 'Scheduled dispatch across metro zones · Cash on Delivery & Trade Ledger',
    title: 'Direct Wholesale Supply for Modern Retail Partners',
    description:
      'Browse live bulk catalog pricing, reserve warehouse inventory in real time, and place verified shop orders from one unified food products catalog.',
    imageUrl: BRAND_HERO_IMAGE,
    ctaLabel: 'Browse Categories',
    ctaAction: 'categories',
    active: true,
  },
  {
    id: 'slide-bulk-volume',
    eyebrow: 'Tiered partner rates · Volume discounts for verified shops',
    title: 'Stock Your Shelves Faster with Bulk SKU Quick-Order',
    description:
      'Upload CSV restock lists, lock custom partner rates automatically, and save recurring shopping templates for one-click weekly replenishment.',
    imageUrl: BULK_PALLETS_HERO_IMAGE,
    ctaLabel: 'Open Quick Order Pad',
    ctaAction: 'quick-order',
    active: true,
  },
  {
    id: 'slide-express-dispatch',
    eyebrow: 'Same-day route scheduling · Transparent cash settlement',
    title: 'Reliable Route Delivery with Complete Invoice & Ledger Clarity',
    description:
      'Track every order from approval to doorstep delivery, inspect running cash statements, and download tax-ready PDF invoices anytime.',
    imageUrl: EXPRESS_DISPATCH_HERO_IMAGE,
    ctaLabel: 'Review Shopping Cart',
    ctaAction: 'cart',
    active: true,
  },
];

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  brandName: 'OMANS',
  tagline: 'Food Products & Direct Trade Distribution',
  headerText: 'Scheduled dispatch across metro zones · Cash on Delivery & Trade Ledger',
  homepageTitle: 'Direct Wholesale Supply for Modern Retail Partners',
  homepageDescription:
    'Manage wholesale catalog pricing, live inventory reservations, cash ledgers, offline counter sales, and route deliveries in one unified workspace.',
  heroSlides: DEFAULT_HERO_SLIDES,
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
  footerText: '© 2026 OMANS Food Products. All rights reserved.',
  currencySymbol: '₹',
  showOutOfStock: true,
  updatedAt: new Date().toISOString(),
};
