'use client';

import { BarChart3, Edit3, Eye, Heart, MessageSquare, PenLine, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import ConfirmDeleteModal from '@/components/ConfirmDeleteModal';
import EditPostDialog from '@/components/EditPostDialog';
import type { AnalyticsSummary, BlogPost } from '@/lib/types';

export default function AnalyticsPage() {
  const { user, authLoading, apiFetch } = useApp();
  const [days, setDays] = useState<7 | 14 | 30>(14);
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; title: string } | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null);

  const handleOpenEdit = async (postId: number) => {
    try {
      const res = await apiFetch(`/api/posts/${postId}`);
      if (!res.ok) return;
      const data = (await res.json()) as { post?: BlogPost };
      if (data.post) setEditingPost(data.post);
    } catch {
      // Ignore fetch errors
    }
  };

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

  if (authLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="h-9 w-56 bg-stone-200 dark:bg-stone-800 rounded animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-800 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-24 text-center">
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] p-10">
          <BarChart3 className="w-10 h-10 mx-auto mb-4 text-[#9a3412] dark:text-[#ea8c55]" />
          <h1 className="text-3xl font-semibold text-stone-950 dark:text-stone-100 mb-3">
            Author Analytics Dashboard
          </h1>
          <p className="text-stone-600 dark:text-stone-400 mb-8">
            Sign in to monitor readership trends, engagement rates, and post-by-post
            traffic insights.
          </p>
          <Link
            href="/auth?mode=login"
            className="inline-flex items-center px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
          >
            Sign In to View Analytics
          </Link>
        </div>
      </div>
    );
  }

  const series = summary?.dailySeries || [];
  const maxViews = Math.max(10, ...series.map((d) => d.views));
  const chartW = 720;
  const chartH = 220;
  const padX = 28;
  const padY = 20;
  const plotW = chartW - padX * 2;
  const plotH = chartH - padY * 2;

  const points = series.map((pt, idx) => {
    const x =
      series.length <= 1
        ? padX
        : padX + (idx / (series.length - 1)) * plotW;
    const y = padY + plotH - (pt.views / maxViews) * plotH;
    return { ...pt, x, y };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padY + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padY + plotH).toFixed(1)} Z`
      : '';

  const hoveredPoint = hoveredIdx !== null ? points[hoveredIdx] : null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-stone-200 dark:border-stone-800 mb-8">
        <div>
          <h1 className="text-3xl font-semibold text-stone-950 dark:text-stone-50">
            Author Analytics
          </h1>
          <p className="text-sm text-stone-500 dark:text-stone-400 mt-1">
            Readership traffic, engagement breakdown, and essay performance
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-800">
            {([7, 14, 30] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`px-3 py-1 text-xs font-medium rounded-md tabular-nums transition-colors ${
                  days === d
                    ? 'bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 shadow-sm'
                    : 'text-stone-500 dark:text-stone-400 hover:text-stone-950 dark:hover:text-stone-100'
                }`}
              >
                {d}D
              </button>
            ))}
          </div>

          <Link
            href="/profile?compose=1"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 whitespace-nowrap transition-colors"
          >
            <PenLine className="w-4 h-4" />
            New Essay
          </Link>
        </div>
      </div>

      {error && (
        <div className="mb-6 p-4 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {loading || !summary ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-800 rounded-xl animate-pulse" />
            ))}
          </div>
          <div className="h-72 bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-800 rounded-xl animate-pulse" />
        </div>
      ) : summary.posts.length === 0 ? (
        <div className="border border-stone-200/80 dark:border-stone-800 rounded-2xl p-12 text-center bg-white dark:bg-[#161922]">
          <h2 className="text-2xl font-semibold text-stone-950 dark:text-stone-100 mb-2">
            No essays published yet
          </h2>
          <p className="text-sm text-stone-600 dark:text-stone-400 max-w-md mx-auto mb-6">
            Once you publish your first essay or save a draft, daily views, likes,
            and comments will appear here.
          </p>
          <Link
            href="/profile?compose=1"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
          >
            Write Your First Essay
          </Link>
        </div>
      ) : (
        <div className="space-y-8">
          {/* 4 KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922]">
              <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400 mb-2">
                <span>Total Reads</span>
                <Eye className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" />
              </div>
              <p className="text-3xl font-semibold font-mono tabular-nums text-stone-950 dark:text-stone-50">
                {summary.totalViews.toLocaleString()}
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 tabular-nums">
                Across {summary.publishedCount} published
              </p>
            </div>

            <div className="p-5 rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922]">
              <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400 mb-2">
                <span>Total Likes</span>
                <Heart className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" />
              </div>
              <p className="text-3xl font-semibold font-mono tabular-nums text-stone-950 dark:text-stone-50">
                {summary.totalLikes.toLocaleString()}
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                Reader endorsements
              </p>
            </div>

            <div className="p-5 rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922]">
              <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400 mb-2">
                <span>Total Comments</span>
                <MessageSquare className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" />
              </div>
              <p className="text-3xl font-semibold font-mono tabular-nums text-stone-950 dark:text-stone-50">
                {summary.totalComments.toLocaleString()}
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                Community replies
              </p>
            </div>

            <div className="p-5 rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922]">
              <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400 mb-2">
                <span>Engagement Rate</span>
                <BarChart3 className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" />
              </div>
              <p className="text-3xl font-semibold font-mono tabular-nums text-stone-950 dark:text-stone-50">
                {summary.engagementRate}%
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 tabular-nums">
                {summary.draftCount} saved drafts
              </p>
            </div>
          </div>

          {/* Interactive Traffic Chart */}
          <div className="grid grid-cols-1 gap-6">
            <div className="p-6 rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922]">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-lg font-semibold text-stone-950 dark:text-stone-100">
                    Traffic Insights ({days} Days)
                  </h2>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Daily readership across your published essays
                  </p>
                </div>
                {hoveredPoint && (
                  <div className="text-xs font-mono tabular-nums text-stone-800 dark:text-stone-300">
                    {hoveredPoint.dateKey} · {hoveredPoint.views} views ·{' '}
                    {hoveredPoint.likes} likes · {hoveredPoint.comments} comments
                  </div>
                )}
              </div>

              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${chartW} ${chartH}`}
                  className="w-full h-56 overflow-visible"
                  role="img"
                  aria-label="Daily views line chart"
                >
                  {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                    const y = padY + plotH * (1 - ratio);
                    return (
                      <g key={ratio}>
                        <line
                          x1={padX}
                          y1={y}
                          x2={padX + plotW}
                          y2={y}
                          className="stroke-stone-200 dark:stroke-stone-800"
                          strokeDasharray="3 3"
                        />
                        <text
                          x={padX - 6}
                          y={y + 3}
                          textAnchor="end"
                          className="fill-stone-400 text-[10px] font-mono"
                        >
                          {Math.round(maxViews * ratio)}
                        </text>
                      </g>
                    );
                  })}

                  {areaPath && (
                    <path
                      d={areaPath}
                      className="fill-[#9a3412]/10 dark:fill-[#ea8c55]/15"
                    />
                  )}

                  {linePath && (
                    <path
                      d={linePath}
                      fill="none"
                      strokeWidth="2.25"
                      className="stroke-[#9a3412] dark:stroke-[#ea8c55]"
                    />
                  )}

                  {points.map((pt, idx) => (
                    <g key={pt.dateKey}>
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={hoveredIdx === idx ? 5 : 3}
                        className="fill-[#9a3412] dark:fill-[#ea8c55] transition-all"
                      />
                      <rect
                        x={pt.x - plotW / Math.max(points.length, 1) / 2}
                        y={padY}
                        width={plotW / Math.max(points.length, 1)}
                        height={plotH}
                        fill="transparent"
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onMouseLeave={() => setHoveredIdx(null)}
                      />
                    </g>
                  ))}
                </svg>
              </div>
            </div>
          </div>

          {/* High-Density Post Performance Table */}
          <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] overflow-hidden">
            <div className="px-6 py-4 border-b border-stone-200/80 dark:border-stone-800">
              <h2 className="text-lg font-semibold text-stone-950 dark:text-stone-100">
                Essay Performance
              </h2>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-stone-200/80 dark:border-stone-800 text-xs text-stone-500 dark:text-stone-400 bg-stone-50 dark:bg-[#101216]">
                    <th className="py-3 px-6 font-medium">Essay</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Views</th>
                    <th className="py-3 px-4 font-medium text-right">Likes</th>
                    <th className="py-3 px-4 font-medium text-right">Comments</th>
                    <th className="py-3 px-6 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200/80 dark:divide-stone-800">
                  {summary.posts.map((post) => (
                    <tr
                      key={post.id}
                      className="hover:bg-stone-50/70 dark:hover:bg-stone-900/40 transition-colors"
                    >
                      <td className="py-3 px-6 font-medium text-stone-950 dark:text-stone-100 max-w-xs truncate">
                        <Link
                          href={`/post/${post.slug || post.id}`}
                          className="hover:text-[#9a3412] dark:hover:text-[#ea8c55]"
                        >
                          {post.title}
                        </Link>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-medium ${
                            post.status === 'published'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {post.status === 'published' ? 'Published' : 'Draft'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-900 dark:text-stone-200">
                        {post.viewsCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-900 dark:text-stone-200">
                        {post.likesCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-900 dark:text-stone-200">
                        {post.commentsCount}
                      </td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => void handleOpenEdit(post.id)}
                            aria-label={`Edit ${post.title}`}
                            className="text-stone-500 hover:text-stone-950 dark:hover:text-stone-100"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${post.title}`}
                            onClick={() =>
                              setDeleteTarget({ id: post.id, title: post.title })
                            }
                            className="text-stone-500 hover:text-red-600"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="Delete this post?"
        description={
          deleteTarget
            ? `"${deleteTarget.title}" will be permanently removed along with its comments and analytics.`
            : undefined
        }
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDeletePost()}
      />
      <EditPostDialog
        post={editingPost}
        onClose={() => setEditingPost(null)}
        onUpdated={() => {
          setEditingPost(null);
          void loadAnalytics();
        }}
      />
    </div>
  );
}
