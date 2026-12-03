'use client';

import {
  Briefcase,
  CheckCircle2,
  Compass,
  Eye,
  FileEdit,
  FileText,
  Github,
  Globe,
  GraduationCap,
  Layers,
  Linkedin,
  Pencil,
  PenLine,
  Repeat2,
  ShoppingBag,
  Trash2,
  Twitter,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import ConfirmDeleteModal from '@/components/ConfirmDeleteModal';
import EditPostDialog from '@/components/EditPostDialog';
import FeedPostCard from '@/components/FeedPostCard';
import InlinePostComposer from '@/components/InlinePostComposer';
import LeftNavSidebar from '@/components/LeftNavSidebar';
import RepostModal from '@/components/RepostModal';
import SafeImage from '@/components/SafeImage';
import { GENERATED_ASSETS } from '@/lib/constants';
import { getUserProfilePath, normalizePostType } from '@/lib/sanitize';
import type { AuthorPublicProfile, BlogPost, PollVoteSummary } from '@/lib/types';

type ProfileFilterTab =
  | 'all'
  | 'feed'
  | 'job'
  | 'course'
  | 'product'
  | 'article'
  | 'reposts'
  | 'drafts';

function isValidFilterTab(value: string | null): value is ProfileFilterTab {
  return (
    value === 'all' ||
    value === 'feed' ||
    value === 'job' ||
    value === 'course' ||
    value === 'product' ||
    value === 'article' ||
    value === 'reposts' ||
    value === 'drafts'
  );
}

function ProfileContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, authLoading, apiFetch, resolveMediaUrl } = useApp();

  const rawUrlTab = searchParams.get('tab');
  const mappedUrlTab = rawUrlTab === 'posts' ? 'all' : rawUrlTab;
  const [activeTab, setActiveTab] = useState<ProfileFilterTab>(
    isValidFilterTab(mappedUrlTab) ? mappedUrlTab : 'all'
  );

  const [myPosts, setMyPosts] = useState<BlogPost[]>([]);
  const [repostedPosts, setRepostedPosts] = useState<BlogPost[]>([]);
  const [profileCounts, setProfileCounts] = useState<{
    followersCount: number;
    followingCount: number;
  }>({ followersCount: 0, followingCount: 0 });

  const [loadingData, setLoadingData] = useState(true);
  const [postToDelete, setPostToDelete] = useState<BlogPost | null>(null);
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null);
  const [composerExpandTrigger, setComposerExpandTrigger] = useState(
    searchParams.get('compose') === '1' ? 1 : 0
  );
  const composerRef = useRef<HTMLDivElement>(null);

  const [deleting, setDeleting] = useState(false);
  const [busySaveId, setBusySaveId] = useState<number | null>(null);
  const [busyLikeId, setBusyLikeId] = useState<number | null>(null);
  const [repostTarget, setRepostTarget] = useState<BlogPost | null>(null);

  useEffect(() => {
    if (isValidFilterTab(mappedUrlTab)) {
      setActiveTab(mappedUrlTab);
    }
  }, [mappedUrlTab]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/auth?mode=login');
    }
  }, [authLoading, router, user]);

  const loadProfileData = useCallback(async () => {
    if (!user) return;
    setLoadingData(true);
    try {
      const [mineRes, repostRes, profileRes] = await Promise.all([
        apiFetch('/api/posts?mine=1'),
        apiFetch('/api/posts?reposted=1'),
        apiFetch(`/api/users/${user.id}/follow`),
      ]);

      if (mineRes.ok) {
        const mineJson = (await mineRes.json().catch(() => ({}))) as { posts?: BlogPost[] };
        setMyPosts(mineJson.posts || []);
      }
      if (repostRes.ok) {
        const repostJson = (await repostRes.json().catch(() => ({}))) as { posts?: BlogPost[] };
        setRepostedPosts(repostJson.posts || []);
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

  const handleOpenComposer = () => {
    setComposerExpandTrigger((n) => n + 1);
    composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleConfirmDelete = async () => {
    if (!postToDelete) return;
    setDeleting(true);
    try {
      const res = await apiFetch(`/api/posts/${postToDelete.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setMyPosts((prev) => prev.filter((p) => p.id !== postToDelete.id));
        setRepostedPosts((prev) => prev.filter((p) => p.id !== postToDelete.id));
        setPostToDelete(null);
        void loadProfileData();
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleToggleLikePost = async (post: BlogPost) => {
    if (busyLikeId === post.id) return;
    setBusyLikeId(post.id);
    try {
      const res = await apiFetch(`/api/posts/${post.id}/like`, { method: 'POST' });
      if (res.ok) {
        const data = (await res.json()) as { liked: boolean; likesCount: number };
        const patch = (list: BlogPost[]) =>
          list.map((item) =>
            item.id === post.id
              ? { ...item, likedByMe: data.liked, likesCount: data.likesCount }
              : item
          );
        setMyPosts(patch);
        setRepostedPosts(patch);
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
        const patch = (list: BlogPost[]) =>
          list.map((item) =>
            item.id === post.id ? { ...item, savedByMe: data.saved } : item
          );
        setMyPosts(patch);
        setRepostedPosts(patch);
      }
    } finally {
      setBusySaveId(null);
    }
  };

  const handlePollVoted = (targetId: number, nextSummary: PollVoteSummary) => {
    const patch = (list: BlogPost[]) =>
      list.map((item) => {
        if (item.id === targetId) return { ...item, pollResults: nextSummary };
        if (item.repostedPost && item.repostedPost.id === targetId) {
          return {
            ...item,
            repostedPost: { ...item.repostedPost, pollResults: nextSummary },
          };
        }
        return item;
      });
    setMyPosts(patch);
    setRepostedPosts(patch);
  };

  if (authLoading || !user) {
    return (
      <div className="max-w-7xl mx-auto px-0 sm:px-6 py-0 sm:py-6">
        <div className="flex flex-col lg:flex-row items-start gap-6">
          <LeftNavSidebar />
          <div className="flex-1 min-w-0 w-full space-y-5">
            <div className="h-56 rounded-none sm:rounded-xl bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-800 animate-pulse" />
            <div className="h-80 rounded-none sm:rounded-xl bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-800 animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  const publishedPosts = myPosts.filter((p) => p.status === 'published');
  const draftPosts = myPosts.filter((p) => p.status === 'draft');

  const feedPosts = publishedPosts.filter(
    (p) => normalizePostType(p.type, p.templateType) === 'feed'
  );
  const jobPosts = publishedPosts.filter(
    (p) => normalizePostType(p.type, p.templateType) === 'job'
  );
  const coursePosts = publishedPosts.filter(
    (p) => normalizePostType(p.type, p.templateType) === 'course'
  );
  const productPosts = publishedPosts.filter(
    (p) => normalizePostType(p.type, p.templateType) === 'product'
  );
  const articlePosts = publishedPosts.filter(
    (p) => normalizePostType(p.type, p.templateType) === 'article'
  );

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

  const filterMenuItems: Array<{
    id: ProfileFilterTab;
    label: string;
    count: number;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }> = [
    { id: 'all', label: 'All Posts', count: publishedPosts.length, icon: Layers },
    { id: 'feed', label: 'Feed', count: feedPosts.length, icon: Compass },
    { id: 'job', label: 'Jobs', count: jobPosts.length, icon: Briefcase },
    { id: 'course', label: 'Courses', count: coursePosts.length, icon: GraduationCap },
    { id: 'product', label: 'Market', count: productPosts.length, icon: ShoppingBag },
    ...(articlePosts.length > 0
      ? [{ id: 'article' as const, label: 'Articles', count: articlePosts.length, icon: FileText }]
      : []),
    { id: 'reposts', label: 'Reposts', count: repostedPosts.length, icon: Repeat2 },
    { id: 'drafts', label: 'Drafts', count: draftPosts.length, icon: FileEdit },
  ];

  const activePosts: BlogPost[] =
    activeTab === 'feed'
      ? feedPosts
      : activeTab === 'job'
        ? jobPosts
        : activeTab === 'course'
          ? coursePosts
          : activeTab === 'product'
            ? productPosts
            : activeTab === 'article'
              ? articlePosts
              : activeTab === 'reposts'
                ? repostedPosts
                : activeTab === 'drafts'
                  ? draftPosts
                  : publishedPosts;

  const composerInitialTemplate =
    activeTab === 'job'
      ? 'jobs'
      : activeTab === 'product'
        ? 'product'
        : 'post';

  return (
    <div className="max-w-7xl mx-auto px-0 sm:px-6 py-0 sm:py-6">
      <div className="flex flex-col lg:flex-row items-start gap-6">
        {/* LEFT COLUMN: Same Left Sidebar as Home */}
        <LeftNavSidebar />

        {/* RIGHT OF LEFT SIDEBAR: Top Full-Width User Banner Card + Bottom 2 Columns */}
        <div className="flex-1 min-w-0 w-full space-y-5">
          {/* TOP USER BANNER CARD (spanning Center + Right) */}
          <section className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] overflow-hidden shadow-2xs">
            <div className="h-32 sm:h-40 w-full bg-stone-200/50 dark:bg-stone-800/50 overflow-hidden">
              <SafeImage
                key={user.bannerUrl || 'default-profile-banner'}
                src={resolveMediaUrl(user.bannerUrl || GENERATED_ASSETS.defaultBanner)}
                alt={user.displayName}
                fallbackLabel={user.displayName}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="px-5 pb-5">
              <div className="flex flex-wrap items-end justify-between gap-4 -mt-10 sm:-mt-12 mb-3">
                <div className="relative z-10">
                  {user.photoUrl ? (
                    <img
                      src={resolveMediaUrl(user.photoUrl)}
                      alt={user.displayName}
                      referrerPolicy="no-referrer"
                      className="w-20 h-20 sm:w-24 sm:h-24 rounded-full object-cover border-4 border-white dark:border-[#161922] bg-white dark:bg-[#161922] shadow-sm"
                    />
                  ) : (
                    <span className="w-20 h-20 sm:w-24 sm:h-24 rounded-full border-4 border-white dark:border-[#161922] bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-2xl font-semibold inline-flex items-center justify-center shadow-sm">
                      {initials}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <Link
                    href={getUserProfilePath(user)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-stone-300/80 dark:border-stone-700 bg-white dark:bg-[#161922] text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-stone-800/70 transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                    <span>Public Profile</span>
                  </Link>
                  <Link
                    href="/settings"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit Profile</span>
                  </Link>
                </div>
              </div>

              <div className="space-y-2">
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h1 className="font-display text-xl sm:text-2xl font-bold text-stone-950 dark:text-stone-50">
                      {user.displayName}
                    </h1>
                    {user.emailVerified && (
                      <CheckCircle2 className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55] shrink-0" />
                    )}
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    {user.username ? `@${user.username} · ` : ''}
                    {user.email}
                  </p>
                </div>

                {user.bio && (
                  <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed max-w-2xl">
                    {user.bio}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-stone-600 dark:text-stone-300">
                  <Link
                    href="/followers"
                    className="hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors tabular-nums"
                  >
                    <span className="font-bold text-stone-950 dark:text-stone-50">
                      {profileCounts.followersCount}
                    </span>{' '}
                    Followers
                  </Link>
                  <Link
                    href="/following"
                    className="hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors tabular-nums"
                  >
                    <span className="font-bold text-stone-950 dark:text-stone-50">
                      {profileCounts.followingCount}
                    </span>{' '}
                    Following
                  </Link>
                  <span className="tabular-nums">
                    <span className="font-bold text-stone-950 dark:text-stone-50">
                      {publishedPosts.length}
                    </span>{' '}
                    Posts
                  </span>

                  {socialItems.map((item) => {
                    const SocialIcon = item.icon;
                    return (
                      <a
                        key={item.label}
                        href={item.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-stone-500 dark:text-stone-400 hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors"
                      >
                        <SocialIcon className="w-3.5 h-3.5" />
                        <span>{item.label}</span>
                      </a>
                    );
                  })}
                </div>

                {user.skills && user.skills.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {user.skills.map((skill) => (
                      <span
                        key={skill}
                        className="px-2.5 py-0.5 text-[11px] font-medium rounded-md border border-stone-200 dark:border-stone-700/80 bg-stone-50 dark:bg-[#0d0f14]/60 text-stone-700 dark:text-stone-300"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* BOTTOM 2 COLUMNS: Left Filtered User Posts + Right Filter Menu */}
          <div className="flex flex-col lg:flex-row items-start gap-6">
            {/* Bottom-Left: Composer + Filtered User Content */}
            <main className="flex-1 min-w-0 w-full order-2 lg:order-1 space-y-0 sm:space-y-4">
              {activeTab !== 'reposts' && activeTab !== 'drafts' && (
                <div ref={composerRef}>
                  <InlinePostComposer
                    key={`profile-composer-${composerInitialTemplate}`}
                    mode="feed"
                    initialTemplate={composerInitialTemplate}
                    expandTrigger={composerExpandTrigger}
                    onCreated={(createdPost) => {
                      setMyPosts((prev) => [createdPost, ...prev]);
                    }}
                  />
                </div>
              )}

              {loadingData ? (
                <div className="space-y-0 sm:space-y-4">
                  {[1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-56 rounded-none sm:rounded-xl bg-white dark:bg-[#161922] border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 animate-pulse"
                    />
                  ))}
                </div>
              ) : activeTab === 'drafts' ? (
                draftPosts.length === 0 ? (
                  <div className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] py-12 px-6 text-center shadow-2xs space-y-3">
                    <FileEdit className="w-8 h-8 text-stone-400 mx-auto" />
                    <h2 className="text-base font-semibold text-stone-950 dark:text-stone-50">
                      No drafts saved
                    </h2>
                    <p className="text-sm text-stone-500 dark:text-stone-400">
                      Save an unfinished post as a draft anytime to continue later.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-0 sm:space-y-3">
                    {draftPosts.map((draft) => (
                      <div
                        key={draft.id}
                        className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs"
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
                            onClick={() => setEditingPost(draft)}
                            className="text-left font-display text-base sm:text-lg font-semibold text-stone-950 dark:text-stone-50 hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors block truncate w-full"
                          >
                            {draft.title || 'Untitled draft'}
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
                            onClick={() => setEditingPost(draft)}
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
                )
              ) : activePosts.length === 0 ? (
                <div className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] py-12 px-6 text-center shadow-2xs space-y-3">
                  <h2 className="text-base font-semibold text-stone-950 dark:text-stone-50">
                    No {activeTab === 'all' ? 'posts' : activeTab === 'job' ? 'jobs' : activeTab === 'course' ? 'courses' : activeTab === 'product' ? 'products' : activeTab === 'reposts' ? 'reposts' : activeTab} yet
                  </h2>
                  <p className="text-sm text-stone-500 dark:text-stone-400">
                    {activeTab === 'reposts'
                      ? 'Reposts you share to your feed will appear here.'
                      : 'Create a new post above to share with your audience.'}
                  </p>
                  {activeTab !== 'reposts' && (
                    <button
                      type="button"
                      onClick={handleOpenComposer}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
                    >
                      <PenLine className="w-3.5 h-3.5" />
                      <span>Create Post</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-0 sm:space-y-4">
                  {activePosts.map((post) => (
                    <FeedPostCard
                      key={post.id}
                      post={post}
                      viewerId={user.id}
                      busyLike={busyLikeId === post.id}
                      busySave={busySaveId === post.id}
                      onEdit={
                        post.authorId === user.id ? (p) => setEditingPost(p) : undefined
                      }
                      onDelete={
                        post.authorId === user.id ? (p) => setPostToDelete(p) : undefined
                      }
                      onToggleLike={(p) => void handleToggleLikePost(p)}
                      onToggleSave={(p) => void handleToggleSavePost(p)}
                      onOpenRepost={(p) => setRepostTarget(p)}
                      onToggleFollow={() => {}}
                      onPollVoted={handlePollVoted}
                    />
                  ))}
                </div>
              )}
            </main>

            {/* Bottom-Right Sticky Content Filter Menu */}
            <aside className="w-full lg:w-64 xl:w-72 shrink-0 order-1 lg:order-2 lg:sticky lg:top-20">
              {/* Mobile horizontal pills */}
              <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto px-3 sm:px-0 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {filterMenuItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-colors ${
                        active
                          ? 'border-[#9a3412] dark:border-[#ea8c55] bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                          : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] text-stone-600 dark:text-stone-300'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={2.25} />
                      <span>{item.label}</span>
                      <span className="opacity-75 tabular-nums">{item.count}</span>
                    </button>
                  );
                })}
              </div>

              {/* Desktop Filter Menu Card */}
              <div className="hidden lg:block rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-3 shadow-2xs space-y-1">
                <p className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Profile Content
                </p>
                {filterMenuItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                        active
                          ? 'bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                          : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100/80 dark:hover:bg-stone-800/70'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" strokeWidth={2.25} />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="text-xs font-medium opacity-75 tabular-nums">
                        {item.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </aside>
          </div>
        </div>
      </div>

      <RepostModal
        open={Boolean(repostTarget)}
        post={repostTarget}
        onClose={() => setRepostTarget(null)}
        onSuccess={({ reposted, repostsCount, rootPostId }) => {
          const patch = (list: BlogPost[]) =>
            list.map((item) =>
              item.id === rootPostId
                ? { ...item, repostedByMe: reposted, repostsCount }
                : item
            );
          setMyPosts(patch);
          setRepostedPosts(patch);
          void loadProfileData();
        }}
      />

      <EditPostDialog
        post={editingPost}
        onClose={() => setEditingPost(null)}
        onUpdated={(updated) => {
          setMyPosts((prev) =>
            prev.map((p) => (p.id === updated.id ? updated : p))
          );
          setRepostedPosts((prev) =>
            prev.map((p) => (p.id === updated.id ? updated : p))
          );
          setEditingPost(null);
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
        <div className="max-w-7xl mx-auto px-0 sm:px-6 py-0 sm:py-6">
          <div className="flex flex-col lg:flex-row items-start gap-6">
            <LeftNavSidebar />
            <div className="flex-1 min-w-0 w-full space-y-5">
              <div className="h-56 rounded-none sm:rounded-xl bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-800 animate-pulse" />
              <div className="h-80 rounded-none sm:rounded-xl bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-800 animate-pulse" />
            </div>
          </div>
        </div>
      }
    >
      <ProfileContent />
    </Suspense>
  );
}
