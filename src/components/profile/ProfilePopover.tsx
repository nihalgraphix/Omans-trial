import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  LogOut,
  MessageSquare,
  Settings,
  ShoppingBag,
  User,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import {
  buildProfileMenuActions,
  buildStoreSharePayload,
  type ProfileMenuActionId,
} from '../../utils/profileMenu';
import { LIQUID_SPRING } from '../../utils/liquidMotion';
import { UserAvatar } from '../ui/Primitives';
import type { ProfileTab } from './UserProfileHub';

interface ProfilePopoverProps {
  avatarUrl: string;
  fallbackAvatarUrl?: string;
  activeTab: string;
  unreadMessages: number;
  pendingOrdersCount: number;
  onOpenProfile: (tab: ProfileTab) => void;
  onNavigate: (tab: string) => void;
}

const ACTION_ICONS: Record<ProfileMenuActionId, React.ComponentType<{ className?: string }>> = {
  'my-profile': User,
  orders: ShoppingBag,
  messages: MessageSquare,
  'account-settings': Settings,
};

export function ProfilePopover({
  avatarUrl,
  fallbackAvatarUrl,
  activeTab,
  unreadMessages,
  pendingOrdersCount,
  onOpenProfile,
  onNavigate,
}: ProfilePopoverProps) {
  const { currentUser, isSuperAdmin, settings, logout, notifyToast } = useApp();
  const [open, setOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleShareStore = async () => {
    if (sharing) return;
    setSharing(true);
    const payload = buildStoreSharePayload({
      brandName: settings.brandName,
      tagline: settings.tagline,
      origin: typeof window !== 'undefined' ? window.location.origin : '',
    });

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share(payload);
        setOpen(false);
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(payload.url);
        notifyToast('success', 'Storefront link copied to clipboard.');
        setOpen(false);
        return;
      }
      notifyToast('info', `Share link: ${payload.url}`);
      setOpen(false);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(payload.url);
          notifyToast('success', 'Storefront link copied to clipboard.');
          setOpen(false);
          return;
        } catch {
          // Ignore clipboard fallback error
        }
      }
      notifyToast('error', 'Could not share store link automatically.');
    } finally {
      setSharing(false);
    }
  };

  const isProfileActive =
    activeTab === 'shop-profile' || activeTab === 'admin-profile';

  const menuItems = buildProfileMenuActions({
    isSuperAdmin,
    unreadMessages,
    pendingOrdersCount,
  }).map((item) => ({
    ...item,
    icon: ACTION_ICONS[item.id],
    onClick: () => {
      setOpen(false);
      if (item.targetProfileTab) {
        onOpenProfile(item.targetProfileTab);
      } else {
        onNavigate(item.targetNavTab);
      }
    },
  }));

  return (
    <div ref={containerRef} className="relative shrink-0 ml-1.5 md:ml-1">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Open account menu"
        aria-expanded={open}
        aria-haspopup="menu"
        title={currentUser?.fullName || 'Account menu'}
        className={`relative w-[36px] h-[36px] md:w-10 md:h-10 rounded-full overflow-hidden bg-white dark:bg-[#232730] shadow-[0_2px_8px_rgba(15,23,42,0.1)] dark:shadow-none hover:ring-2 hover:ring-[#0B0B0D]/15 dark:hover:ring-white/25 transition-all shrink-0 flex items-center justify-center p-0.5 ${
          open || isProfileActive
            ? 'ring-2 ring-[#0B0B0D] dark:ring-white'
            : ''
        }`}
      >
        <UserAvatar
          src={avatarUrl}
          fallbackSrc={fallbackAvatarUrl}
          name={currentUser?.fullName}
          fallbackName={currentUser?.shopName || currentUser?.email}
          size="md"
          tone="accent"
          className="w-full h-full border-0"
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            data-lenis-prevent
            role="menu"
            aria-label="Profile actions"
            initial={{ opacity: 0, scale: 0.94, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -6 }}
            transition={LIQUID_SPRING}
            style={{ transformOrigin: 'top right' }}
            className="fixed right-3 top-[64px] sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-3 w-[min(262px,calc(100vw-1.5rem))] sm:w-[258px] z-50"
          >
            <div className="rounded-2xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A] shadow-xl overflow-hidden">
              <div className="p-2 space-y-0.5">
                {menuItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      onClick={item.onClick}
                      className="w-full flex items-center justify-between gap-3 px-3 py-2.5 min-h-[42px] rounded-xl text-[14px] font-normal text-[#1F2328] dark:text-[#EDEEF0] hover:bg-[#F4F5F7] dark:hover:bg-[#22252B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors text-left"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon className="w-[18px] h-[18px] text-[#374151] dark:text-[#B4BAC5] shrink-0" />
                        <span className="truncate whitespace-nowrap">{item.label}</span>
                      </span>
                      {typeof item.badge === 'number' && item.badge > 0 && (
                        <span className="text-xs font-mono-num font-semibold text-[var(--accent)] shrink-0">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}

                <div className="pt-2 pb-1 px-1">
                  <button
                    type="button"
                    role="menuitem"
                    disabled={sharing}
                    onClick={() => void handleShareStore()}
                    className="w-full h-10 px-4 rounded-xl bg-[#1E2022] hover:bg-[#2B2E31] text-white dark:bg-[#F5F5F5] dark:hover:bg-[#E4E6EA] dark:text-[#111315] text-[13.5px] font-medium flex items-center justify-center transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    {sharing ? 'Sharing...' : isSuperAdmin ? 'Share Store' : 'Share Catalog'}
                  </button>
                </div>
              </div>

              <div className="border-t border-[#E9EBEF] dark:border-[#30333A] p-2">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    void logout();
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 min-h-[42px] rounded-xl text-[14px] font-normal text-[#1F2328] dark:text-[#EDEEF0] hover:bg-red-50 dark:hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] transition-colors text-left"
                >
                  <LogOut className="w-[18px] h-[18px] shrink-0" />
                  <span className="whitespace-nowrap">Log out</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
