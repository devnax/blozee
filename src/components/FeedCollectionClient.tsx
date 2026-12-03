'use client';

import { Bookmark, FileEdit, Heart } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import ConfirmDeleteModal from '@/components/ConfirmDeleteModal';
import EditPostDialog from '@/components/EditPostDialog';
import FeedPostCard from '@/components/FeedPostCard';
import LeftNavSidebar from '@/components/LeftNavSidebar';
import RepostModal from '@/components/RepostModal';
import TrendingWritersSidebar from '@/components/TrendingWritersSidebar';
import { Button } from '@/components/ui/button';
import type { BlogPost, PollVoteSummary } from '@/lib/types';

type CollectionMode = 'saved' | 'liked' | 'drafts';

const MODE_META: Record<
  CollectionMode,
  {
    title: string;
    subtitle: string;
    emptyTitle: string;
    emptyDescription: string;
    emptyCtaLabel: string;
    emptyCtaHref: string;
  }
> = {
  saved: {
    title: 'Saved Posts',
    subtitle: 'Posts and essays you bookmarked for later.',
    emptyTitle: 'No saved posts yet',
    emptyDescription: 'Bookmark posts from your feed to read them anytime.',
    emptyCtaLabel: 'Browse Feed',
    emptyCtaHref: '/',
  },
  liked: {
    title: 'Liked Posts',
    subtitle: 'Posts you appreciated across blozee.',
    emptyTitle: 'No liked posts yet',
    emptyDescription: 'Posts you like will show up here.',
    emptyCtaLabel: 'Explore Posts',
    emptyCtaHref: '/',
  },
  drafts: {
    title: 'Drafts',
    subtitle: 'Unfinished posts waiting to be published.',
    emptyTitle: 'No drafts saved',
    emptyDescription: 'Start writing a post and your draft will save automatically.',
    emptyCtaLabel: 'Write Post',
    emptyCtaHref: '/profile?compose=1',
  },
};

export default function FeedCollectionClient({
  mode,
}: {
  mode: CollectionMode;
}) {
  const router = useRouter();
  const { user, authLoading, apiFetch } = useApp();
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyLikeId, setBusyLikeId] = useState<number | null>(null);
  const [busySaveId, setBusySaveId] = useState<number | null>(null);
  const [busyFollowId, setBusyFollowId] = useState<number | null>(null);
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null);
  const [postToDelete, setPostToDelete] = useState<BlogPost | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [repostTarget, setRepostTarget] = useState<BlogPost | null>(null);

  const meta = MODE_META[mode];

  const loadPosts = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const endpoint =
        mode === 'saved'
          ? '/api/posts?saved=1'
          : mode === 'liked'
            ? '/api/posts?liked=1'
            : '/api/posts?mine=1';
      const res = await apiFetch(endpoint);
      if (!res.ok) return;
      const data = (await res.json()) as { posts?: BlogPost[] };
      const list = Array.isArray(data.posts) ? data.posts : [];
      setPosts(
        mode === 'drafts' ? list.filter((p) => p.status === 'draft') : list
      );
    } finally {
      setLoading(false);
    }
  }, [apiFetch, mode, user]);

  useEffect(() => {
    if (!authLoading) {
      void loadPosts();
    }
  }, [authLoading, loadPosts]);

  const handleToggleLike = async (post: BlogPost) => {
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    setBusyLikeId(post.id);
    try {
      const res = await apiFetch(`/api/posts/${post.id}/like`, { method: 'POST' });
      if (!res.ok) return;
      const data = (await res.json()) as { liked: boolean; likesCount: number };
      if (mode === 'liked' && !data.liked) {
        setPosts((prev) => prev.filter((p) => p.id !== post.id));
      } else {
        setPosts((prev) =>
          prev.map((p) =>
            p.id === post.id
              ? { ...p, likedByMe: data.liked, likesCount: data.likesCount }
              : p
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
      if (!res.ok) return;
      const data = (await res.json()) as { saved: boolean };
      if (mode === 'saved' && !data.saved) {
        setPosts((prev) => prev.filter((p) => p.id !== post.id));
      } else {
        setPosts((prev) =>
          prev.map((p) => (p.id === post.id ? { ...p, savedByMe: data.saved } : p))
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
    setBusyFollowId(authorId);
    try {
      const res = await apiFetch(`/api/users/${authorId}/follow`, {
        method: 'POST',
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        followed: boolean;
        followersCount: number;
      };
      setPosts((prev) =>
        prev.map((p) =>
          p.authorId === authorId
            ? {
                ...p,
                authorFollowedByMe: data.followed,
                authorFollowersCount: data.followersCount,
              }
            : p
        )
      );
    } finally {
      setBusyFollowId(null);
    }
  };

  const handleConfirmDelete = async () => {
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
  };

  const handlePollVoted = (targetPostId: number, nextSummary: PollVoteSummary) => {
    setPosts((prev) =>
      prev.map((item) =>
        item.id === targetPostId ? { ...item, pollResults: nextSummary } : item
      )
    );
  };

  const EmptyIcon =
    mode === 'saved' ? Bookmark : mode === 'liked' ? Heart : FileEdit;

  return (
    <div className="max-w-7xl mx-auto px-0 sm:px-6 py-0 sm:py-6">
      <div className="flex flex-col lg:flex-row items-start gap-6">
        <LeftNavSidebar />

        <main className="flex-1 min-w-0 w-full space-y-0 sm:space-y-5">
          <div className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] px-5 py-4 shadow-2xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-lg bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55] inline-flex items-center justify-center shrink-0">
                <EmptyIcon className="w-4.5 h-4.5" />
              </span>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-semibold text-stone-950 dark:text-stone-50 truncate">
                  {meta.title}
                </h1>
                <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                  {meta.subtitle}
                </p>
              </div>
            </div>
            {!loading && user && (
              <span className="text-xs font-semibold tabular-nums text-stone-500 dark:text-stone-400 shrink-0">
                {posts.length} {posts.length === 1 ? 'post' : 'posts'}
              </span>
            )}
          </div>

          {!authLoading && !user ? (
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] py-14 px-6 text-center space-y-3 shadow-2xs">
              <EmptyIcon className="w-9 h-9 text-stone-400 mx-auto" />
              <h2 className="text-base font-semibold text-stone-950 dark:text-stone-50">
                Sign in to view your {meta.title.toLowerCase()}
              </h2>
              <Button asChild size="sm">
                <Link href="/auth?mode=login">Sign In</Link>
              </Button>
            </div>
          ) : loading ? (
            <div className="space-y-0 sm:space-y-4">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-56 rounded-none sm:rounded-xl bg-white dark:bg-[#161922] border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 animate-pulse"
                />
              ))}
            </div>
          ) : posts.length === 0 ? (
            <div className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] py-14 px-6 text-center space-y-3 shadow-2xs">
              <EmptyIcon className="w-9 h-9 text-stone-400 mx-auto" />
              <h2 className="text-base font-semibold text-stone-950 dark:text-stone-50">
                {meta.emptyTitle}
              </h2>
              <p className="text-sm text-stone-500 dark:text-stone-400 max-w-md mx-auto">
                {meta.emptyDescription}
              </p>
              <Button asChild size="sm">
                <Link href={meta.emptyCtaHref}>{meta.emptyCtaLabel}</Link>
              </Button>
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
            </div>
          )}
        </main>

        <TrendingWritersSidebar />
      </div>

      <EditPostDialog
        post={editingPost}
        onClose={() => setEditingPost(null)}
        onUpdated={(updated) => {
          setPosts((prev) =>
            mode === 'drafts' && updated.status === 'published'
              ? prev.filter((p) => p.id !== updated.id)
              : prev.map((p) => (p.id === updated.id ? updated : p))
          );
          setEditingPost(null);
        }}
      />

      <ConfirmDeleteModal
        open={Boolean(postToDelete)}
        title="Delete this post?"
        description={
          postToDelete
            ? `"${postToDelete.title || 'This post'}" will be permanently deleted along with its comments, likes, and analytics.`
            : undefined
        }
        loading={deleting}
        onCancel={() => setPostToDelete(null)}
        onConfirm={() => void handleConfirmDelete()}
      />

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
    </div>
  );
}
