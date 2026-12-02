'use client';

import {
  ArrowLeft,
  ArrowUpRight,
  Bell,
  CheckCheck,
  Heart,
  Loader2,
  MessageSquare,
  Repeat2,
  Settings,
  UserPlus,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatRelativeTime, getPostPath } from '@/lib/sanitize';
import type { UserNotification } from '@/lib/types';
import { useApp } from './AppProviders';

interface NotificationDrawerProps {
  open: boolean;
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
      <span className="w-5 h-5 rounded-full bg-rose-600 text-white inline-flex items-center justify-center ring-2 ring-white dark:ring-[#161922]">
        <Heart className="w-2.5 h-2.5 fill-current" />
      </span>
    );
  }
  if (type === 'comment') {
    return (
      <span className="w-5 h-5 rounded-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 inline-flex items-center justify-center ring-2 ring-white dark:ring-[#161922]">
        <MessageSquare className="w-2.5 h-2.5" />
      </span>
    );
  }
  if (type === 'repost') {
    return (
      <span className="w-5 h-5 rounded-full bg-sky-600 text-white inline-flex items-center justify-center ring-2 ring-white dark:ring-[#161922]">
        <Repeat2 className="w-2.5 h-2.5" />
      </span>
    );
  }
  return (
    <span className="w-5 h-5 rounded-full bg-emerald-600 text-white inline-flex items-center justify-center ring-2 ring-white dark:ring-[#161922]">
      <UserPlus className="w-2.5 h-2.5" />
    </span>
  );
}

function describeNotificationHeading(item: UserNotification): string {
  if (item.type === 'comment') return 'commented on your post';
  if (item.type === 'repost') return 'reposted your post';
  if (item.type === 'follow') return 'started following you';
  return 'liked your post';
}

export default function NotificationBellMenu({
  open,
  onClose,
}: NotificationDrawerProps) {
  const {
    notifications,
    unreadCount,
    notificationsHasMore,
    loadingMoreNotifications,
    refreshActivity,
    loadMoreNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    resolveMediaUrl,
  } = useApp();

  const [filterTab, setFilterTab] = useState<'all' | 'unread'>('all');
  const [selectedItem, setSelectedItem] = useState<UserNotification | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setSelectedItem(null);
      return;
    }
    void refreshActivity();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedItem) {
          setSelectedItem(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, refreshActivity, selectedItem]);

  const visibleItems =
    filterTab === 'unread' ? notifications.filter((n) => !n.read) : notifications;

  const handleScrollList = () => {
    const el = scrollContainerRef.current;
    if (!el || !notificationsHasMore || loadingMoreNotifications) return;
    const distanceFromBottom = el.scrollHeight - (el.scrollTop + el.clientHeight);
    if (distanceFromBottom < 140) {
      void loadMoreNotifications();
    }
  };

  const handleSelectItem = (item: UserNotification) => {
    if (!item.read) {
      void markNotificationRead(item.id);
    }
    setSelectedItem({ ...item, read: true });
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Notifications drawer"
          className="fixed inset-0 z-50 flex justify-end"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
          />

          {/* Right Slide-Over Drawer */}
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className="relative z-10 w-full max-w-md h-full bg-white dark:bg-[#161922] border-l border-stone-200 dark:border-stone-800 shadow-2xl flex flex-col"
          >
            {/* Header */}
            <div className="px-4 py-3.5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2 shrink-0">
              {selectedItem ? (
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-800 dark:text-stone-100 hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Notifications</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" strokeWidth={2.5} />
                  <h2 className="text-base font-bold text-stone-950 dark:text-stone-50">
                    Notifications
                  </h2>
                  {unreadCount > 0 && (
                    <Badge variant="default" className="text-[11px] font-bold px-2 py-0">
                      {unreadCount} new
                    </Badge>
                  )}
                </div>
              )}

              <div className="flex items-center gap-1">
                {!selectedItem && unreadCount > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => void markAllNotificationsRead()}
                    title="Mark all as read"
                    className="h-7 px-2 text-xs text-[#9a3412] dark:text-[#ea8c55]"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Mark read</span>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  asChild
                  title="Notification settings"
                  className="size-8 text-stone-500 dark:text-stone-400"
                >
                  <Link href="/settings" onClick={onClose}>
                    <Settings className="w-4 h-4" />
                  </Link>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={onClose}
                  aria-label="Close notifications"
                  className="size-8 text-stone-500 dark:text-stone-400"
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>
            </div>

            {selectedItem ? (
              /* Detailed Notification View inside the Drawer */
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                <div className="flex items-start gap-3.5">
                  <div className="relative shrink-0">
                    {selectedItem.actorPhoto ? (
                      <img
                        src={resolveMediaUrl(selectedItem.actorPhoto)}
                        alt={selectedItem.actorName}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-full object-cover border border-stone-200 dark:border-stone-700"
                      />
                    ) : (
                      <span className="w-12 h-12 rounded-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-sm font-bold inline-flex items-center justify-center">
                        {getInitials(selectedItem.actorName)}
                      </span>
                    )}
                    <span className="absolute -bottom-1 -right-1">
                      <NotificationTypeBadge type={selectedItem.type} />
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-base font-bold text-stone-950 dark:text-stone-50">
                      {selectedItem.actorName}
                    </p>
                    {selectedItem.actorUsername && (
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        @{selectedItem.actorUsername}
                      </p>
                    )}
                    <p className="text-xs text-stone-400 dark:text-stone-500 mt-1">
                      {new Date(selectedItem.createdAt).toLocaleString()} ·{' '}
                      {formatRelativeTime(selectedItem.createdAt)}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-[11px] uppercase tracking-wider">
                      {selectedItem.type}
                    </Badge>
                    <span className="text-sm font-medium text-stone-800 dark:text-stone-200">
                      {selectedItem.actorName} {describeNotificationHeading(selectedItem)}
                    </span>
                  </div>

                  {selectedItem.type !== 'follow' && selectedItem.postTitle && (
                    <div className="rounded-lg border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 dark:text-stone-500 mb-1">
                        Referenced {selectedItem.postType || 'post'}
                      </p>
                      <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 leading-snug">
                        {selectedItem.postTitle}
                      </p>
                    </div>
                  )}

                  {selectedItem.excerpt && (
                    <div className="rounded-lg border-l-2 border-[#9a3412] dark:border-[#ea8c55] bg-white dark:bg-[#161922] p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 dark:text-stone-500 mb-1">
                        {selectedItem.type === 'comment'
                          ? 'Comment Content'
                          : selectedItem.type === 'repost'
                            ? 'Repost Note'
                            : 'Details'}
                      </p>
                      <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed whitespace-pre-wrap">
                        {selectedItem.excerpt}
                      </p>
                    </div>
                  )}

                  {selectedItem.type === 'follow' && !selectedItem.excerpt && (
                    <p className="text-sm text-stone-600 dark:text-stone-400">
                      {selectedItem.actorName} is now following your posts, courses, jobs, and updates.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {selectedItem.type !== 'follow' &&
                    (selectedItem.postSlug || selectedItem.postId) && (
                      <Button asChild size="sm" className="gap-1.5">
                        <Link
                          href={getPostPath({
                            id: selectedItem.postId ?? 0,
                            slug: selectedItem.postSlug,
                            type: selectedItem.postType,
                          })}
                          onClick={onClose}
                        >
                          <span>Open Post</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </Link>
                      </Button>
                    )}

                  <Button asChild variant="outline" size="sm" className="gap-1.5">
                    <Link
                      href={
                        selectedItem.actorUsername
                          ? `/u/${selectedItem.actorUsername}`
                          : '/followers'
                      }
                      onClick={onClose}
                    >
                      <span>View {selectedItem.actorName}&apos;s Profile</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </Button>
                </div>
              </div>
            ) : (
              /* Notification List with Tabs & Auto-Load Infinite Scroll */
              <>
                <div className="px-4 py-2 border-b border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/20 shrink-0">
                  <Tabs
                    value={filterTab}
                    onValueChange={(v) => setFilterTab(v as 'all' | 'unread')}
                  >
                    <TabsList className="h-8 w-full grid grid-cols-2">
                      <TabsTrigger value="all" className="text-xs px-2.5 py-1">
                        All
                      </TabsTrigger>
                      <TabsTrigger value="unread" className="text-xs px-2.5 py-1">
                        Unread ({unreadCount})
                      </TabsTrigger>
                    </TabsList>
                  </Tabs>
                </div>

                <div
                  ref={scrollContainerRef}
                  onScroll={handleScrollList}
                  className="flex-1 overflow-y-auto divide-y divide-stone-100 dark:divide-stone-800/70"
                >
                  {visibleItems.length === 0 ? (
                    <div className="py-16 px-6 text-center">
                      <div className="w-11 h-11 rounded-full bg-stone-100 dark:bg-stone-800 flex items-center justify-center mx-auto mb-3 text-stone-400">
                        <Bell className="w-5 h-5" />
                      </div>
                      <p className="text-sm font-medium text-stone-900 dark:text-stone-100 mb-1">
                        {filterTab === 'unread' ? 'No unread notifications' : 'No notifications yet'}
                      </p>
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        Likes, comments, reposts, and new followers will appear here.
                      </p>
                    </div>
                  ) : (
                    <>
                      {visibleItems.map((item) => (
                        <div
                          key={item.id}
                          className={`group flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-stone-50 dark:hover:bg-stone-800/40 ${
                            item.read ? '' : 'bg-[#9a3412]/[0.04] dark:bg-[#ea8c55]/[0.07]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectItem(item)}
                            className="relative shrink-0 mt-0.5 text-left"
                          >
                            {item.actorPhoto ? (
                              <img
                                src={resolveMediaUrl(item.actorPhoto)}
                                alt={item.actorName}
                                referrerPolicy="no-referrer"
                                className="w-10 h-10 rounded-full object-cover border border-stone-200 dark:border-stone-700"
                              />
                            ) : (
                              <span className="w-10 h-10 rounded-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-xs font-bold inline-flex items-center justify-center">
                                {getInitials(item.actorName)}
                              </span>
                            )}
                            <span className="absolute -bottom-1 -right-1">
                              <NotificationTypeBadge type={item.type} />
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSelectItem(item)}
                            className="flex-1 min-w-0 text-left"
                          >
                            <p className="text-sm text-stone-700 dark:text-stone-300 leading-snug">
                              <span className="font-semibold text-stone-950 dark:text-stone-50">
                                {item.actorName}
                              </span>{' '}
                              {describeNotificationHeading(item)}
                              {item.type !== 'follow' && item.postTitle ? (
                                <>
                                  {': '}
                                  <span className="font-medium text-[#9a3412] dark:text-[#ea8c55]">
                                    {item.postTitle}
                                  </span>
                                </>
                              ) : null}
                            </p>

                            {item.excerpt && (
                              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 line-clamp-2 italic">
                                “{item.excerpt}”
                              </p>
                            )}

                            <p className="text-[11px] text-stone-400 dark:text-stone-500 mt-1 tabular-nums">
                              {formatRelativeTime(item.createdAt)}
                            </p>
                          </button>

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
                      ))}

                      {notificationsHasMore && (
                        <div className="py-4 text-center">
                          {loadingMoreNotifications ? (
                            <span className="inline-flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Loading more notifications...</span>
                            </span>
                          ) : (
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={() => void loadMoreNotifications()}
                              className="text-xs text-[#9a3412] dark:text-[#ea8c55]"
                            >
                              Load more
                            </Button>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
