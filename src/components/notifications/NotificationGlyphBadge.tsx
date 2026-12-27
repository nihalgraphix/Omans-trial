import React from 'react';
import {
  Bell,
  Clock,
  CreditCard,
  MessageSquare,
  Package,
  Settings,
  Store,
  Truck,
} from 'lucide-react';
import type { AppNotification } from '../../types';

export interface NotificationBadgeTone {
  outer: string;
  icon: React.ReactNode;
}

/**
 * Returns the soft glowing circular icon badge style matching the rounded
 * glass notification design across chat, reminders, orders, payments, and system alerts.
 */
export function getNotificationBadgeStyle(category: AppNotification['category']): NotificationBadgeTone {
  switch (category) {
    case 'chat':
      return {
        outer:
          'bg-gradient-to-br from-[#DCEBFF] to-[#C6E0FF] text-[#1D74F5] ring-1 ring-[#7FB2FF]/45 shadow-[0_4px_12px_-3px_rgba(29,116,245,0.35)] dark:from-[#1B2C45] dark:to-[#17253B] dark:text-[#60A5FA] dark:ring-[#3B82F6]/35',
        icon: <MessageSquare className="w-[18px] h-[18px]" strokeWidth={2.1} />,
      };
    case 'payment':
      return {
        outer:
          'bg-gradient-to-br from-[#FFE8D6] to-[#FFD5B5] text-[#EA580C] ring-1 ring-[#FDBA74]/55 shadow-[0_4px_12px_-3px_rgba(234,88,12,0.32)] dark:from-[#3C2418] dark:to-[#321E14] dark:text-[#FB923C] dark:ring-[#EA580C]/35',
        icon: <CreditCard className="w-[18px] h-[18px]" strokeWidth={2.1} />,
      };
    case 'inventory':
      return {
        outer:
          'bg-gradient-to-br from-[#FFE8D6] to-[#FFD5B5] text-[#EA580C] ring-1 ring-[#FDBA74]/55 shadow-[0_4px_12px_-3px_rgba(234,88,12,0.32)] dark:from-[#3C2418] dark:to-[#321E14] dark:text-[#FB923C] dark:ring-[#EA580C]/35',
        icon: <Clock className="w-[18px] h-[18px]" strokeWidth={2.1} />,
      };
    case 'system':
      return {
        outer:
          'bg-gradient-to-br from-[#F1E4FF] to-[#E2CCFF] text-[#9333EA] ring-1 ring-[#C084FC]/50 shadow-[0_4px_12px_-3px_rgba(147,51,234,0.32)] dark:from-[#2C1E3D] dark:to-[#241833] dark:text-[#C084FC] dark:ring-[#9333EA]/35',
        icon: <Settings className="w-[18px] h-[18px]" strokeWidth={2.1} />,
      };
    case 'delivery':
      return {
        outer:
          'bg-gradient-to-br from-[#DCFCE7] to-[#BBF7D0] text-[#15803D] ring-1 ring-[#4ADE80]/45 shadow-[0_4px_12px_-3px_rgba(21,128,61,0.28)] dark:from-[#163022] dark:to-[#12261C] dark:text-[#4ADE80] dark:ring-[#22C55E]/35',
        icon: <Truck className="w-[18px] h-[18px]" strokeWidth={2.1} />,
      };
    case 'order':
      return {
        outer:
          'bg-gradient-to-br from-[#FFF4CC] to-[#FEE8A0] text-[#B45309] ring-1 ring-[#FCD34D]/60 shadow-[0_4px_12px_-3px_rgba(217,119,6,0.32)] dark:from-[#3A2E14] dark:to-[#302510] dark:text-[#FBBF24] dark:ring-[#D97706]/35',
        icon: <Package className="w-[18px] h-[18px]" strokeWidth={2.1} />,
      };
    case 'shop':
      return {
        outer:
          'bg-gradient-to-br from-[#FFF4CC] to-[#FEE8A0] text-[#B45309] ring-1 ring-[#FCD34D]/60 shadow-[0_4px_12px_-3px_rgba(217,119,6,0.32)] dark:from-[#3A2E14] dark:to-[#302510] dark:text-[#FBBF24] dark:ring-[#D97706]/35',
        icon: <Store className="w-[18px] h-[18px]" strokeWidth={2.1} />,
      };
    default:
      return {
        outer:
          'bg-gradient-to-br from-[#FFF4CC] to-[#FEE8A0] text-[#B45309] ring-1 ring-[#FCD34D]/60 shadow-[0_4px_12px_-3px_rgba(217,119,6,0.32)] dark:from-[#3A2E14] dark:to-[#302510] dark:text-[#FBBF24] dark:ring-[#D97706]/35',
        icon: <Bell className="w-[18px] h-[18px]" strokeWidth={2.1} />,
      };
  }
}

export function NotificationGlyphBadge({
  category,
  size = 'md',
}: {
  category: AppNotification['category'];
  size?: 'sm' | 'md';
}) {
  const tone = getNotificationBadgeStyle(category);
  const sizeClass = size === 'sm' ? 'w-10 h-10' : 'w-11 h-11';
  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} rounded-full flex items-center justify-center shrink-0 ${tone.outer}`}
    >
      {tone.icon}
    </span>
  );
}
