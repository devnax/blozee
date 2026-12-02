'use client';

import {
  BarChart3,
  Edit3,
  Eye,
  FileText,
  Flame,
  Heart,
  Layers,
  Loader2,
  MessageSquare,
  PenLine,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import ConfirmDeleteModal from '@/components/ConfirmDeleteModal';
import EditPostDialog from '@/components/EditPostDialog';
import LeftNavSidebar from '@/components/LeftNavSidebar';
import { Button } from '@/components/ui/button';
import { getPostPath } from '@/lib/sanitize';
import type { AnalyticsSummary, BlogPost } from '@/lib/types';

type AnalyticsMenuTab = 'overview' | 'posts' | 'categories' | 'engagement';

const ANALYTICS_MENU_ITEMS: Array<{
  id: AnalyticsMenuTab;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'overview',
    label: 'Daily Traffic',
    description: 'Views, likes, and comment velocity over time',
    icon: BarChart3,
  },
  {
    id: 'posts',
    label: 'Post Performance',
    description: 'Detailed metrics and actions per publication',
    icon: FileText,
  },
  {
    id: 'categories',
    label: 'Category Breakdown',
    description: 'Which topics resonate most with readers',
    icon: Layers,
  },
  {
    id: 'engagement',
    label: 'Top Highlights',
    description: 'Highest performing posts & engagement ratios',
    icon: Flame,
  },
];

export default function UserAnalyticsPage() {
  const { user, authLoading, apiFetch } = useApp();
  const [days, setDays] = useState<7 | 14 | 30>(14);
  const [menuTab, setMenuTab] = useState<AnalyticsMenuTab>('overview');
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; title: string } | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null);

  const loadAnalytics = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch(`/api/analytics?days=${days}`);
      if (!res.ok) throw new Error('Unable to load analytics.');
      const data = (await res.json()) as { summary: AnalyticsSummary };
      setSummary(data.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load analytics.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, days, user]);

  useEffect(() => {
    if (!authLoading) {
      void loadAnalytics();
    }
  }, [authLoading, loadAnalytics]);

  const handleOpenEdit = async (postId: number) => {
    const res = await apiFetch(`/api/posts/${postId}`);
    if (res.ok) {
      const data = (await res.json()) as { post?: BlogPost };
      if (data.post) setEditingPost(data.post);
    }
  };

  const handleConfirmDeletePost = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiFetch(`/api/posts/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setDeleteTarget(null);
        await loadAnalytics();
      }
    } finally {
      setDeleting(false);
    }
  };

  const maxDailyViews = summary
    ? Math.max(...summary.dailySeries.map((d) => d.views), 1)
    : 1;
  const maxCatViews = summary
    ? Math.max(...summary.categoryBreakdown.map((c) => c.views), 1)
    : 1;
  const topPosts = summary
    ? [...summary.posts].sort(
        (a, b) =>
          b.viewsCount + b.likesCount * 5 - (a.viewsCount + a.likesCount * 5)
      )
    : [];

  return (
    <div className="max-w-7xl mx-auto px-0 sm:px-6 py-0 sm:py-6">
      <div className="flex flex-col lg:flex-row items-start gap-6">
        <LeftNavSidebar />

        {/* Right of Left Sidebar: Top Analytics Card (spanning center+right), Below it 2 columns (Center content + Right Menu) */}
        <div className="flex-1 min-w-0 w-full space-y-5">
          {/* Top Analytics Card spanning Center & Right */}
          <section className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-5 shadow-2xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55] inline-flex items-center justify-center shrink-0">
                  <BarChart3 className="w-5 h-5" />
                </span>
                <div>
                  <h1 className="font-display text-xl font-bold text-stone-950 dark:text-stone-50">
                    Creator Analytics
                  </h1>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Real-time readership, likes, and engagement across your posts.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#0d0f14] p-1">
                {([7, 14, 30] as const).map((windowDays) => (
                  <button
                    key={windowDays}
                    type="button"
                    onClick={() => setDays(windowDays)}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                      days === windowDays
                        ? 'bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                    }`}
                  >
                    {windowDays}d
                  </button>
                ))}
              </div>
            </div>

            {!authLoading && !user ? (
              <div className="py-6 text-center space-y-3">
                <p className="text-sm text-stone-600 dark:text-stone-400">
                  Sign in to inspect analytics for your published posts.
                </p>
                <Button asChild size="sm">
                  <Link href="/auth?mode=login">Sign In</Link>
                </Button>
              </div>
            ) : loading ? (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-20 rounded-xl bg-stone-100 dark:bg-stone-800/70 animate-pulse"
                  />
                ))}
              </div>
            ) : error ? (
              <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
            ) : summary ? (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-[#0d0f14]/60 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                    Total Views
                  </p>
                  <p className="text-2xl font-bold text-stone-950 dark:text-stone-50 mt-1 tabular-nums">
                    {summary.totalViews.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-stone-500 mt-0.5 tabular-nums">
                    Across {summary.publishedCount} published
                  </p>
                </div>

                <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-[#0d0f14]/60 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                    Total Likes
                  </p>
                  <p className="text-2xl font-bold text-stone-950 dark:text-stone-50 mt-1 tabular-nums">
                    {summary.totalLikes.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-stone-500 mt-0.5">Reader appreciations</p>
                </div>

                <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-[#0d0f14]/60 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                    Comments
                  </p>
                  <p className="text-2xl font-bold text-stone-950 dark:text-stone-50 mt-1 tabular-nums">
                    {summary.totalComments.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-stone-500 mt-0.5">Discussion replies</p>
                </div>

                <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-[#0d0f14]/60 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                    Engagement Rate
                  </p>
                  <p className="text-2xl font-bold text-[#9a3412] dark:text-[#ea8c55] mt-1 tabular-nums">
                    {summary.engagementRate}%
                  </p>
                  <p className="text-[11px] text-stone-500 mt-0.5 tabular-nums">
                    {summary.draftCount} saved drafts
                  </p>
                </div>
              </div>
            ) : null}
          </section>

          {/* Below Top Card: 2 Columns -> Center Panel Content + Right Analytics Menu */}
          {user && summary && (
            <div className="flex flex-col lg:flex-row items-start gap-6">
              {/* Center Content driven by Right Menu Selection */}
              <main className="flex-1 min-w-0 w-full order-2 lg:order-1 space-y-4">
                {menuTab === 'overview' && (
                  <div className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-5 shadow-2xs space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h2 className="text-base font-bold text-stone-950 dark:text-stone-50">
                          Views Trend (Last {days} Days)
                        </h2>
                        <p className="text-xs text-stone-500 dark:text-stone-400">
                          Hover any bar to inspect daily readership activity.
                        </p>
                      </div>
                    </div>

                    <div className="h-52 flex items-end gap-1.5 sm:gap-2 pt-8 pb-2 border-b border-stone-200 dark:border-stone-800 relative">
                      {summary.dailySeries.map((pt, idx) => {
                        const heightPct = Math.max(
                          4,
                          Math.round((pt.views / maxDailyViews) * 100)
                        );
                        const isHovered = hoveredIdx === idx;
                        return (
                          <div
                            key={pt.dateKey}
                            onMouseEnter={() => setHoveredIdx(idx)}
                            onMouseLeave={() => setHoveredIdx(null)}
                            className="flex-1 h-full flex flex-col justify-end items-center relative group cursor-pointer"
                          >
                            {isHovered && (
                              <div className="absolute -top-7 px-2 py-1 rounded bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-950 text-[10px] font-semibold whitespace-nowrap z-10 shadow">
                                {pt.dateKey.slice(5)}: {pt.views} views · {pt.likes} likes
                              </div>
                            )}
                            <div
                              style={{ height: `${heightPct}%` }}
                              className={`w-full rounded-t-md transition-colors ${
                                pt.views === 0
                                  ? 'bg-stone-200/70 dark:bg-stone-800'
                                  : isHovered
                                    ? 'bg-[#7c2d12] dark:bg-[#f09b69]'
                                    : 'bg-[#9a3412]/80 dark:bg-[#ea8c55]/85'
                              }`}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {menuTab === 'posts' && (
                  <div className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-5 shadow-2xs space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-bold text-stone-950 dark:text-stone-50">
                        All Posts ({summary.posts.length})
                      </h2>
                      <Button asChild size="xs" variant="outline">
                        <Link href="/profile?compose=1">
                          <PenLine className="w-3.5 h-3.5 mr-1" />
                          <span>New Post</span>
                        </Link>
                      </Button>
                    </div>

                    {summary.posts.length === 0 ? (
                      <p className="text-sm text-stone-500 py-8 text-center">
                        No posts published yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-stone-200/80 dark:divide-stone-800">
                        {summary.posts.map((post) => (
                          <div
                            key={post.id}
                            className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1">
                              <Link
                                href={getPostPath(post)}
                                className="text-sm font-semibold text-stone-950 dark:text-stone-50 hover:text-[#9a3412] dark:hover:text-[#ea8c55] truncate block"
                              >
                                {post.title || 'Untitled post'}
                              </Link>
                              <div className="flex items-center gap-3 text-xs text-stone-500 dark:text-stone-400 mt-1 tabular-nums">
                                <span className="inline-flex items-center gap-1">
                                  <Eye className="w-3.5 h-3.5" />
                                  {post.viewsCount}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <Heart className="w-3.5 h-3.5" />
                                  {post.likesCount}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <MessageSquare className="w-3.5 h-3.5" />
                                  {post.commentsCount}
                                </span>
                                <span className="capitalize">{post.status}</span>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                onClick={() => void handleOpenEdit(post.id)}
                                title="Edit post"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                onClick={() =>
                                  setDeleteTarget({
                                    id: post.id,
                                    title: post.title || 'Post',
                                  })
                                }
                                title="Delete post"
                                className="text-stone-400 hover:text-red-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {menuTab === 'categories' && (
                  <div className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-5 shadow-2xs space-y-4">
                    <h2 className="text-base font-bold text-stone-950 dark:text-stone-50">
                      Topic &amp; Category Performance
                    </h2>
                    {summary.categoryBreakdown.length === 0 ? (
                      <p className="text-sm text-stone-500 py-8 text-center">
                        Publish posts to inspect category reach.
                      </p>
                    ) : (
                      <div className="space-y-3.5">
                        {summary.categoryBreakdown.map((cat) => {
                          const widthPct = Math.max(
                            6,
                            Math.round((cat.views / maxCatViews) * 100)
                          );
                          return (
                            <div key={cat.category || 'general'} className="space-y-1.5">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-stone-900 dark:text-stone-100">
                                  {cat.category || 'Feed Posts'} ({cat.posts})
                                </span>
                                <span className="text-stone-500 dark:text-stone-400 tabular-nums">
                                  {cat.views.toLocaleString()} views · {cat.likes} likes
                                </span>
                              </div>
                              <div className="h-2.5 rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[#9a3412] dark:bg-[#ea8c55]"
                                  style={{ width: `${widthPct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {menuTab === 'engagement' && (
                  <div className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-5 shadow-2xs space-y-4">
                    <h2 className="text-base font-bold text-stone-950 dark:text-stone-50">
                      Top Performing Posts
                    </h2>
                    {topPosts.length === 0 ? (
                      <p className="text-sm text-stone-500 py-8 text-center">
                        No posts available yet.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {topPosts.slice(0, 6).map((post, i) => (
                          <Link
                            key={post.id}
                            href={getPostPath(post)}
                            className="flex items-center justify-between gap-3 p-3 rounded-xl border border-stone-200/80 dark:border-stone-800 hover:border-[#9a3412]/50 dark:hover:border-[#ea8c55]/50 transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="w-7 h-7 rounded-full bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55] text-xs font-bold inline-flex items-center justify-center shrink-0">
                                {i + 1}
                              </span>
                              <span className="text-sm font-semibold text-stone-950 dark:text-stone-50 truncate">
                                {post.title || 'Untitled post'}
                              </span>
                            </div>
                            <span className="text-xs font-medium text-stone-500 dark:text-stone-400 shrink-0 tabular-nums">
                              {post.viewsCount} views · {post.likesCount} likes
                            </span>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </main>

              {/* Right Column: Analytics Menu */}
              <aside className="w-full lg:w-64 xl:w-72 shrink-0 order-1 lg:order-2">
                <div className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-3 shadow-2xs space-y-1">
                  <p className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-400">
                    Analytics Menu
                  </p>
                  {ANALYTICS_MENU_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = menuTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setMenuTab(item.id)}
                        className={`w-full text-left flex items-start gap-2.5 px-3 py-2.5 rounded-xl transition-colors ${
                          active
                            ? 'bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                            : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100/80 dark:hover:bg-stone-800/70'
                        }`}
                      >
                        <Icon className="w-4 h-4 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-semibold leading-tight">
                            {item.label}
                          </p>
                          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 leading-snug">
                            {item.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </aside>
            </div>
          )}
        </div>
      </div>

      <EditPostDialog
        post={editingPost}
        onClose={() => setEditingPost(null)}
        onUpdated={() => {
          setEditingPost(null);
          void loadAnalytics();
        }}
      />

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="Delete this post?"
        description={
          deleteTarget
            ? `"${deleteTarget.title}" will be permanently removed.`
            : undefined
        }
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDeletePost()}
      />
    </div>
  );
}
