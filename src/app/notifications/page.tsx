'use client';

import {
  Bell,
  BellRing,
  CheckCheck,
  Flame,
  Heart,
  MessageSquare,
  Repeat2,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import { formatRelativeTime } from '@/lib/sanitize';

type NotificationFilter = 'all' | 'unread' | 'like' | 'comment' | 'repost' | 'follow';

function getInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'B'
  );
}

export default function NotificationsPage() {
  const {
    user,
    notifications,
    trendingPosts,
    unreadCount,
    refreshActivity,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    clearAllNotifications,
    pushPermission,
    requestPushPermission,
  } = useApp();
  const [filter, setFilter] = useState<NotificationFilter>('all');

  useEffect(() => {
    void refreshActivity();
  }, [refreshActivity]);

  const filteredNotifications = notifications.filter((item) => {
    if (filter === 'unread') return !item.read;
    if (filter === 'like') return item.type === 'like';
    if (filter === 'comment') return item.type === 'comment';
    if (filter === 'repost') return item.type === 'repost';
    if (filter === 'follow') return item.type === 'follow';
    return true;
  });

  const filterOptions: Array<{ id: NotificationFilter; label: string; count: number }> = [
    { id: 'all', label: 'All', count: notifications.length },
    { id: 'unread', label: 'Unread', count: unreadCount },
    {
      id: 'like',
      label: 'Likes',
      count: notifications.filter((n) => n.type === 'like').length,
    },
    {
      id: 'comment',
      label: 'Comments',
      count: notifications.filter((n) => n.type === 'comment').length,
    },
    {
      id: 'repost',
      label: 'Reposts',
      count: notifications.filter((n) => n.type === 'repost').length,
    },
    {
      id: 'follow',
      label: 'Follows',
      count: notifications.filter((n) => n.type === 'follow').length,
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-stone-200 dark:border-stone-800 mb-8">
        <div>
          <h1 className="text-3xl font-semibold text-stone-950 dark:text-stone-50">
            Activity &amp; Trending
          </h1>
          <p className="text-sm text-stone-500 dark:text-stone-400 mt-1">
            Real-time likes, comments, followers, and trending essays across blozee
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {pushPermission !== 'unsupported' && (
            <button
              type="button"
              onClick={() => void requestPushPermission()}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                pushPermission === 'granted'
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                  : 'border-stone-300 dark:border-stone-700 bg-white dark:bg-[#161922] hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-200'
              }`}
            >
              <BellRing className="w-4 h-4" />
              <span>
                {pushPermission === 'granted'
                  ? 'Browser Push Alerts Active'
                  : pushPermission === 'denied'
                    ? 'Push Alerts Blocked in Browser'
                    : 'Enable Push Notifications'}
              </span>
            </button>
          )}

          {user && unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void markAllNotificationsRead()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
            >
              <CheckCheck className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" />
              Mark All Read
            </button>
          )}

          {user && notifications.length > 0 && (
            <button
              type="button"
              onClick={() => void clearAllNotifications()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] text-stone-600 dark:text-stone-300 hover:text-red-600 dark:hover:text-red-400 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear All
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Real-Time Author Notifications */}
        <section className="lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-semibold text-stone-900 dark:text-stone-100">
                Interaction Alerts
              </h2>
              {user && unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55] text-xs font-semibold tabular-nums">
                  {unreadCount} unread
                </span>
              )}
            </div>

            {user && notifications.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {filterOptions.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setFilter(option.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors tabular-nums ${
                      filter === option.id
                        ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-950'
                        : 'bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                    }`}
                  >
                    {option.label} ({option.count})
                  </button>
                ))}
              </div>
            )}
          </div>

          {!user ? (
            <div className="p-8 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922]">
              <Bell className="w-7 h-7 text-stone-400 mb-3" />
              <p className="text-sm text-stone-600 dark:text-stone-400 mb-4">
                Sign in to receive real-time alerts when readers like, comment on your
                essays, or follow your work.
              </p>
              <Link
                href="/auth?mode=login"
                className="inline-flex px-4 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
              >
                Sign In
              </Link>
            </div>
          ) : filteredNotifications.length === 0 ? (
            <div className="p-8 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] text-sm text-stone-500 dark:text-stone-400">
              {notifications.length === 0
                ? 'No interaction alerts yet. When readers like, comment on your essays, or follow you, updates will appear here in real time.'
                : 'No notifications match the selected filter.'}
            </div>
          ) : (
            <div className="divide-y divide-stone-200 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-[#161922] overflow-hidden">
              {filteredNotifications.map((item) => (
                <div
                  key={item.id}
                  className={`group p-4 flex items-start justify-between gap-4 transition-colors ${
                    !item.read ? 'bg-[#9a3412]/[0.03] dark:bg-[#ea8c55]/[0.04]' : ''
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="relative shrink-0 mt-0.5">
                      {item.actorPhoto ? (
                        <img
                          src={item.actorPhoto}
                          alt={item.actorName}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover border border-stone-200 dark:border-stone-700"
                        />
                      ) : (
                        <span className="w-10 h-10 rounded-full bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-200 text-xs font-semibold inline-flex items-center justify-center border border-stone-200 dark:border-stone-700">
                          {getInitials(item.actorName)}
                        </span>
                      )}
                      <span
                        className={`w-4.5 h-4.5 rounded-full text-white inline-flex items-center justify-center ring-2 ring-white dark:ring-[#161922] absolute -bottom-1 -right-1 ${
                          item.type === 'like'
                            ? 'bg-rose-600'
                            : item.type === 'comment'
                              ? 'bg-[#9a3412] dark:bg-[#ea8c55] dark:text-stone-950'
                              : item.type === 'repost'
                                ? 'bg-sky-600'
                                : 'bg-emerald-600'
                        }`}
                      >
                        {item.type === 'like' ? (
                          <Heart className="w-2.5 h-2.5 fill-current" />
                        ) : item.type === 'comment' ? (
                          <MessageSquare className="w-2.5 h-2.5" />
                        ) : item.type === 'repost' ? (
                          <Repeat2 className="w-2.5 h-2.5" />
                        ) : (
                          <UserPlus className="w-2.5 h-2.5" />
                        )}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <p className="text-sm text-stone-900 dark:text-stone-100">
                        <span className="font-semibold">{item.actorName}</span>{' '}
                        {item.type === 'like' ? (
                          <>
                            liked{' '}
                            <Link
                              href={`/post/${item.postSlug || item.postId}`}
                              onClick={() => {
                                if (!item.read) void markNotificationRead(item.id);
                              }}
                              className="font-semibold hover:underline text-[#9a3412] dark:text-[#ea8c55]"
                            >
                              {item.postTitle}
                            </Link>
                          </>
                        ) : item.type === 'comment' ? (
                          <>
                            commented on{' '}
                            <Link
                              href={`/post/${item.postSlug || item.postId}`}
                              onClick={() => {
                                if (!item.read) void markNotificationRead(item.id);
                              }}
                              className="font-semibold hover:underline text-[#9a3412] dark:text-[#ea8c55]"
                            >
                              {item.postTitle}
                            </Link>
                          </>
                        ) : item.type === 'repost' ? (
                          <>
                            reposted{' '}
                            <Link
                              href={`/post/${item.postSlug || item.postId}`}
                              onClick={() => {
                                if (!item.read) void markNotificationRead(item.id);
                              }}
                              className="font-semibold hover:underline text-[#9a3412] dark:text-[#ea8c55]"
                            >
                              {item.postTitle}
                            </Link>
                          </>
                        ) : (
                          <span>started following you</span>
                        )}
                      </p>
                      {item.excerpt && item.type === 'comment' && (
                        <p className="text-xs text-stone-600 dark:text-stone-400 mt-1 line-clamp-2 italic">
                          “{item.excerpt}”
                        </p>
                      )}
                      <p className="text-xs text-stone-400 mt-1 tabular-nums">
                        {formatRelativeTime(item.createdAt)} ·{' '}
                        {new Date(item.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!item.read && (
                      <button
                        type="button"
                        onClick={() => void markNotificationRead(item.id)}
                        className="text-xs font-medium text-[#9a3412] dark:text-[#ea8c55] hover:underline whitespace-nowrap"
                      >
                        Mark read
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void deleteNotification(item.id)}
                      aria-label="Dismiss notification"
                      title="Dismiss"
                      className="p-1.5 rounded-md text-stone-400 hover:text-stone-800 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right: Trending Content */}
        <aside className="lg:col-span-5">
          <div className="flex items-center gap-2 mb-4">
            <Flame className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" />
            <h2 className="text-xl font-semibold text-stone-900 dark:text-stone-100">
              Trending Content
            </h2>
          </div>

          {trendingPosts.length === 0 ? (
            <p className="text-sm text-stone-500 dark:text-stone-400">
              Trending essays will appear here once articles are published.
            </p>
          ) : (
            <div className="divide-y divide-stone-200 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-[#161922]">
              {trendingPosts.map((post) => (
                <Link
                  key={post.id}
                  href={`/post/${post.slug || post.id}`}
                  className="block p-4 hover:bg-stone-50 dark:hover:bg-stone-900/40 transition-colors"
                >
                  <div className="flex items-start gap-3">
                    {post.authorPhoto ? (
                      <img
                        src={post.authorPhoto}
                        alt={post.authorName}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0 mt-0.5"
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="w-9 h-9 rounded-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-xs font-semibold inline-flex items-center justify-center shrink-0 mt-0.5"
                      >
                        {getInitials(post.authorName)}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-[#9a3412] dark:text-[#ea8c55] font-medium mb-0.5">
                        {post.authorName}
                      </p>
                      <h3 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100 line-clamp-2">
                        {post.title}
                      </h3>
                      <p className="text-xs text-stone-500 dark:text-stone-400 mt-1.5 tabular-nums">
                        {post.viewsCount} views · {post.likesCount} likes ·{' '}
                        {post.commentsCount} comments
                      </p>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
