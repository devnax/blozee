'use client';

import {
  Briefcase,
  GraduationCap,
  Loader2,
  Plus,
  Search,
  ShoppingBag,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import ConfirmDeleteModal from '@/components/ConfirmDeleteModal';
import EditPostDialog from '@/components/EditPostDialog';
import FeedPostCard from '@/components/FeedPostCard';
import InlinePostComposer from '@/components/InlinePostComposer';
import LeftNavSidebar from '@/components/LeftNavSidebar';
import RepostModal from '@/components/RepostModal';
import TrendingWritersSidebar from '@/components/TrendingWritersSidebar';
import { Button } from '@/components/ui/button';
import type { PostType } from '@/lib/constants';
import type { BlogPost, PollVoteSummary } from '@/lib/types';

const PAGE_SIZE = 12;

interface TypeFeedClientProps {
  feedType: Extract<PostType, 'job' | 'course' | 'product'>;
  initialPosts: BlogPost[];
  initialTotal: number;
  initialHasMore: boolean;
}

const FEED_META: Record<
  TypeFeedClientProps['feedType'],
  {
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    emptyTitle: string;
    emptyBody: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  job: {
    title: 'Jobs & Opportunities',
    subtitle: 'Find roles, apply directly, or post openings for your team.',
    searchPlaceholder: 'Search roles, companies, or skills...',
    emptyTitle: 'No job opportunities listed yet',
    emptyBody: 'Publish an opening above to reach builders and creators.',
    icon: Briefcase,
  },
  course: {
    title: 'Courses & Learning',
    subtitle: 'Structured multi-lesson courses. Enroll to learn at your own pace.',
    searchPlaceholder: 'Search courses or topics...',
    emptyTitle: 'No courses published yet',
    emptyBody: 'Publish a structured course to teach your audience.',
    icon: GraduationCap,
  },
  product: {
    title: 'Marketplace',
    subtitle: 'Buy and sell curated products, digital goods, and services.',
    searchPlaceholder: 'Search products, services, or sellers...',
    emptyTitle: 'No marketplace listings yet',
    emptyBody: 'Share your products or services in the composer above.',
    icon: ShoppingBag,
  },
};

export default function TypeFeedClient({
  feedType,
  initialPosts,
  initialTotal,
  initialHasMore,
}: TypeFeedClientProps) {
  const router = useRouter();
  const { user, apiFetch } = useApp();

  const [posts, setPosts] = useState<BlogPost[]>(initialPosts);
  const [totalCount, setTotalCount] = useState(initialTotal);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [busyLikeId, setBusyLikeId] = useState<number | null>(null);
  const [busySaveId, setBusySaveId] = useState<number | null>(null);
  const [busyFollowId, setBusyFollowId] = useState<number | null>(null);
  const [repostTarget, setRepostTarget] = useState<BlogPost | null>(null);
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null);
  const [postToDelete, setPostToDelete] = useState<BlogPost | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadingMoreRef = useRef(false);
  const firstRenderRef = useRef(true);

  const meta = FEED_META[feedType];
  const HeaderIcon = meta.icon;

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 280);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const fetchBatch = useCallback(
    async (offset: number, append: boolean, query = debouncedSearch) => {
      if (append && loadingMoreRef.current) return;
      if (append) {
        loadingMoreRef.current = true;
        setLoadingMore(true);
      } else {
        setLoading(true);
      }

      try {
        const params = new URLSearchParams({
          type: feedType,
          sort: 'latest',
          limit: String(PAGE_SIZE),
          offset: String(offset),
        });
        if (query) params.set('search', query);

        const res = await apiFetch(`/api/posts?${params.toString()}`);
        if (!res.ok) return;
        const data = (await res.json()) as {
          posts: BlogPost[];
          total: number;
          hasMore: boolean;
        };

        if (append) {
          setPosts((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            return [...prev, ...data.posts.filter((p) => !seen.has(p.id))];
          });
        } else {
          setPosts(data.posts);
        }
        setTotalCount(data.total);
        setHasMore(data.hasMore);
      } finally {
        if (append) {
          loadingMoreRef.current = false;
          setLoadingMore(false);
        } else {
          setLoading(false);
        }
      }
    },
    [apiFetch, debouncedSearch, feedType]
  );

  useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    void fetchBatch(0, false, debouncedSearch);
  }, [debouncedSearch, fetchBatch]);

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

  const handleToggleFollow = async (authorId: number) => {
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

  return (
    <div className="max-w-7xl mx-auto px-0 sm:px-6 py-0 sm:py-6">
      <div className="flex flex-col lg:flex-row items-start gap-6">
        <LeftNavSidebar />

        <main className="flex-1 min-w-0 w-full space-y-3">
          {/* Section Header + Search */}
          <div className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] px-5 py-4 space-y-3 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55] inline-flex items-center justify-center shrink-0">
                  <HeaderIcon className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <h1 className="font-display text-xl font-bold text-stone-950 dark:text-stone-50">
                    {meta.title}
                  </h1>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    {meta.subtitle}
                  </p>
                </div>
              </div>

              {feedType === 'course' && user && (
                <Button asChild size="sm" className="gap-1.5">
                  <Link href="/course/publish">
                    <Plus className="w-4 h-4" />
                    <span>Create Course</span>
                  </Link>
                </Button>
              )}
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={meta.searchPlaceholder}
                className="w-full pl-9 pr-4 py-2 text-sm rounded-xl border border-stone-200 dark:border-stone-700/80 bg-[#f0f2f5]/70 dark:bg-[#0d0f14]/80 text-stone-900 dark:text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-[#9a3412] dark:focus:border-[#ea8c55]"
              />
            </div>
          </div>

          {/* Inline Composer for Jobs / Market */}
          {feedType !== 'course' && (
            <InlinePostComposer
              mode="feed"
              initialTemplate={feedType === 'job' ? 'jobs' : 'product'}
              hideCourseTemplate
              onCreated={(createdPost) => {
                if (createdPost.status === 'published') {
                  setPosts((prev) => [createdPost, ...prev]);
                  setTotalCount((c) => c + 1);
                }
              }}
            />
          )}

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-52 rounded-xl bg-white dark:bg-[#161922] border border-stone-200/80 dark:border-stone-800 animate-pulse"
                />
              ))}
            </div>
          ) : posts.length === 0 ? (
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] py-12 px-6 text-center space-y-2 shadow-2xs">
              <HeaderIcon className="w-9 h-9 text-stone-400 mx-auto" />
              <h2 className="text-base font-semibold text-stone-950 dark:text-stone-50">
                {meta.emptyTitle}
              </h2>
              <p className="text-sm text-stone-500 dark:text-stone-400 max-w-md mx-auto">
                {meta.emptyBody}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {posts.map((post) => (
                <FeedPostCard
                  key={post.id}
                  post={post}
                  viewerId={user?.id ?? null}
                  busyLike={busyLikeId === post.id}
                  busySave={busySaveId === post.id}
                  busyFollow={busyFollowId === post.authorId}
                  onEdit={
                    user && post.authorId === user.id
                      ? (p) => setEditingPost(p)
                      : undefined
                  }
                  onDelete={
                    user && post.authorId === user.id
                      ? (p) => setPostToDelete(p)
                      : undefined
                  }
                  onToggleLike={(p) => void handleToggleLike(p)}
                  onToggleSave={(p) => void handleToggleSave(p)}
                  onOpenRepost={(p) => setRepostTarget(p)}
                  onToggleFollow={(authorId) => void handleToggleFollow(authorId)}
                  onPollVoted={handlePollVoted}
                />
              ))}

              {hasMore && (
                <div className="pt-2 pb-6 text-center">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={loadingMore}
                    onClick={() => void fetchBatch(posts.length, true)}
                  >
                    {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
                    <span>Load more ({totalCount - posts.length} remaining)</span>
                  </Button>
                </div>
              )}
            </div>
          )}
        </main>

        <TrendingWritersSidebar />
      </div>

      <RepostModal
        open={Boolean(repostTarget)}
        post={repostTarget}
        onClose={() => setRepostTarget(null)}
        onSuccess={({ reposted, repostsCount, repostPost, rootPostId }) => {
          setPosts((prev) => {
            const updated = prev.map((item) =>
              item.id === rootPostId
                ? { ...item, repostedByMe: reposted, repostsCount }
                : item
            );
            if (reposted && repostPost) {
              return [repostPost, ...updated.filter((p) => p.id !== repostPost.id)];
            }
            return updated;
          });
        }}
      />

      <EditPostDialog
        post={editingPost}
        onClose={() => setEditingPost(null)}
        onUpdated={(updated) => {
          setPosts((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
          setEditingPost(null);
        }}
      />

      <ConfirmDeleteModal
        open={Boolean(postToDelete)}
        title="Delete this post?"
        loading={deleting}
        onCancel={() => setPostToDelete(null)}
        onConfirm={async () => {
          if (!postToDelete) return;
          setDeleting(true);
          try {
            const res = await apiFetch(`/api/posts/${postToDelete.id}`, {
              method: 'DELETE',
            });
            if (res.ok) {
              setPosts((prev) => prev.filter((p) => p.id !== postToDelete.id));
              setPostToDelete(null);
            }
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
