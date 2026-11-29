'use client';

import {
  ArrowUpRight,
  BarChart3,
  Bell,
  Bookmark,
  CheckCircle2,
  Eye,
  FileEdit,
  FileText,
  Github,
  Globe,
  Heart,
  Linkedin,
  Loader2,
  MessageSquare,
  Pencil,
  PenLine,
  Repeat2,
  Settings,
  ShieldCheck,
  Trash2,
  Twitter,
  UserPlus,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import ConfirmDeleteModal from '@/components/ConfirmDeleteModal';
import FeedPostCard from '@/components/FeedPostCard';
import InlinePostComposer from '@/components/InlinePostComposer';
import RepostModal from '@/components/RepostModal';
import SafeImage from '@/components/SafeImage';
import { GENERATED_ASSETS } from '@/lib/constants';
import { getUserProfilePath } from '@/lib/sanitize';
import type {
  AnalyticsSummary,
  AuthorPublicProfile,
  BlogPost,
  PollVoteSummary,
} from '@/lib/types';

type ProfileTab = 'posts' | 'reposts' | 'drafts' | 'saved' | 'likes' | 'analytics' | 'activity';

function isValidTab(value: string | null): value is ProfileTab {
  return (
    value === 'posts' ||
    value === 'reposts' ||
    value === 'drafts' ||
    value === 'saved' ||
    value === 'likes' ||
    value === 'analytics' ||
    value === 'activity'
  );
}

function ProfileContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, authLoading, apiFetch, notifications, markNotificationRead, resolveMediaUrl } = useApp();

  const urlTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<ProfileTab>(
    isValidTab(urlTab) ? urlTab : 'posts'
  );

  const [myPosts, setMyPosts] = useState<BlogPost[]>([]);
  const [repostedPosts, setRepostedPosts] = useState<BlogPost[]>([]);
  const [savedPosts, setSavedPosts] = useState<BlogPost[]>([]);
  const [likedPosts, setLikedPosts] = useState<BlogPost[]>([]);
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [profileCounts, setProfileCounts] = useState<{
    followersCount: number;
    followingCount: number;
  }>({ followersCount: 0, followingCount: 0 });

  const [loadingData, setLoadingData] = useState(true);
  const [loadedTabs, setLoadedTabs] = useState<Record<string, boolean>>({});
  const [postToDelete, setPostToDelete] = useState<BlogPost | null>(null);
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null);
  const [composerExpandTrigger, setComposerExpandTrigger] = useState(
    searchParams.get('compose') === '1' ? 1 : 0
  );
  const composerRef = useRef<HTMLDivElement>(null);

  const handleOpenComposer = () => {
    setEditingPost(null);
    setComposerExpandTrigger((n) => n + 1);
    composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleStartEdit = (post: BlogPost) => {
    setEditingPost(post);
    composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const [deleting, setDeleting] = useState(false);
  const [busySaveId, setBusySaveId] = useState<number | null>(null);
  const [busyLikeId, setBusyLikeId] = useState<number | null>(null);
  const [busyRepostId, setBusyRepostId] = useState<number | null>(null);
  const [repostTarget, setRepostTarget] = useState<BlogPost | null>(null);

  useEffect(() => {
    if (isValidTab(urlTab)) {
      setActiveTab(urlTab);
    }
  }, [urlTab]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/auth?mode=login');
    }
  }, [authLoading, router, user]);

  const loadProfileData = useCallback(async () => {
    if (!user) return;
    setLoadingData(true);
    try {
      const [mineRes, profileRes] = await Promise.all([
        apiFetch('/api/posts?mine=1'),
        apiFetch(`/api/users/${user.id}/follow`),
      ]);

      if (mineRes.ok) {
        const mineJson = (await mineRes.json().catch(() => ({}))) as { posts?: BlogPost[] };
        setMyPosts(mineJson.posts || []);
      }
      if (profileRes.ok) {
        const profileJson = (await profileRes.json().catch(() => ({}))) as {
          profile?: AuthorPublicProfile;
        };
        if (profileJson.profile) {
          setProfileCounts({
            followersCount: profileJson.profile.followersCount,
            followingCount: profileJson.profile.followingCount,
          });
        }
      }
    } catch {
      // Ignore transient network/parse failures
    } finally {
      setLoadingData(false);
    }
  }, [apiFetch, user]);

  useEffect(() => {
    void loadProfileData();
  }, [loadProfileData]);

  // Lazy-load secondary tabs only when opened
  useEffect(() => {
    if (!user) return;
    if (
      activeTab !== 'reposts' &&
      activeTab !== 'saved' &&
      activeTab !== 'likes' &&
      activeTab !== 'analytics'
    ) {
      return;
    }
    if (loadedTabs[activeTab]) return;

    let cancelled = false;
    setLoadedTabs((prev) => ({ ...prev, [activeTab]: true }));

    (async () => {
      try {
        if (activeTab === 'reposts') {
          const res = await apiFetch('/api/posts?reposted=1');
          if (!cancelled && res.ok) {
            const json = (await res.json().catch(() => ({}))) as { posts?: BlogPost[] };
            setRepostedPosts(json.posts || []);
          }
        } else if (activeTab === 'saved') {
          const res = await apiFetch('/api/posts?saved=1');
          if (!cancelled && res.ok) {
            const json = (await res.json().catch(() => ({}))) as { posts?: BlogPost[] };
            setSavedPosts(json.posts || []);
          }
        } else if (activeTab === 'likes') {
          const res = await apiFetch('/api/posts?liked=1');
          if (!cancelled && res.ok) {
            const json = (await res.json().catch(() => ({}))) as { posts?: BlogPost[] };
            setLikedPosts(json.posts || []);
          }
        } else if (activeTab === 'analytics') {
          const res = await apiFetch('/api/analytics?days=14');
          if (!cancelled && res.ok) {
            const json = (await res.json().catch(() => ({}))) as {
              summary?: AnalyticsSummary;
            };
            setSummary(json.summary || null);
          }
        }
      } catch {
        // Ignore transient network/parse failures
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeTab, apiFetch, loadedTabs, user]);

  const handleConfirmDelete = async () => {
    if (!postToDelete) return;
    setDeleting(true);
    try {
      const res = await apiFetch(`/api/posts/${postToDelete.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setMyPosts((prev) => prev.filter((p) => p.id !== postToDelete.id));
        setSavedPosts((prev) => prev.filter((p) => p.id !== postToDelete.id));
        setLikedPosts((prev) => prev.filter((p) => p.id !== postToDelete.id));
        setPostToDelete(null);
        void loadProfileData();
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleUnsave = async (postId: number) => {
    if (busySaveId === postId) return;
    setBusySaveId(postId);
    try {
      const res = await apiFetch(`/api/posts/${postId}/save`, { method: 'POST' });
      if (res.ok) {
        setSavedPosts((prev) => prev.filter((p) => p.id !== postId));
      }
    } finally {
      setBusySaveId(null);
    }
  };

  const handleUnlike = async (postId: number) => {
    if (busyLikeId === postId) return;
    setBusyLikeId(postId);
    try {
      const res = await apiFetch(`/api/posts/${postId}/like`, { method: 'POST' });
      if (res.ok) {
        setLikedPosts((prev) => prev.filter((p) => p.id !== postId));
      }
    } finally {
      setBusyLikeId(null);
    }
  };

  const handleRemoveRepost = async (postId: number) => {
    if (busyRepostId === postId) return;
    setBusyRepostId(postId);
    try {
      const res = await apiFetch(`/api/posts/${postId}/repost`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ remove: true }),
      });
      if (res.ok) {
        setRepostedPosts((prev) => prev.filter((p) => p.id !== postId));
      }
    } finally {
      setBusyRepostId(null);
    }
  };

  const handleToggleLikePost = async (post: BlogPost) => {
    if (busyLikeId === post.id) return;
    setBusyLikeId(post.id);
    try {
      const res = await apiFetch(`/api/posts/${post.id}/like`, { method: 'POST' });
      if (res.ok) {
        const data = (await res.json()) as { liked: boolean; likesCount: number };
        setMyPosts((prev) =>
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

  const handleToggleSavePost = async (post: BlogPost) => {
    if (busySaveId === post.id) return;
    setBusySaveId(post.id);
    try {
      const res = await apiFetch(`/api/posts/${post.id}/save`, { method: 'POST' });
      if (res.ok) {
        const data = (await res.json()) as { saved: boolean };
        setMyPosts((prev) =>
          prev.map((item) =>
            item.id === post.id ? { ...item, savedByMe: data.saved } : item
          )
        );
      }
    } finally {
      setBusySaveId(null);
    }
  };

  const handlePollVoted = (targetId: number, nextSummary: PollVoteSummary) => {
    setMyPosts((prev) =>
      prev.map((item) => {
        if (item.id === targetId) return { ...item, pollResults: nextSummary };
        if (item.repostedPost && item.repostedPost.id === targetId) {
          return {
            ...item,
            repostedPost: { ...item.repostedPost, pollResults: nextSummary },
          };
        }
        return item;
      })
    );
  };

  if (authLoading || !user) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        <div className="flex flex-col lg:flex-row gap-6">
          <div className="w-full lg:w-64 xl:w-72 h-96 rounded-xl bg-transparent animate-pulse" />
          <div className="flex-1 h-96 rounded-xl bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-800 animate-pulse" />
          <div className="hidden lg:block lg:w-64 xl:w-72 h-80 rounded-xl bg-stone-200/50 dark:bg-stone-800/40 animate-pulse" />
        </div>
      </div>
    );
  }

  const publishedPosts = myPosts.filter((p) => p.status === 'published');
  const draftPosts = myPosts.filter((p) => p.status === 'draft');

  const initials =
    user.displayName
      ?.split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'B';

  const socialItems = [
    { label: 'Website', href: user.websiteUrl, icon: Globe },
    { label: 'X / Twitter', href: user.twitterUrl, icon: Twitter },
    { label: 'GitHub', href: user.githubUrl, icon: Github },
    { label: 'LinkedIn', href: user.linkedinUrl, icon: Linkedin },
  ].filter((item) => Boolean(item.href));

  const totalViews =
    summary?.totalViews ?? myPosts.reduce((acc, p) => acc + p.viewsCount, 0);
  const totalLikes =
    summary?.totalLikes ?? myPosts.reduce((acc, p) => acc + p.likesCount, 0);
  const totalComments =
    summary?.totalComments ?? myPosts.reduce((acc, p) => acc + p.commentsCount, 0);
  const engagementRate = summary?.engagementRate ?? 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      <div className="flex flex-col lg:flex-row items-start gap-6">
        {/* LEFT FIXED/STICKY COLUMN: User Profile Card */}
        <aside className="w-full lg:w-64 xl:w-72 shrink-0 lg:sticky lg:top-20">
          <div className="rounded-xl bg-transparent overflow-hidden">
            <div className="relative h-32 w-full rounded-xl bg-stone-200/40 dark:bg-stone-800/40 overflow-hidden">
              <SafeImage
                src={user.bannerUrl || resolveMediaUrl(GENERATED_ASSETS.defaultBanner)}
                alt={`${user.displayName} banner`}
                fallbackLabel={user.displayName}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="px-5 pb-5">
              <div className="-mt-11 mb-3 flex items-end justify-between gap-3 relative z-10">
                {user.photoUrl ? (
                  <img
                    src={user.photoUrl}
                    alt={user.displayName}
                    referrerPolicy="no-referrer"
                    className="w-20 h-20 rounded-full object-cover border-4 border-[#f0f2f5] dark:border-[#0d0f14] shadow-sm bg-[#f0f2f5] dark:bg-[#0d0f14]"
                  />
                ) : (
                  <span className="w-20 h-20 rounded-full border-4 border-[#f0f2f5] dark:border-[#0d0f14] bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-xl font-semibold inline-flex items-center justify-center shadow-sm">
                    {initials}
                  </span>
                )}
                <Link
                  href="/settings"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-stone-300/80 dark:border-stone-700 bg-transparent text-stone-800 dark:text-stone-100 hover:bg-stone-200/50 dark:hover:bg-stone-800/70 transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Profile</span>
                </Link>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-semibold text-stone-950 dark:text-stone-50">
                  {user.displayName}
                </h1>
                {user.emailVerified && (
                  <span
                    title="Verified author"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#9a3412] dark:text-[#ea8c55]"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                  </span>
                )}
              </div>

              <p className="text-xs text-stone-500 dark:text-stone-400 truncate mt-0.5">
                {user.username ? `@${user.username} · ` : ''}
                {user.email}
              </p>

              {user.bio && (
                <p className="mt-3 text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                  {user.bio}
                </p>
              )}

              {user.skills && user.skills.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {user.skills.map((skill) => (
                    <span
                      key={skill}
                      className="px-2 py-0.5 text-[11px] font-medium rounded-md border border-stone-200 dark:border-stone-700/80 text-stone-700 dark:text-stone-300"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              )}

              {/* Followers / Following / Posts */}
              <div className="mt-5 pt-4 border-t border-stone-200/80 dark:border-stone-800 grid grid-cols-3 gap-2 text-center">
                <Link
                  href="/connections?tab=followers"
                  className="rounded-lg py-1.5 px-1 hover:bg-stone-100 dark:hover:bg-stone-800/70 transition-colors group"
                >
                  <p className="text-lg font-semibold text-stone-950 dark:text-stone-50 group-hover:text-[#9a3412] dark:group-hover:text-[#ea8c55] tabular-nums transition-colors">
                    {profileCounts.followersCount.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Followers
                  </p>
                </Link>
                <Link
                  href="/connections?tab=following"
                  className="rounded-lg py-1.5 px-1 hover:bg-stone-100 dark:hover:bg-stone-800/70 transition-colors group"
                >
                  <p className="text-lg font-semibold text-stone-950 dark:text-stone-50 group-hover:text-[#9a3412] dark:group-hover:text-[#ea8c55] tabular-nums transition-colors">
                    {profileCounts.followingCount.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Following
                  </p>
                </Link>
                <div className="py-1.5 px-1">
                  <p className="text-lg font-semibold text-stone-950 dark:text-stone-50 tabular-nums">
                    {publishedPosts.length.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Posts
                  </p>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2">
                <Link
                  href={getUserProfilePath(user)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-stone-200/90 dark:border-stone-700/80 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800/70 transition-colors"
                >
                  <Eye className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                  <span>View Public Profile</span>
                </Link>
                <Link
                  href="/connections?tab=followers"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-stone-200/90 dark:border-stone-700/80 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800/70 transition-colors"
                >
                  <Users className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                  <span>View Followers &amp; Following</span>
                </Link>
              </div>

              {socialItems.length > 0 && (
                <div className="mt-4 pt-4 border-t border-stone-200/80 dark:border-stone-800 flex items-center gap-2 flex-wrap">
                  {socialItems.map(({ label, href, icon: Icon }) => (
                    <a
                      key={label}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={label}
                      title={label}
                      className="w-8 h-8 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:border-[#9a3412] dark:hover:border-[#ea8c55] hover:text-[#9a3412] dark:hover:text-[#ea8c55] inline-flex items-center justify-center transition-colors"
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </a>
                  ))}
                </div>
              )}

              <div className="mt-5 grid grid-cols-2 gap-2.5">
                <Link
                  href="/settings"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-stone-300/80 dark:border-stone-700 bg-transparent text-stone-800 dark:text-stone-100 hover:bg-stone-200/50 dark:hover:bg-stone-800/70 transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit Profile
                </Link>
                <button
                  type="button"
                  onClick={handleOpenComposer}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
                >
                  <PenLine className="w-3.5 h-3.5" />
                  Write Post
                </button>
              </div>
            </div>
          </div>
        </aside>

        {/* CENTER COLUMN: New Post Card + User's Posts / Active View */}
        <main className="flex-1 min-w-0 w-full space-y-5">
          {/* Mobile/Tablet Section Tabs (Desktop uses Right Menu List) */}
          <div
            role="tablist"
            aria-label="Profile sections"
            className="lg:hidden rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] px-2 py-1.5 flex items-center gap-1 overflow-x-auto shadow-2xs"
          >
            {(
              [
                { id: 'posts', label: `Posts (${publishedPosts.length})` },
                { id: 'reposts', label: `Reposts (${repostedPosts.length})` },
                { id: 'drafts', label: `Drafts (${draftPosts.length})` },
                { id: 'saved', label: `Saved (${savedPosts.length})` },
                { id: 'likes', label: `Likes (${likedPosts.length})` },
                { id: 'analytics', label: 'Analytics' },
                { id: 'activity', label: `Activity (${notifications.length})` },
              ] as const
            ).map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                    selected
                      ? 'bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                      : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Top Inline Toggle Share Post Box */}
          <div ref={composerRef} className="lg:!mt-0">
            <InlinePostComposer
              mode="feed"
              expandTrigger={composerExpandTrigger}
              editPost={editingPost}
              onCreated={(createdPost) => {
                setMyPosts((prev) => [createdPost, ...prev]);
              }}
              onUpdated={(updatedPost) => {
                setMyPosts((prev) =>
                  prev.map((p) => (p.id === updatedPost.id ? updatedPost : p))
                );
                setSavedPosts((prev) =>
                  prev.map((p) => (p.id === updatedPost.id ? updatedPost : p))
                );
                setLikedPosts((prev) =>
                  prev.map((p) => (p.id === updatedPost.id ? updatedPost : p))
                );
                setEditingPost(null);
              }}
              onCancelEdit={() => setEditingPost(null)}
            />
          </div>

          {/* TAB 1: Published Posts (FeedPostCard list matching Home Feed) */}
          {activeTab === 'posts' && (
            <div className="space-y-5">
              {loadingData ? (
                <div className="space-y-4">
                  {[1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-56 rounded-xl bg-white dark:bg-[#161922] border border-stone-200/80 dark:border-stone-800 animate-pulse"
                    />
                  ))}
                </div>
              ) : publishedPosts.length === 0 ? (
                <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] py-12 px-6 text-center shadow-2xs">
                  <h2 className="text-lg font-semibold text-stone-950 dark:text-stone-50 mb-2">
                    No published posts yet
                  </h2>
                  <p className="text-sm text-stone-500 dark:text-stone-400 mb-5">
                    Share your first post on blozee using the composer above.
                  </p>
                  <button
                    type="button"
                    onClick={handleOpenComposer}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
                  >
                    <PenLine className="w-4 h-4" />
                    Write Post
                  </button>
                </div>
              ) : (
                publishedPosts.map((post) => (
                  <FeedPostCard
                    key={post.id}
                    post={post}
                    viewerId={user.id}
                    busyLike={busyLikeId === post.id}
                    busySave={busySaveId === post.id}
                    onEdit={(p) => handleStartEdit(p)}
                    onDelete={(p) => setPostToDelete(p)}
                    onToggleLike={(p) => void handleToggleLikePost(p)}
                    onToggleSave={(p) => void handleToggleSavePost(p)}
                    onOpenRepost={(p) => setRepostTarget(p)}
                    onToggleFollow={() => {}}
                    onPollVoted={handlePollVoted}
                  />
                ))
              )}
            </div>
          )}

          {/* Non-Feed Tabs rendered cleanly in a crisp card */}
          {activeTab !== 'posts' && (
            <section className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-5 sm:p-6 shadow-2xs">

              {/* TAB: Reposts */}
              {activeTab === 'reposts' && (
                <div>
                  {repostedPosts.length === 0 ? (
                    <div className="py-10 text-center">
                      <Repeat2 className="w-8 h-8 text-stone-400 mx-auto mb-3" />
                      <h2 className="text-lg font-semibold text-stone-950 dark:text-stone-50 mb-2">
                        No reposts yet
                      </h2>
                      <p className="text-sm text-stone-500 dark:text-stone-400 mb-5">
                        Repost essays from other writers to feature them on your public profile.
                      </p>
                      <Link
                        href="/"
                        className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
                      >
                        Browse Feed
                      </Link>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {repostedPosts.map((post) => (
                        <article
                          key={post.id}
                          className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-[#101216]/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="flex items-center gap-4 min-w-0 flex-1">
                            {post.coverImage && (
                              <Link
                                href={`/post/${post.slug || post.id}`}
                                className="w-24 h-16 rounded-lg overflow-hidden border border-stone-200/80 dark:border-stone-800 shrink-0 hidden sm:block"
                              >
                                <SafeImage
                                  src={post.coverImage}
                                  alt={post.title}
                                  fallbackLabel={post.title}
                                  className="w-full h-full object-cover"
                                />
                              </Link>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400 mb-1">
                                <span className="inline-flex items-center gap-1 font-medium text-[#9a3412] dark:text-[#ea8c55]">
                                  <Repeat2 className="w-3.5 h-3.5" />
                                  Reposted
                                </span>
                                <span aria-hidden="true">·</span>
                                <Link
                                  href={getUserProfilePath({
                                    id: post.authorId,
                                    username: post.authorUsername,
                                  })}
                                  className="hover:text-[#9a3412] dark:hover:text-[#ea8c55] hover:underline"
                                >
                                  {post.authorName}
                                </Link>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">
                                  {post.readingTimeMinutes} min read
                                </span>
                              </div>
                              <Link
                                href={`/post/${post.slug || post.id}`}
                                className="font-display text-base sm:text-lg font-semibold text-stone-950 dark:text-stone-50 hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors block truncate"
                              >
                                {post.title}
                              </Link>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <Link
                              href={`/post/${post.slug || post.id}`}
                              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1e222d] text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
                            >
                              Read
                            </Link>
                            <button
                              type="button"
                              disabled={busyRepostId === post.id}
                              onClick={() => void handleRemoveRepost(post.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1e222d] text-stone-600 dark:text-stone-300 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-60"
                            >
                              {busyRepostId === post.id && (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              )}
                              <span>Remove</span>
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: Drafts */}
              {activeTab === 'drafts' && (
                <div>
                  {draftPosts.length === 0 ? (
                    <div className="py-10 text-center">
                      <FileEdit className="w-8 h-8 text-stone-400 mx-auto mb-3" />
                      <h2 className="text-lg font-semibold text-stone-950 dark:text-stone-50 mb-2">
                        No drafts saved
                      </h2>
                      <p className="text-sm text-stone-500 dark:text-stone-400 mb-5">
                        Save an unfinished essay as a draft anytime to continue later.
                      </p>
                      <button
                        type="button"
                        onClick={handleOpenComposer}
                        className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg border border-stone-200 dark:border-stone-700 text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-stone-800"
                      >
                        Start a Draft
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {draftPosts.map((draft) => (
                        <div
                          key={draft.id}
                          className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-[#101216]/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400 mb-1">
                              <span>Draft</span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                Updated{' '}
                                {new Date(draft.updatedAt).toLocaleDateString('en-US', {
                                  month: 'short',
                                  day: 'numeric',
                                })}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleStartEdit(draft)}
                              className="text-left font-display text-base sm:text-lg font-semibold text-stone-950 dark:text-stone-50 hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors block truncate w-full"
                            >
                              {draft.title}
                            </button>
                            {draft.excerpt && (
                              <p className="text-xs text-stone-500 dark:text-stone-400 line-clamp-1 mt-0.5">
                                {draft.excerpt}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStartEdit(draft)}
                              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
                            >
                              Continue Editing
                            </button>
                            <button
                              type="button"
                              onClick={() => setPostToDelete(draft)}
                              aria-label={`Delete draft ${draft.title}`}
                              className="p-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1e222d] text-stone-500 hover:text-red-600 dark:hover:text-red-400"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: Saved Posts */}
              {activeTab === 'saved' && (
                <div>
                  {savedPosts.length === 0 ? (
                    <div className="py-10 text-center">
                      <Bookmark className="w-8 h-8 text-stone-400 mx-auto mb-3" />
                      <h2 className="text-lg font-semibold text-stone-950 dark:text-stone-50 mb-2">
                        No saved posts yet
                      </h2>
                      <p className="text-sm text-stone-500 dark:text-stone-400 mb-5">
                        Click Save on any post in your feed to keep it bookmarked here.
                      </p>
                      <Link
                        href="/"
                        className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
                      >
                        Browse Feed
                      </Link>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {savedPosts.map((post) => (
                        <article
                          key={post.id}
                          className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-[#101216]/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="flex items-center gap-4 min-w-0 flex-1">
                            {post.coverImage && (
                              <Link
                                href={`/post/${post.slug || post.id}`}
                                className="w-24 h-16 rounded-lg overflow-hidden border border-stone-200/80 dark:border-stone-800 shrink-0 hidden sm:block"
                              >
                                <SafeImage
                                  src={post.coverImage}
                                  alt={post.title}
                                  fallbackLabel={post.title}
                                  className="w-full h-full object-cover"
                                />
                              </Link>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400 mb-1">
                                <span>{post.authorName}</span>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">
                                  {post.readingTimeMinutes} min read
                                </span>
                              </div>
                              <Link
                                href={`/post/${post.slug || post.id}`}
                                className="font-display text-base sm:text-lg font-semibold text-stone-950 dark:text-stone-50 hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors block truncate"
                              >
                                {post.title}
                              </Link>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <Link
                              href={`/post/${post.slug || post.id}`}
                              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1e222d] text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
                            >
                              Read
                            </Link>
                            <button
                              type="button"
                              disabled={busySaveId === post.id}
                              onClick={() => void handleUnsave(post.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1e222d] text-stone-600 dark:text-stone-300 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-60"
                            >
                              {busySaveId === post.id && (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              )}
                              <span>Remove</span>
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: Liked Posts */}
              {activeTab === 'likes' && (
                <div>
                  {likedPosts.length === 0 ? (
                    <div className="py-10 text-center">
                      <Heart className="w-8 h-8 text-stone-400 mx-auto mb-3" />
                      <h2 className="text-lg font-semibold text-stone-950 dark:text-stone-50 mb-2">
                        No liked posts yet
                      </h2>
                      <p className="text-sm text-stone-500 dark:text-stone-400 mb-5">
                        Posts you like across blozee are collected here for quick access.
                      </p>
                      <Link
                        href="/"
                        className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
                      >
                        Explore Posts
                      </Link>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {likedPosts.map((post) => (
                        <article
                          key={post.id}
                          className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-[#101216]/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="flex items-center gap-4 min-w-0 flex-1">
                            {post.coverImage && (
                              <Link
                                href={`/post/${post.slug || post.id}`}
                                className="w-24 h-16 rounded-lg overflow-hidden border border-stone-200/80 dark:border-stone-800 shrink-0 hidden sm:block"
                              >
                                <SafeImage
                                  src={post.coverImage}
                                  alt={post.title}
                                  fallbackLabel={post.title}
                                  className="w-full h-full object-cover"
                                />
                              </Link>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400 mb-1">
                                <span>{post.authorName}</span>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">
                                  {post.likesCount.toLocaleString()} likes
                                </span>
                              </div>
                              <Link
                                href={`/post/${post.slug || post.id}`}
                                className="font-display text-base sm:text-lg font-semibold text-stone-950 dark:text-stone-50 hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors block truncate"
                              >
                                {post.title}
                              </Link>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <Link
                              href={`/post/${post.slug || post.id}`}
                              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1e222d] text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
                            >
                              Read
                            </Link>
                            <button
                              type="button"
                              disabled={busyLikeId === post.id}
                              onClick={() => void handleUnlike(post.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1e222d] text-stone-600 dark:text-stone-300 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-60"
                            >
                              {busyLikeId === post.id && (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              )}
                              <span>Unlike</span>
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 5: Analytics Table */}
              {activeTab === 'analytics' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-[#101216]/70 p-4">
                      <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
                        <span>Views</span>
                        <Eye className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                      </div>
                      <p className="text-xl font-semibold text-stone-950 dark:text-stone-50 mt-1.5 tabular-nums">
                        {totalViews.toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-[#101216]/70 p-4">
                      <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
                        <span>Likes</span>
                        <Heart className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                      </div>
                      <p className="text-xl font-semibold text-stone-950 dark:text-stone-50 mt-1.5 tabular-nums">
                        {totalLikes.toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-[#101216]/70 p-4">
                      <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
                        <span>Comments</span>
                        <MessageSquare className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                      </div>
                      <p className="text-xl font-semibold text-stone-950 dark:text-stone-50 mt-1.5 tabular-nums">
                        {totalComments.toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-[#101216]/70 p-4">
                      <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
                        <span>Engage</span>
                        <BarChart3 className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                      </div>
                      <p className="text-xl font-semibold text-stone-950 dark:text-stone-50 mt-1.5 tabular-nums">
                        {engagementRate}%
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h2 className="text-base font-semibold text-stone-950 dark:text-stone-50">
                        Post Performance Breakdown
                      </h2>
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        Live views, likes, and comments across your posts
                      </p>
                    </div>
                    <Link
                      href="/analytics"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-stone-200 dark:border-stone-700 text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-stone-800"
                    >
                      Open Charts
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  {myPosts.length === 0 ? (
                    <p className="py-6 text-sm text-stone-500 dark:text-stone-400">
                      Publish an essay to start collecting engagement metrics.
                    </p>
                  ) : (
                    <div className="overflow-x-auto border border-stone-200/80 dark:border-stone-800 rounded-xl">
                      <table className="w-full text-sm text-left">
                        <thead className="text-xs text-stone-500 dark:text-stone-400 bg-stone-50 dark:bg-[#101216] border-b border-stone-200/80 dark:border-stone-800">
                          <tr>
                            <th className="py-3 px-4 font-medium">Post</th>
                            <th className="py-3 px-4 font-medium">Status</th>
                            <th className="py-3 px-4 font-medium text-right">Views</th>
                            <th className="py-3 px-4 font-medium text-right">Likes</th>
                            <th className="py-3 px-4 font-medium text-right">
                              Comments
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-200/80 dark:divide-stone-800">
                          {myPosts.map((post) => (
                            <tr
                              key={post.id}
                              className="hover:bg-stone-50/70 dark:hover:bg-stone-900/40"
                            >
                              <td className="py-3 px-4 max-w-xs">
                                {post.status === 'published' ? (
                                  <Link
                                    href={`/post/${post.slug || post.id}`}
                                    className="font-medium text-stone-950 dark:text-stone-100 hover:text-[#9a3412] dark:hover:text-[#ea8c55] truncate block"
                                  >
                                    {post.title}
                                  </Link>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleStartEdit(post)}
                                    className="text-left font-medium text-stone-950 dark:text-stone-100 hover:text-[#9a3412] dark:hover:text-[#ea8c55] truncate block w-full"
                                  >
                                    {post.title}
                                  </button>
                                )}
                              </td>
                              <td className="py-3 px-4 text-xs text-stone-600 dark:text-stone-400 capitalize">
                                {post.status}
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
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 6: Reader Activity */}
              {activeTab === 'activity' && (
                <div>
                  <div className="flex items-center justify-between gap-4 mb-4">
                    <div className="flex items-center gap-2">
                      <Bell className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" />
                      <h2 className="text-base font-semibold text-stone-950 dark:text-stone-50">
                        Recent Reader Activity
                      </h2>
                    </div>
                    <Link
                      href="/notifications"
                      className="text-xs font-medium text-[#9a3412] dark:text-[#ea8c55] hover:underline"
                    >
                      All Alerts &amp; Push Settings
                    </Link>
                  </div>

                  {notifications.length === 0 ? (
                    <p className="py-6 text-sm text-stone-500 dark:text-stone-400">
                      No likes or comments recorded yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-stone-200/80 dark:divide-stone-800 border border-stone-200/80 dark:border-stone-800 rounded-xl overflow-hidden">
                      {notifications.slice(0, 12).map((item) => (
                        <div
                          key={item.id}
                          className={`p-4 flex items-start justify-between gap-4 ${
                            !item.read
                              ? 'bg-[#9a3412]/[0.04] dark:bg-[#ea8c55]/[0.06]'
                              : ''
                          }`}
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            {item.type === 'like' ? (
                              <Heart className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55] shrink-0 mt-1" />
                            ) : item.type === 'comment' ? (
                              <MessageSquare className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55] shrink-0 mt-1" />
                            ) : item.type === 'repost' ? (
                              <Repeat2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-1" />
                            ) : (
                              <UserPlus className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-1" />
                            )}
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
                                      className="font-semibold text-[#9a3412] dark:text-[#ea8c55] hover:underline"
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
                                      className="font-semibold text-[#9a3412] dark:text-[#ea8c55] hover:underline"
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
                                      className="font-semibold text-[#9a3412] dark:text-[#ea8c55] hover:underline"
                                    >
                                      {item.postTitle}
                                    </Link>
                                  </>
                                ) : (
                                  <span>started following you</span>
                                )}
                              </p>
                              {item.excerpt && item.type === 'comment' && (
                                <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 line-clamp-1">
                                  “{item.excerpt}”
                                </p>
                              )}
                            </div>
                          </div>

                          <span className="text-xs text-stone-500 whitespace-nowrap shrink-0 tabular-nums">
                            {new Date(item.createdAt).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
        </main>

        {/* RIGHT STICKY MENU COLUMN: Menu List Users Need */}
        <aside className="hidden lg:block lg:w-64 xl:w-72 shrink-0 lg:sticky lg:top-20 space-y-5 bg-transparent">
          <div className="space-y-1">
            <p className="px-3.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Your Menu
            </p>
            {(
              [
                { id: 'posts', label: 'Posts', count: publishedPosts.length, icon: FileText },
                { id: 'reposts', label: 'Reposts', count: repostedPosts.length, icon: Repeat2 },
                { id: 'drafts', label: 'Drafts', count: draftPosts.length, icon: FileEdit },
                { id: 'saved', label: 'Saved Posts', count: savedPosts.length, icon: Bookmark },
                { id: 'likes', label: 'Liked Posts', count: likedPosts.length, icon: Heart },
                { id: 'analytics', label: 'Analytics', count: null, icon: BarChart3 },
                { id: 'activity', label: 'Activity', count: notifications.length, icon: Bell },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const selected = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                    selected
                      ? 'bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                      : 'text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.count !== null && (
                    <span className="text-xs font-medium opacity-75 tabular-nums">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="pt-4 border-t border-stone-200/80 dark:border-stone-800/80 space-y-1">
            <p className="px-3.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Account &amp; Tools
            </p>
            <button
              type="button"
              onClick={handleOpenComposer}
              className="w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70 transition-colors text-left"
            >
              <PenLine className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55] shrink-0" />
              <span>Write Post</span>
            </button>
            <Link
              href="/connections?tab=followers"
              className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70 transition-colors"
            >
              <Users className="w-4 h-4 shrink-0" />
              <span>Followers &amp; Following</span>
            </Link>
            <Link
              href="/analytics"
              className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70 transition-colors"
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span>Full Analytics</span>
            </Link>
            <Link
              href="/notifications"
              className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70 transition-colors"
            >
              <Bell className="w-4 h-4 shrink-0" />
              <span>Notifications</span>
            </Link>
            <Link
              href="/settings"
              className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70 transition-colors"
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span>Settings</span>
            </Link>
            <Link
              href={getUserProfilePath(user)}
              className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70 transition-colors"
            >
              <Eye className="w-4 h-4 shrink-0" />
              <span>Public Profile</span>
            </Link>
            {user.isAdmin && (
              <Link
                href="/admin"
                className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-semibold text-[#9a3412] dark:text-[#ea8c55] hover:bg-[#9a3412]/10 dark:hover:bg-[#ea8c55]/15 transition-colors"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Admin Panel</span>
              </Link>
            )}
          </div>
        </aside>
      </div>

      <RepostModal
        open={Boolean(repostTarget)}
        post={repostTarget}
        onClose={() => setRepostTarget(null)}
        onSuccess={({ reposted, repostsCount, rootPostId }) => {
          setMyPosts((prev) =>
            prev.map((item) =>
              item.id === rootPostId
                ? { ...item, repostedByMe: reposted, repostsCount }
                : item
            )
          );
          if (reposted) {
            void loadProfileData();
          }
        }}
      />

      <ConfirmDeleteModal
        open={Boolean(postToDelete)}
        title="Delete this post?"
        description={
          postToDelete
            ? `"${postToDelete.title}" will be permanently deleted along with all comments, likes, and analytics.`
            : undefined
        }
        loading={deleting}
        onCancel={() => setPostToDelete(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
          <div className="flex flex-col lg:flex-row gap-6">
            <div className="w-full lg:w-64 xl:w-72 h-96 rounded-xl bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-800 animate-pulse" />
            <div className="flex-1 h-96 rounded-xl bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-800 animate-pulse" />
            <div className="hidden lg:block lg:w-64 xl:w-72 h-80 rounded-xl bg-stone-200/50 dark:bg-stone-800/40 animate-pulse" />
          </div>
        </div>
      }
    >
      <ProfileContent />
    </Suspense>
  );
}
