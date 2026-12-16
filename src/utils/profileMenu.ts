import type { ProfileTab } from '../components/profile/UserProfileHub';

export type ProfileMenuActionId =
  | 'my-profile'
  | 'orders'
  | 'messages'
  | 'account-settings';

export interface ProfileMenuAction {
  id: ProfileMenuActionId;
  label: string;
  targetNavTab: string;
  targetProfileTab?: ProfileTab;
  badge?: number;
}

export function buildProfileMenuActions(params: {
  isSuperAdmin: boolean;
  unreadMessages: number;
  pendingOrdersCount: number;
}): ProfileMenuAction[] {
  const { isSuperAdmin, unreadMessages, pendingOrdersCount } = params;

  if (isSuperAdmin) {
    return [
      {
        id: 'my-profile',
        label: 'My profile',
        targetNavTab: 'admin-profile',
        targetProfileTab: 'overview',
      },
      {
        id: 'orders',
        label: 'Orders',
        targetNavTab: 'orders',
        badge: pendingOrdersCount > 0 ? pendingOrdersCount : undefined,
      },
      {
        id: 'messages',
        label: 'Messages',
        targetNavTab: 'messages',
        badge: unreadMessages > 0 ? unreadMessages : undefined,
      },
      {
        id: 'account-settings',
        label: 'Account settings',
        targetNavTab: 'system-settings',
      },
    ];
  }

  return [
    {
      id: 'my-profile',
      label: 'My profile',
      targetNavTab: 'shop-profile',
      targetProfileTab: 'overview',
    },
    {
      id: 'orders',
      label: 'My orders',
      targetNavTab: 'shop-orders',
    },
    {
      id: 'messages',
      label: 'Messages',
      targetNavTab: 'messages',
      badge: unreadMessages > 0 ? unreadMessages : undefined,
    },
    {
      id: 'account-settings',
      label: 'Account settings',
      targetNavTab: 'shop-profile',
      targetProfileTab: 'account',
    },
  ];
}

export function buildStoreSharePayload(params: {
  brandName?: string;
  tagline?: string;
  origin?: string;
}): { title: string; text: string; url: string } {
  const title = (params.brandName || "Oman's").trim() || "Oman's";
  const tagline = (params.tagline || '').trim();
  const url = (params.origin || '').trim();
  return {
    title,
    text: `Browse and order wholesale products from ${title}${
      tagline ? ` — ${tagline}` : ''
    }.`,
    url,
  };
}
