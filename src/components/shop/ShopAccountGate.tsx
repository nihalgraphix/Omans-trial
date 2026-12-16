import React from 'react';
import {
  ArrowLeft,
  BarChart3,
  Bell,
  Clock,
  FileText,
  LayoutDashboard,
  Lock,
  MessageSquare,
  ShoppingBag,
  User,
  Wallet,
} from 'lucide-react';

interface GateConfig {
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  highlights: string[];
}

const GATE_COPY: Record<string, GateConfig> = {
  'shop-dashboard': {
    title: 'Shop Partner Dashboard',
    description:
      'Sign in to view your monthly wholesale spend, active order status, credit utilization, and one-click restock favorites.',
    icon: LayoutDashboard,
    highlights: [
      'Real-time order pipeline & spend vs. payment chart',
      'Saved reorder templates for weekly replenishment',
      'Direct quick-add for your most frequently purchased SKUs',
    ],
  },
  'shop-orders': {
    title: 'My Wholesale Orders',
    description:
      'Sign in to track live order approvals, dispatch progress, edit pending orders, and download delivery confirmations.',
    icon: ShoppingBag,
    highlights: [
      'Step-by-step live fulfillment tracker (Submitted to Delivered)',
      'Edit or cancel pending orders before warehouse approval',
      'One-click reorder of previous wholesale shipments',
    ],
  },
  'shop-history': {
    title: 'Order History Archive',
    description:
      'Sign in to inspect your completed, delivered, and archived wholesale orders with full line-item pricing records.',
    icon: Clock,
    highlights: [
      'Complete historical archive of all past deliveries',
      'Instant invoice PDF download per completed order',
      'Quickly clone any past shipment straight into your cart',
    ],
  },
  'shop-analytics': {
    title: 'Purchasing Analytics',
    description:
      'Sign in to analyze your procurement trends, top wholesale categories, average order value, and cash payment ratio.',
    icon: BarChart3,
    highlights: [
      'Monthly purchase volume and category spend breakdown',
      'Top ordered SKUs and unit cost visibility',
      'Partner tier discount savings summary',
    ],
  },
  'shop-dues': {
    title: 'Pending Payment Dues',
    description:
      'Sign in to review unpaid or partially paid wholesale orders, remaining cash due balances, and invoice PDFs.',
    icon: Wallet,
    highlights: [
      'Instant breakdown of unpaid and partial wholesale orders',
      'Live cash confirmed vs remaining balance due per order',
      'Download formatted PDF invoices straight from pending dues',
    ],
  },
  'shop-invoices': {
    title: 'Wholesale Tax Invoices',
    description:
      'Sign in to preview, print, and download formatted wholesale invoices and delivery challans for your shop records.',
    icon: FileText,
    highlights: [
      'GST-ready wholesale invoice PDFs for every order',
      'In-browser invoice preview and instant download',
      'Payment status and cash settlement proof on every receipt',
    ],
  },
  notifications: {
    title: 'Account Notifications',
    description:
      'Sign in to receive live alerts when orders are approved, packed, dispatched, or when cash payments are credited.',
    icon: Bell,
    highlights: [
      'Instant dispatch and order status change alerts',
      'Cash receipt confirmation notifications',
      "Direct announcements from Oman's administration",
    ],
  },
  messages: {
    title: 'Direct Dispatch Messaging',
    description:
      'Sign in to chat directly with our wholesale desk regarding stock availability, bulk quotes, or delivery timing.',
    icon: MessageSquare,
    highlights: [
      'Private, encrypted thread between your shop and dispatch',
      'Reference specific order numbers right inside messages',
      'Share delivery instructions or invoice queries anytime',
    ],
  },
  'shop-profile': {
    title: 'My Shop Profile & Delivery Map',
    description:
      'Sign in to customize your profile picture and display name, pin your exact shop unloading location on Google Maps, and manage credit & reorder lists.',
    icon: User,
    highlights: [
      'Upload your profile photo and edit your display or shop name anytime',
      'Pin your exact shop delivery entrance with Google Maps search, satellite view, and GPS',
      'Track partner tier discount, credit headroom, saved reorder lists, and live invoices',
    ],
  },
};

export function ShopAccountGate({
  tabId,
  brandName,
  onSignIn,
  onBackToCatalog,
}: {
  tabId: string;
  brandName: string;
  onSignIn: () => void;
  onBackToCatalog: () => void;
}) {
  const cfg = GATE_COPY[tabId] ?? {
    title: 'Registered Shop Feature',
    description: `Sign in with your ${brandName} shop account to access your private orders, pending dues, and account workspace.`,
    icon: Lock,
    highlights: [
      'Browse the wholesale catalog freely as a guest',
      'Sign in to place orders and unlock custom partner rates',
      'Access live delivery tracking, invoices, and pending dues',
    ],
  };

  const Icon = cfg.icon;

  return (
    <div className="max-w-2xl mx-auto py-8 sm:py-12">
      <div className="card-shell p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
            <Icon className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-[#858B95]">Sign in required · Registered Shop Workspace</div>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">{cfg.title}</h1>
            <p className="text-sm text-[#525866] dark:text-[#A1A5AE] leading-relaxed">{cfg.description}</p>
          </div>
        </div>

        <div className="border-t border-[#E9EBEF] dark:border-[#30333A] pt-5 space-y-2.5">
          <div className="text-xs font-semibold text-[#858B95]">Included when you sign in</div>
          <ul className="space-y-2 text-sm text-[#17191C] dark:text-[#E5E7EB]">
            {cfg.highlights.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <span className="text-[var(--accent)] font-semibold leading-5">·</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 transition-opacity"
          >
            <Lock className="w-4 h-4" />
            <span>Sign In or Create Shop Account</span>
          </button>
          <button
            type="button"
            onClick={onBackToCatalog}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:bg-[#F7F8FA] dark:hover:bg-[#22252B] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Products</span>
          </button>
        </div>
      </div>
    </div>
  );
}
