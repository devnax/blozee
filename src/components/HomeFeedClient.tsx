'use client';

import {
  BarChart3,
  Bell,
  Bookmark,
  Check,
  CheckCircle2,
  FileEdit,
  Heart,
  Loader2,
  LogIn,
  PenLine,
  Settings,
  User,
  UserPlus,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import FeedPostCard from '@/components/FeedPostCard';
import InlinePostComposer from '@/components/InlinePostComposer';
import RepostModal from '@/components/RepostModal';
import { getUserProfilePath } from '@/lib/sanitize';
import type { BlogPost, PollVoteSummary, TrendingWriter } from '@/lib/types';

const PAGE_SIZE = 12;

interface HomeFeedClientProps {
  initialPosts: BlogPost[];
  initialTotal: number;
  initialHasMore: boolean;
  initialTrendingWriters: TrendingWriter[];
  initialTag: string;
  initialSearch: string;
  initialTab: 'discover' | 'following' | 'newest' | 'trend';
  initialViewerId: number | null;
}

function AvatarBadge({
  name,
  photo,
  size = 'md',
}: {
  name: string;
  photo?: string;
  size?: 'sm' | 'md';
}) {
  const initials =
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'B';
  const dim = size === 'sm' ? 'w-9 h-9 text-xs' : 'w-10 h-10 text-xs';

  if (photo) {
    return (
      <img
        src={photo}
        alt={name}
        referrerPolicy="no-referrer"
        className={`${dim} rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${dim} rounded-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 font-semibold inline-flex items-center justify-center shrink-0`}
    >
      {initials}
    </span>
  );
}

export default function HomeFeedClient({
  initialPosts,
  initialTotal,
  initialHasMore,
  initialTrendingWriters,
  initialTag,
  initialSearch,
  initialTab,
  initialViewerId,
}: HomeFeedClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, authLoading, apiFetch } = useApp();

  const urlTag = searchParams.get('tag') || initialTag;
  const urlSearch = searchParams.get('search') || initialSearch;
  const urlTabParam = searchParams.get('tab');
  const urlSortParam = searchParams.get('sort');
  const resolvedUrlTab: 'discover' | 'following' | 'newest' | 'trend' =
    urlTabParam === 'following' || urlSortParam === 'following'
      ? 'following'
      : urlTabParam === 'newest' || urlTabParam === 'latest' || urlSortParam === 'latest'
        ? 'newest'
        : urlTabParam === 'trend' || urlSortParam === 'trending'
          ? 'trend'
          : initialTab;

  const [activeTag, setActiveTag] = useState<string>(urlTag);
  const [search, setSearch] = useState<string>(urlSearch);
  const [feedTab, setFeedTab] = useState<'discover' | 'following' | 'newest' | 'trend'>(
    resolvedUrlTab
  );

  const [posts, setPosts] = useState<BlogPost[]>(initialPosts);
  const [totalCount, setTotalCount] = useState(initialTotal);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [writers, setWriters] = useState<TrendingWriter[]>(initialTrendingWriters);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const [busyLikeId, setBusyLikeId] = useState<number | null>(null);
  const [busySaveId, setBusySaveId] = useState<number | null>(null);
  const [busyFollowId, setBusyFollowId] = useState<number | null>(null);

  const [repostTarget, setRepostTarget] = useState<BlogPost | null>(null);

  const loadMoreTriggerRef = useRef<HTMLDivElement>(null);
  const loadingMoreRef = useRef(false);
  const isFirstRenderRef = useRef(true);
  const prevViewerIdRef = useRef<number | null>(initialViewerId);

  useEffect(() => {
    const nextTag = searchParams.get('tag') || '';
    const nextSearch = searchParams.get('search') || '';
    const nextTabParam = searchParams.get('tab');
    const nextSortParam = searchParams.get('sort');
    const nextTab: 'discover' | 'following' | 'newest' | 'trend' =
      nextTabParam === 'following' || nextSortParam === 'following'
        ? 'following'
        : nextTabParam === 'newest' || nextTabParam === 'latest' || nextSortParam === 'latest'
          ? 'newest'
          : nextTabParam === 'trend' || nextSortParam === 'trending'
            ? 'trend'
            : 'discover';
    setActiveTag(nextTag);
    setSearch(nextSearch);
    setFeedTab(nextTab);
  }, [searchParams]);

  const fetchBatch = useCallback(
    async (offsetValue: number, append: boolean) => {
      if (append) {
        if (loadingMoreRef.current) return;
        loadingMoreRef.current = true;
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError('');

      try {
        const params = new URLSearchParams();
        if (activeTag) params.set('tag', activeTag);
        if (search.trim()) params.set('search', search.trim());
        params.set(
          'sort',
          feedTab === 'following'
            ? 'following'
            : feedTab === 'newest'
              ? 'latest'
              : feedTab === 'trend'
                ? 'trending'
                : 'hot'
        );
        params.set('limit', String(PAGE_SIZE));
        params.set('offset', String(offsetValue));

        const res = await apiFetch(`/api/posts?${params.toString()}`);
        if (!res.ok) throw new Error('Unable to fetch posts.');
        const data = (await res.json()) as {
          posts: BlogPost[];
          total: number;
          hasMore: boolean;
        };

        setPosts((prev) => {
          if (!append) return data.posts || [];
          const existingIds = new Set(prev.map((p) => p.id));
          const fresh = (data.posts || []).filter((p) => !existingIds.has(p.id));
          return [...prev, ...fresh];
        });
        setTotalCount(data.total ?? 0);
        setHasMore(Boolean(data.hasMore));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load feed.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
        loadingMoreRef.current = false;
      }
    },
    [activeTag, apiFetch, feedTab, search]
  );

  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    void fetchBatch(0, false);
  }, [fetchBatch]);

  useEffect(() => {
    if (authLoading) return;
    const currentViewerId = user?.id ?? null;
    if (prevViewerIdRef.current !== currentViewerId) {
      prevViewerIdRef.current = currentViewerId;
      void fetchBatch(0, false);
      void apiFetch('/api/users/trending?limit=6')
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { writers?: TrendingWriter[] } | null) => {
          if (data?.writers) setWriters(data.writers);
        })
        .catch(() => {});
    }
  }, [apiFetch, authLoading, fetchBatch, user?.id]);

  // Proactive early infinite scroll (preloads when approaching bottom with 1200px buffer)
  useEffect(() => {
    const node = loadMoreTriggerRef.current;
    if (!node || !hasMore || loading || loadingMore) return;

    const triggerLoad = () => {
      if (!loadingMoreRef.current && hasMore && !loading) {
        void fetchBatch(posts.length, true);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          triggerLoad();
        }
      },
      { rootMargin: '1200px 0px' }
    );

    observer.observe(node);

    const onScrollCheck = () => {
      const remaining =
        document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
      if (remaining < 1200) {
        triggerLoad();
      }
    };
    window.addEventListener('scroll', onScrollCheck, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScrollCheck);
    };
  }, [fetchBatch, hasMore, loading, loadingMore, posts.length]);

  const handleToggleLike = async (post: BlogPost) => {
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    setBusyLikeId(post.id);
    try {
      const res = await apiFetch(`/api/posts/${post.id}/like`, { method: 'POST' });
      if (res.ok) {
        const data = (await res.json()) as { liked: boolean; likesCount: number };
        setPosts((prev) =>
          prev.map((item) =>
            item.id === post.id
              ? { ...item, likedByMe: data.liked, likesCount: data.likesCount }
              : item
          )
        );
      }
    } finally {
      setBusyLikeId(null);
    }
  };

  const handleToggleSave = async (post: BlogPost) => {
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    setBusySaveId(post.id);
    try {
      const res = await apiFetch(`/api/posts/${post.id}/save`, { method: 'POST' });
      if (res.ok) {
        const data = (await res.json()) as { saved: boolean };
        setPosts((prev) =>
          prev.map((item) =>
            item.id === post.id ? { ...item, savedByMe: data.saved } : item
          )
        );
      }
    } finally {
      setBusySaveId(null);
    }
  };

  const handleOpenRepost = (post: BlogPost) => {
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    const rootAuthorId = post.repostedPost ? post.repostedPost.authorId : post.authorId;
    if (user.id === rootAuthorId) return;
    setRepostTarget(post);
  };

  const handleToggleFollowAuthor = async (authorId: number) => {
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    if (user.id === authorId) return;
    setBusyFollowId(authorId);
    try {
      const res = await apiFetch(`/api/users/${authorId}/follow`, {
        method: 'POST',
      });
      if (res.ok) {
        const data = (await res.json()) as {
          following: boolean;
          followersCount: number;
        };
        setPosts((prev) =>
          prev.map((item) =>
            item.authorId === authorId
              ? {
                  ...item,
                  authorFollowedByMe: data.following,
                  authorFollowersCount: data.followersCount,
                }
              : item
          )
        );
        setWriters((prev) =>
          prev.map((w) =>
            w.id === authorId
              ? {
                  ...w,
                  followedByMe: data.following,
                  followersCount: data.followersCount,
                }
              : w
          )
        );
      }
    } finally {
      setBusyFollowId(null);
    }
  };

  const handlePollVoted = (targetPostId: number, nextSummary: PollVoteSummary) => {
    setPosts((prev) =>
      prev.map((item) => {
        if (item.id === targetPostId) {
          return { ...item, pollResults: nextSummary };
        }
        if (item.repostedPost && item.repostedPost.id === targetPostId) {
          return {
            ...item,
            repostedPost: { ...item.repostedPost, pollResults: nextSummary },
          };
        }
        return item;
      })
    );
  };

  const profileMenuItems = user
    ? [
        { label: 'Profile', href: '/profile', icon: User },
        { label: 'Saved Posts', href: '/profile?tab=saved', icon: Bookmark },
        { label: 'Liked Posts', href: '/profile?tab=likes', icon: Heart },
        { label: 'Drafts', href: '/profile?tab=drafts', icon: FileEdit },
        { label: 'Connections', href: '/connections', icon: Users },
        { label: 'Analytics', href: '/analytics', icon: BarChart3 },
        { label: 'Notifications', href: '/notifications', icon: Bell },
        { label: 'Settings', href: '/settings', icon: Settings },
        { label: 'Write Article', href: '/profile?compose=1', icon: PenLine },
      ]
    : [
        { label: 'Sign In', href: '/auth?mode=login', icon: LogIn },
        { label: 'Create Account', href: '/auth?mode=signup', icon: UserPlus },
      ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      <div className="flex flex-col lg:flex-row items-start gap-6">
        {/* LEFT STICKY SIDEBAR: Profile-Related Shortcuts */}
        <aside className="hidden lg:block lg:w-64 xl:w-72 shrink-0 lg:sticky lg:top-20 space-y-2 bg-transparent">
          {user && (
            <Link
              href="/profile"
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-stone-200/60 dark:hover:bg-stone-800/70 transition-colors"
            >
              <AvatarBadge name={user.displayName} photo={user.photoUrl} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1">
                  <p className="text-sm font-semibold text-stone-950 dark:text-stone-50 truncate">
                    {user.displayName}
                  </p>
                  {user.emailVerified && (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55] shrink-0" />
                  )}
                </div>
                {user.username ? (
                  <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                    @{user.username}
                  </p>
                ) : (
                  <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                    View your profile
                  </p>
                )}
              </div>
            </Link>
          )}

          <nav aria-label="Profile shortcuts" className="space-y-0.5">
            {profileMenuItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-200/60 dark:hover:bg-stone-800/70 transition-colors"
                >
                  <Icon className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55] shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </aside>

        {/* CENTER FEED: Compact FB/X Feed Column */}
        <main className="flex-1 min-w-0 w-full space-y-5">
          {/* Inline FB/X-Style Toggle Post Share Box (No Dialog) */}
          <InlinePostComposer
            mode="feed"
            onCreated={(createdPost) => {
              if (createdPost.status === 'published') {
                setPosts((prev) => [createdPost, ...prev]);
                setTotalCount((c) => c + 1);
              }
            }}
          />

          {(activeTag || search.trim()) && (
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-stone-600 dark:text-stone-300">
              <div className="flex flex-wrap items-center gap-2">
                <span>Showing</span>
                <span className="font-semibold text-stone-950 dark:text-stone-50 tabular-nums">
                  {totalCount}
                </span>
                <span>{totalCount === 1 ? 'post' : 'posts'}</span>
                {activeTag && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-stone-900 dark:text-stone-100">
                      #{activeTag}
                    </span>
                  </>
                )}
                {search.trim() && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>“{search.trim()}”</span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setActiveTag('');
                  setSearch('');
                  router.push('/');
                }}
                className="font-semibold text-[#9a3412] dark:text-[#ea8c55] hover:underline"
              >
                Clear filters
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-[#161922] p-4 text-sm text-red-700 dark:text-red-400">
              {error}
            </div>
          )}

          {loading ? (
            <div className="space-y-5">
              {[1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] shadow-2xs overflow-hidden animate-pulse"
                >
                  <div className="px-5 pt-4 pb-3 flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-10 h-10 rounded-full bg-stone-200 dark:bg-stone-800 shrink-0" />
                      <div className="space-y-1.5 flex-1">
                        <div className="h-3.5 w-36 rounded bg-stone-200 dark:bg-stone-800" />
                        <div className="h-3 w-28 rounded bg-stone-100 dark:bg-stone-800/70" />
                      </div>
                    </div>
                    <div className="w-20 h-7 rounded-lg bg-stone-100 dark:bg-stone-800 shrink-0" />
                  </div>
                  <div className="px-5 pb-3 space-y-2">
                    <div className="h-5 w-4/5 rounded bg-stone-200 dark:bg-stone-800" />
                    <div className="h-3.5 w-full rounded bg-stone-100 dark:bg-stone-800/70" />
                    <div className="h-3.5 w-2/3 rounded bg-stone-100 dark:bg-stone-800/70" />
                  </div>
                  {idx !== 2 && (
                    <div className="aspect-[16/9] bg-stone-200/75 dark:bg-stone-800/75 border-y border-stone-100 dark:border-stone-800" />
                  )}
                  <div className="px-5 py-2.5 flex items-center justify-between border-t border-stone-100 dark:border-stone-800/70">
                    <div className="h-3 w-36 rounded bg-stone-100 dark:bg-stone-800/70" />
                    <div className="h-3 w-16 rounded bg-stone-100 dark:bg-stone-800/70" />
                  </div>
                  <div className="px-3 py-2 border-t border-stone-200/80 dark:border-stone-800 grid grid-cols-5 gap-2">
                    {[1, 2, 3, 4, 5].map((btn) => (
                      <div
                        key={btn}
                        className="h-7 rounded-lg bg-stone-100 dark:bg-stone-800/70"
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : posts.length === 0 ? (
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-10 text-center">
              <h2 className="text-xl font-semibold text-stone-900 dark:text-stone-100 mb-2">
                {feedTab === 'following'
                  ? user
                    ? 'Your following feed is quiet'
                    : 'Sign in to see followed writers'
                  : 'No posts found'}
              </h2>
              <p className="text-sm text-stone-500 dark:text-stone-400 mb-6">
                {feedTab === 'following'
                  ? user
                    ? 'Follow writers from Discover or Trending Writers to fill this feed.'
                    : 'Log in to read essays and updates from writers you follow.'
                  : 'Try a different search term or publish a new post.'}
              </p>
              {feedTab === 'following' && !user ? (
                <Link
                  href="/auth?mode=login"
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
                >
                  Sign In
                </Link>
              ) : (
                <Link
                  href="/"
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
                >
                  Browse Discover
                </Link>
              )}
            </div>
          ) : (
            <>
              {posts.map((post) => (
                <FeedPostCard
                  key={post.id}
                  post={post}
                  viewerId={user?.id ?? null}
                  busyLike={busyLikeId === post.id}
                  busySave={busySaveId === post.id}
                  busyFollow={busyFollowId === post.authorId}
                  onSelectTag={(tag) => setActiveTag(tag)}
                  onToggleLike={(p) => void handleToggleLike(p)}
                  onToggleSave={(p) => void handleToggleSave(p)}
                  onOpenRepost={handleOpenRepost}
                  onToggleFollow={(id) => void handleToggleFollowAuthor(id)}
                  onPollVoted={handlePollVoted}
                />
              ))}

              {/* Early Preloading Infinite Scroll Trigger */}
              <div ref={loadMoreTriggerRef} className="pt-2 pb-6 text-center">
                {loadingMore ? (
                  <p className="inline-flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Loading next posts...</span>
                  </p>
                ) : hasMore ? (
                  <button
                    type="button"
                    onClick={() => void fetchBatch(posts.length, true)}
                    className="px-5 py-2.5 text-sm font-medium rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
                  >
                    Load more posts
                  </button>
                ) : (
                  <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                    Showing all {posts.length} matching posts
                  </p>
                )}
              </div>
            </>
          )}
        </main>

        {/* RIGHT STICKY SIDEBAR: Trending Writers with Follow Buttons */}
        <aside className="hidden lg:block lg:w-64 xl:w-72 shrink-0 lg:sticky lg:top-20 space-y-4 bg-transparent">
          <div className="p-2 sm:p-3 bg-transparent">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-stone-950 dark:text-stone-50 flex items-center gap-2">
                <Users className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" />
                Trending Writers
              </h2>
              <Link
                href="/connections"
                className="text-xs font-medium text-[#9a3412] dark:text-[#ea8c55] hover:underline"
              >
                Explore
              </Link>
            </div>

            {writers.length === 0 ? (
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Active writers will appear here soon.
              </p>
            ) : (
              <div className="divide-y divide-stone-200/80 dark:divide-stone-800/80">
                {writers.map((writer) => {
                  const writerHref = getUserProfilePath({
                    id: writer.id,
                    username: writer.username,
                  });
                  const isSelf = user?.id === writer.id;
                  const busy = busyFollowId === writer.id;
                  return (
                    <div
                      key={writer.id}
                      className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-2.5"
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <Link
                          href={writerHref}
                          aria-label={`View ${writer.displayName}'s profile`}
                          className="shrink-0 mt-0.5"
                        >
                          <AvatarBadge
                            name={writer.displayName}
                            photo={writer.photoUrl}
                            size="sm"
                          />
                        </Link>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1">
                            <Link
                              href={writerHref}
                              className="text-sm font-semibold text-stone-900 dark:text-stone-100 hover:text-[#9a3412] dark:hover:text-[#ea8c55] truncate transition-colors"
                            >
                              {writer.displayName}
                            </Link>
                            {writer.emailVerified && (
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55] shrink-0" />
                            )}
                          </div>
                          {writer.skills.length > 0 ? (
                            <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate mt-0.5">
                              {writer.skills.slice(0, 2).join(' · ')}
                            </p>
                          ) : writer.username ? (
                            <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate mt-0.5">
                              @{writer.username}
                            </p>
                          ) : null}
                          <p className="text-[11px] text-stone-400 dark:text-stone-500 mt-0.5 tabular-nums">
                            {writer.followersCount.toLocaleString()} followers ·{' '}
                            {writer.postsCount} posts
                          </p>
                        </div>
                      </div>

                      {!isSelf && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleToggleFollowAuthor(writer.id)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 disabled:opacity-65 ${
                            writer.followedByMe
                              ? 'border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200'
                              : 'border-[#9a3412]/35 dark:border-[#ea8c55]/45 text-[#9a3412] dark:text-[#ea8c55] hover:bg-[#9a3412]/5 dark:hover:bg-[#ea8c55]/10'
                          }`}
                        >
                          {busy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : writer.followedByMe ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <UserPlus className="w-3.5 h-3.5" />
                          )}
                          <span>{writer.followedByMe ? 'Following' : 'Follow'}</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>

      <RepostModal
        open={Boolean(repostTarget)}
        post={repostTarget}
        onClose={() => setRepostTarget(null)}
        onSuccess={({ reposted, repostsCount, rootPostId }) => {
          setPosts((prev) =>
            prev.map((item) => {
              if (item.id === rootPostId) {
                return { ...item, repostedByMe: reposted, repostsCount };
              }
              if (item.repostedPost && item.repostedPost.id === rootPostId) {
                return { ...item, repostedByMe: reposted };
              }
              return item;
            })
          );
          if (reposted) {
            void fetchBatch(0, false);
          }
        }}
      />
    </div>
  );
}
