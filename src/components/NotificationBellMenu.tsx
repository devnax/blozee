'use client';

import {
  ArrowRight,
  Bell,
  CheckCheck,
  Heart,
  MessageSquare,
  Settings,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatRelativeTime } from '@/lib/sanitize';
import type { UserNotification } from '@/lib/types';
import { useApp } from './AppProviders';

interface NotificationBellMenuProps {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}

function getInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'B'
  );
}

function NotificationTypeBadge({ type }: { type: UserNotification['type'] }) {
  if (type === 'like') {
    return (
      <span className="w-4.5 h-4.5 rounded-full bg-rose-600 text-white inline-flex items-center justify-center ring-2 ring-white dark:ring-[#161922]">
        <Heart className="w-2.5 h-2.5 fill-current" />
      </span>
    );
  }
  if (type === 'comment') {
    return (
      <span className="w-4.5 h-4.5 rounded-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 inline-flex items-center justify-center ring-2 ring-white dark:ring-[#161922]">
        <MessageSquare className="w-2.5 h-2.5" />
      </span>
    );
  }
  return (
    <span className="w-4.5 h-4.5 rounded-full bg-emerald-600 text-white inline-flex items-center justify-center ring-2 ring-white dark:ring-[#161922]">
      <UserPlus className="w-2.5 h-2.5" />
    </span>
  );
}

export default function NotificationBellMenu({
  open,
  onToggle,
  onClose,
}: NotificationBellMenuProps) {
  const {
    notifications,
    unreadCount,
    refreshActivity,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    clearAllNotifications,
  } = useApp();
  const [filterTab, setFilterTab] = useState<'all' | 'unread'>('all');

  const visibleItems =
    filterTab === 'unread' ? notifications.filter((n) => !n.read) : notifications;

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen !== open) {
          if (nextOpen) {
            onToggle();
            void refreshActivity();
          } else {
            onClose();
          }
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={
            unreadCount > 0
              ? `Notifications, ${unreadCount} unread`
              : 'Notifications'
          }
          className={`relative w-10 h-10 rounded-full shrink-0 ${
            open
              ? 'border-[#9a3412] dark:border-[#ea8c55] bg-[#9a3412]/[0.07] dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55] ring-2 ring-[#9a3412]/20 dark:ring-[#ea8c55]/25'
              : ''
          }`}
        >
          <Bell className="w-[18px] h-[18px]" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-[10px] font-bold leading-none inline-flex items-center justify-center tabular-nums ring-2 ring-white dark:ring-[#161922] shadow-xs">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={10}
        className="w-[calc(100vw-1.5rem)] sm:w-[390px] p-0 rounded-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 pt-3.5 pb-3 border-b border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-stone-950 dark:text-stone-50">
                Notifications
              </h2>
              {unreadCount > 0 && (
                <Badge
                  variant="secondary"
                  className="bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55] text-[11px] font-semibold tabular-nums"
                >
                  {unreadCount} new
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => void markAllNotificationsRead()}
                  title="Mark all as read"
                >
                  <CheckCheck className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                  <span>Mark read</span>
                </Button>
              )}
              <Button
                asChild
                variant="ghost"
                size="icon-xs"
                title="Notification settings"
                aria-label="Notification settings"
              >
                <Link href="/settings" onClick={onClose}>
                  <Settings className="w-3.5 h-3.5" />
                </Link>
              </Button>
            </div>
          </div>

          <Tabs
            value={filterTab}
            onValueChange={(v) => setFilterTab(v === 'unread' ? 'unread' : 'all')}
            className="mt-2.5"
          >
            <TabsList className="h-8">
              <TabsTrigger value="all" className="text-xs px-2.5 py-1">
                All ({notifications.length})
              </TabsTrigger>
              <TabsTrigger value="unread" className="text-xs px-2.5 py-1">
                Unread ({unreadCount})
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        {/* Notification List */}
        <div className="max-h-[370px] overflow-y-auto divide-y divide-stone-100 dark:divide-stone-800/80">
          {visibleItems.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <div className="w-10 h-10 rounded-full bg-stone-100 dark:bg-stone-800/80 text-stone-400 mx-auto flex items-center justify-center mb-3">
                <Bell className="w-4 h-4" />
              </div>
              <p className="text-sm font-medium text-stone-800 dark:text-stone-200">
                {filterTab === 'unread'
                  ? 'You are all caught up'
                  : 'No notifications yet'}
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 max-w-[240px] mx-auto leading-relaxed">
                {filterTab === 'unread'
                  ? 'All reader likes, comments, and new followers have been read.'
                  : 'When readers like, comment, or follow your work, updates appear here.'}
              </p>
            </div>
          ) : (
            visibleItems.slice(0, 20).map((item) => {
              const targetHref =
                item.type === 'follow'
                  ? '/notifications'
                  : `/post/${item.postSlug || item.postId}`;

              return (
                <div
                  key={item.id}
                  className={`group relative flex items-start gap-3 px-4 py-3 transition-colors hover:bg-stone-50 dark:hover:bg-stone-900/50 ${
                    !item.read
                      ? 'bg-[#9a3412]/[0.035] dark:bg-[#ea8c55]/[0.05]'
                      : ''
                  }`}
                >
                  <div className="relative shrink-0 mt-0.5">
                    {item.actorPhoto ? (
                      <img
                        src={item.actorPhoto}
                        alt={item.actorName}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover border border-stone-200 dark:border-stone-700"
                      />
                    ) : (
                      <span className="w-9 h-9 rounded-full bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-200 text-xs font-semibold inline-flex items-center justify-center border border-stone-200 dark:border-stone-700">
                        {getInitials(item.actorName)}
                      </span>
                    )}
                    <span className="absolute -bottom-1 -right-1">
                      <NotificationTypeBadge type={item.type} />
                    </span>
                  </div>

                  <Link
                    href={targetHref}
                    onClick={() => {
                      if (!item.read) void markNotificationRead(item.id);
                      onClose();
                    }}
                    className="min-w-0 flex-1 pr-5"
                  >
                    <p className="text-[13px] leading-snug text-stone-800 dark:text-stone-200">
                      <span className="font-semibold text-stone-950 dark:text-stone-50">
                        {item.actorName}
                      </span>{' '}
                      {item.type === 'like'
                        ? 'liked'
                        : item.type === 'comment'
                          ? 'commented on'
                          : 'started following you'}
                      {item.type !== 'follow' && item.postTitle ? (
                        <>
                          {' '}
                          <span className="font-medium text-[#9a3412] dark:text-[#ea8c55]">
                            {item.postTitle}
                          </span>
                        </>
                      ) : null}
                    </p>

                    {item.type === 'comment' && item.excerpt && (
                      <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 line-clamp-2 italic">
                        “{item.excerpt}”
                      </p>
                    )}

                    <p className="text-[11px] text-stone-400 dark:text-stone-500 mt-1 tabular-nums">
                      {formatRelativeTime(item.createdAt)}
                    </p>
                  </Link>

                  <div className="flex flex-col items-end gap-1.5 shrink-0 pt-1">
                    {!item.read && (
                      <span
                        title="Unread"
                        className="w-2 h-2 rounded-full bg-[#9a3412] dark:bg-[#ea8c55]"
                      />
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        void deleteNotification(item.id);
                      }}
                      aria-label="Dismiss notification"
                      title="Dismiss"
                      className="size-6 opacity-0 group-hover:opacity-100 focus:opacity-100 text-stone-400"
                    >
                      <X className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 flex items-center justify-between gap-2">
          <Link
            href="/notifications"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9a3412] dark:text-[#ea8c55] hover:underline"
          >
            <span>View all activity</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>

          {notifications.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => void clearAllNotifications()}
              className="h-7 px-2 text-stone-500 hover:text-red-600 dark:text-stone-400 dark:hover:text-red-400"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear all</span>
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
