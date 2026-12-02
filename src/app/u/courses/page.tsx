'use client';

import { GraduationCap, Plus } from 'lucide-react';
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

export default function UserCoursesPage() {
  const router = useRouter();
  const { user, authLoading, apiFetch } = useApp();
  const [tab, setTab] = useState<'enrolled' | 'created'>('enrolled');
  const [enrolled, setEnrolled] = useState<BlogPost[]>([]);
  const [created, setCreated] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyLikeId, setBusyLikeId] = useState<number | null>(null);
  const [busySaveId, setBusySaveId] = useState<number | null>(null);
  const [busyFollowId, setBusyFollowId] = useState<number | null>(null);
  const [repostTarget, setRepostTarget] = useState<BlogPost | null>(null);
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null);
  const [postToDelete, setPostToDelete] = useState<BlogPost | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadCourses = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch('/api/posts?myCourses=1');
      if (res.ok) {
        const data = (await res.json()) as {
          enrolled?: BlogPost[];
          created?: BlogPost[];
        };
        setEnrolled(data.enrolled ?? []);
        setCreated(data.created ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch, user]);

  useEffect(() => {
    if (!authLoading) {
      void loadCourses();
    }
  }, [authLoading, loadCourses]);

  const list = tab === 'enrolled' ? enrolled : created;

  const updateListItem = (updater: (p: BlogPost) => BlogPost) => {
    setEnrolled((prev) => prev.map(updater));
    setCreated((prev) => prev.map(updater));
  };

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
        updateListItem((item) =>
          item.id === post.id
            ? { ...item, likedByMe: data.liked, likesCount: data.likesCount }
            : item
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
        updateListItem((item) =>
          item.id === post.id ? { ...item, savedByMe: data.saved } : item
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
      if (res.ok) {
        const data = (await res.json()) as {
          following: boolean;
          followersCount: number;
        };
        updateListItem((item) =>
          item.authorId === authorId
            ? {
                ...item,
                authorFollowedByMe: data.following,
                authorFollowersCount: data.followersCount,
              }
            : item
        );
      }
    } finally {
      setBusyFollowId(null);
    }
  };

  const handlePollVoted = (postId: number, nextSummary: PollVoteSummary) => {
    updateListItem((item) =>
      item.id === postId ? { ...item, pollResults: nextSummary } : item
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-0 sm:px-6 py-0 sm:py-6">
      <div className="flex flex-col lg:flex-row items-start gap-6">
        <LeftNavSidebar />

        <main className="flex-1 min-w-0 w-full space-y-4">
          <div className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] px-5 py-4 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55] inline-flex items-center justify-center shrink-0">
                  <GraduationCap className="w-5 h-5" />
                </span>
                <div>
                  <h1 className="font-display text-xl font-bold text-stone-950 dark:text-stone-50">
                    My Courses
                  </h1>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Courses you enrolled in and courses you created.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button asChild size="xs" variant="outline">
                  <Link href="/courses">Explore Courses</Link>
                </Button>
                {user && (
                  <Button asChild size="xs" className="gap-1">
                    <Link href="/course/publish">
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create Course</span>
                    </Link>
                  </Button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-stone-100 dark:bg-[#0d0f14]">
              <button
                type="button"
                onClick={() => setTab('enrolled')}
                className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors tabular-nums ${
                  tab === 'enrolled'
                    ? 'bg-white dark:bg-[#161922] text-stone-950 dark:text-stone-50 shadow-2xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                }`}
              >
                Enrolled ({enrolled.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('created')}
                className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors tabular-nums ${
                  tab === 'created'
                    ? 'bg-white dark:bg-[#161922] text-stone-950 dark:text-stone-50 shadow-2xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                }`}
              >
                Created ({created.length})
              </button>
            </div>
          </div>

          {!authLoading && !user ? (
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] py-12 px-6 text-center space-y-3 shadow-2xs">
              <GraduationCap className="w-9 h-9 text-stone-400 mx-auto" />
              <p className="text-sm text-stone-600 dark:text-stone-400">
                Sign in to access your enrolled and created courses.
              </p>
              <Button asChild size="sm">
                <Link href="/auth?mode=login">Sign In</Link>
              </Button>
            </div>
          ) : loading ? (
            <div className="space-y-3">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="h-56 rounded-xl bg-white dark:bg-[#161922] border border-stone-200/80 dark:border-stone-800 animate-pulse"
                />
              ))}
            </div>
          ) : list.length === 0 ? (
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] py-14 px-6 text-center space-y-3 shadow-2xs">
              <GraduationCap className="w-9 h-9 text-stone-400 mx-auto" />
              <h2 className="text-base font-semibold text-stone-950 dark:text-stone-50">
                {tab === 'enrolled'
                  ? 'You have not enrolled in any courses yet'
                  : 'You have not created any courses yet'}
              </h2>
              <Button asChild size="sm">
                <Link href={tab === 'enrolled' ? '/courses' : '/course/publish'}>
                  {tab === 'enrolled' ? 'Browse Courses' : 'Build a Course'}
                </Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {list.map((course) => (
                <FeedPostCard
                  key={course.id}
                  post={course}
                  viewerId={user?.id ?? null}
                  busyLike={busyLikeId === course.id}
                  busySave={busySaveId === course.id}
                  busyFollow={busyFollowId === course.authorId}
                  onEdit={
                    user && course.authorId === user.id
                      ? (p) => setEditingPost(p)
                      : undefined
                  }
                  onDelete={
                    user && course.authorId === user.id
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

      <RepostModal
        open={Boolean(repostTarget)}
        post={repostTarget}
        onClose={() => setRepostTarget(null)}
        onSuccess={({ reposted, repostsCount, rootPostId }) => {
          updateListItem((item) =>
            item.id === rootPostId
              ? { ...item, repostedByMe: reposted, repostsCount }
              : item
          );
        }}
      />

      <EditPostDialog
        post={editingPost}
        onClose={() => setEditingPost(null)}
        onUpdated={(updated) => {
          updateListItem((item) => (item.id === updated.id ? updated : item));
          setEditingPost(null);
        }}
      />

      <ConfirmDeleteModal
        open={Boolean(postToDelete)}
        title="Delete this course?"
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
              setCreated((prev) => prev.filter((p) => p.id !== postToDelete.id));
              setEnrolled((prev) => prev.filter((p) => p.id !== postToDelete.id));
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
