'use client';

import {
  Activity,
  Eye,
  Heart,
  MessageSquare,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import LeftNavSidebar from '@/components/LeftNavSidebar';
import TrendingWritersSidebar from '@/components/TrendingWritersSidebar';
import { Button } from '@/components/ui/button';
import { formatRelativeTime } from '@/lib/sanitize';
import type { UserActivityItem, UserActivityType } from '@/lib/types';

function ActivityIcon({ type }: { type: UserActivityType }) {
  if (type === 'search') return <Search className="w-4 h-4 text-sky-600 dark:text-sky-400" />;
  if (type === 'like_post') return <Heart className="w-4 h-4 text-rose-600 dark:text-rose-400" />;
  if (type === 'comment_post')
    return <MessageSquare className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" />;
  if (type === 'visit_profile')
    return <User className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
  return <Eye className="w-4 h-4 text-stone-500 dark:text-stone-400" />;
}

function activityVerb(type: UserActivityType): string {
  if (type === 'search') return 'Searched for';
  if (type === 'like_post') return 'Liked';
  if (type === 'comment_post') return 'Commented on';
  if (type === 'visit_profile') return 'Visited profile';
  return 'Viewed';
}

export default function UserActivitiesPage() {
  const { user, authLoading, apiFetch } = useApp();
  const [activities, setActivities] = useState<UserActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | UserActivityType>('all');

  const loadActivities = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch('/api/activities?limit=40');
      if (res.ok) {
        const data = (await res.json()) as { activities?: UserActivityItem[] };
        setActivities(data.activities ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch, user]);

  useEffect(() => {
    if (!authLoading) {
      void loadActivities();
    }
  }, [authLoading, loadActivities]);

  const handleDeleteOne = async (id: number) => {
    setActivities((prev) => prev.filter((a) => a.id !== id));
    await apiFetch(`/api/activities?id=${id}`, { method: 'DELETE' });
  };

  const handleClearAll = async () => {
    setActivities([]);
    await apiFetch('/api/activities?clearAll=1', { method: 'DELETE' });
  };

  const visible =
    filter === 'all' ? activities : activities.filter((a) => a.type === filter);

  return (
    <div className="max-w-7xl mx-auto px-0 sm:px-6 py-0 sm:py-6">
      <div className="flex flex-col lg:flex-row items-start gap-6">
        <LeftNavSidebar />

        <main className="flex-1 min-w-0 w-full space-y-4">
          <div className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] px-5 py-4 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55] inline-flex items-center justify-center shrink-0">
                  <Activity className="w-5 h-5" />
                </span>
                <div>
                  <h1 className="font-display text-xl font-bold text-stone-950 dark:text-stone-50">
                    Your Activities
                  </h1>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Recent searches, post views, likes, comments, and profile visits.
                  </p>
                </div>
              </div>

              {user && activities.length > 0 && (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => void handleClearAll()}
                  className="text-stone-600 hover:text-red-600 gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear History</span>
                </Button>
              )}
            </div>

            {user && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'view_post', label: 'Viewed' },
                    { id: 'like_post', label: 'Liked' },
                    { id: 'comment_post', label: 'Commented' },
                    { id: 'search', label: 'Searches' },
                    { id: 'visit_profile', label: 'Profiles' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFilter(item.id)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                      filter === item.id
                        ? 'bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950'
                        : 'bg-stone-100 dark:bg-stone-800/80 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {!authLoading && !user ? (
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] py-12 px-6 text-center space-y-3 shadow-2xs">
              <Activity className="w-9 h-9 text-stone-400 mx-auto" />
              <p className="text-sm text-stone-600 dark:text-stone-400">
                Sign in to view your activity history.
              </p>
              <Button asChild size="sm">
                <Link href="/auth?mode=login">Sign In</Link>
              </Button>
            </div>
          ) : loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-16 rounded-xl bg-white dark:bg-[#161922] border border-stone-200/80 dark:border-stone-800 animate-pulse"
                />
              ))}
            </div>
          ) : visible.length === 0 ? (
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] py-14 px-6 text-center space-y-2 shadow-2xs">
              <Activity className="w-9 h-9 text-stone-400 mx-auto" />
              <h2 className="text-base font-semibold text-stone-950 dark:text-stone-50">
                No activity recorded
              </h2>
              <p className="text-sm text-stone-500 dark:text-stone-400">
                Browse Discover, Jobs, Courses, and Market to build your activity feed.
              </p>
            </div>
          ) : (
            <div className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] divide-y divide-stone-200/70 dark:divide-stone-800 overflow-hidden shadow-2xs">
              {visible.map((act) => {
                const label = act.queryText || act.targetTitle || act.targetUrl || 'Activity';
                const href =
                  act.targetUrl ||
                  (act.queryText ? `/?search=${encodeURIComponent(act.queryText)}` : '/');
                return (
                  <div
                    key={act.id}
                    className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-stone-50/70 dark:hover:bg-stone-800/30 transition-colors"
                  >
                    <Link href={href} className="flex items-center gap-3 min-w-0 flex-1">
                      <span className="w-9 h-9 rounded-lg bg-stone-100 dark:bg-stone-800 inline-flex items-center justify-center shrink-0">
                        <ActivityIcon type={act.type} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm text-stone-800 dark:text-stone-200 truncate">
                          <span className="text-stone-500 dark:text-stone-400">
                            {activityVerb(act.type)}{' '}
                          </span>
                          <span className="font-semibold text-stone-950 dark:text-stone-50">
                            {label}
                          </span>
                        </p>
                        <p className="text-[11px] text-stone-400 dark:text-stone-500 mt-0.5 tabular-nums">
                          {formatRelativeTime(act.createdAt)}
                        </p>
                      </div>
                    </Link>

                    <button
                      type="button"
                      onClick={() => void handleDeleteOne(act.id)}
                      aria-label="Remove activity"
                      className="w-7 h-7 rounded-full text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 inline-flex items-center justify-center shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </main>

        <TrendingWritersSidebar />
      </div>
    </div>
  );
}
