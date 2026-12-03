'use client';

import {
  Briefcase,
  GraduationCap,
  Loader2,
  ShoppingBag,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState } from 'react';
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
    emptyTitle: string;
    emptyBody: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  job: {
    emptyTitle: 'No job opportunities listed yet',
    emptyBody: 'Publish an opening above to reach builders and creators.',
    icon: Briefcase,
  },
  course: {
    emptyTitle: 'No courses published yet',
    emptyBody: 'Publish a structured course to teach your audience.',
    icon: GraduationCap,
  },
  product: {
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
  const [loading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [busyLikeId, setBusyLikeId] = useState<number | null>(null);
  const [busySaveId, setBusySaveId] = useState<number | null>(null);
  const [busyFollowId, setBusyFollowId] = useState<number | null>(null);
  const [repostTarget, setRepostTarget] = useState<BlogPost | null>(null);
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null);
  const [postToDelete, setPostToDelete] = useState<BlogPost | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadingMoreRef = useRef(false);

  const meta = FEED_META[feedType];
  const HeaderIcon = meta.icon;

  const fetchBatch = useCallback(
    async (offset: number, append: boolean) => {
      if (append && loadingMoreRef.current) return;
      if (append) {
        loadingMoreRef.current = true;
        setLoadingMore(true);
      }

      try {
        const params = new URLSearchParams({
          type: feedType,
          sort: 'latest',
          limit: String(PAGE_SIZE),
          offset: String(offset),
        });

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
        }
      }
    },
    [apiFetch, feedType]
  );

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

        <main className="flex-1 min-w-0 w-full space-y-0 sm:space-y-3">
          {/* Inline Composer for Jobs / Market */}
          {feedType !== 'course' && (
            <InlinePostComposer
              mode="feed"
              initialTemplate={feedType === 'job' ? 'jobs' : 'product'}
              lockedTemplate={feedType === 'job' ? 'jobs' : 'product'}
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
            <div className="space-y-0 sm:space-y-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-52 rounded-none sm:rounded-xl bg-white dark:bg-[#161922] border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 animate-pulse"
                />
              ))}
            </div>
          ) : posts.length === 0 ? (
            <div className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] py-12 px-6 text-center space-y-2 shadow-2xs">
              <HeaderIcon className="w-9 h-9 text-stone-400 mx-auto" />
              <h2 className="text-base font-semibold text-stone-950 dark:text-stone-50">
                {meta.emptyTitle}
              </h2>
              <p className="text-sm text-stone-500 dark:text-stone-400 max-w-md mx-auto">
                {meta.emptyBody}
              </p>
            </div>
          ) : (
            <div className="space-y-0 sm:space-y-3">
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
