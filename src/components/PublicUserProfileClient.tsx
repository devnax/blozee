'use client';

import {
  ArrowLeft,
  BarChart3,
  Bell,
  Bookmark,
  Calendar,
  Check,
  CheckCircle2,
  Compass,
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
  Twitter,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import FeedPostCard from '@/components/FeedPostCard';
import EditPostDialog from '@/components/EditPostDialog';
import InlinePostComposer from '@/components/InlinePostComposer';
import RepostModal from '@/components/RepostModal';
import SafeImage from '@/components/SafeImage';
import { GENERATED_ASSETS } from '@/lib/constants';
import { formatRelativeTime, getUserProfilePath } from '@/lib/sanitize';
import type {
  BlogPost,
  FollowConnectionUser,
  PollVoteSummary,
  UserPublicProfileBundle,
} from '@/lib/types';

type PublicTab = 'posts' | 'reposts' | 'followers' | 'following';

function getInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'B'
  );
}

export default function PublicUserProfileClient({
  initialBundle,
}: {
  initialBundle: UserPublicProfileBundle;
}) {
  const router = useRouter();
  const { user, apiFetch, resolveMediaUrl } = useApp();

  const [profile, setProfile] = useState(initialBundle.profile);
  const [posts, setPosts] = useState<BlogPost[]>(initialBundle.posts);
  const [reposts, setReposts] = useState<BlogPost[]>(initialBundle.reposts ?? []);
  const [followers, setFollowers] = useState<FollowConnectionUser[]>(
    initialBundle.followers
  );
  const [following, setFollowing] = useState<FollowConnectionUser[]>(
    initialBundle.following
  );

  const [activeTab, setActiveTab] = useState<PublicTab>('posts');
  const [activeTag, setActiveTag] = useState('');
  const [busyFollowMain, setBusyFollowMain] = useState(false);
  const [busyPersonId, setBusyPersonId] = useState<number | null>(null);
  const [busyLikeId, setBusyLikeId] = useState<number | null>(null);
  const [busySaveId, setBusySaveId] = useState<number | null>(null);
  const [repostTarget, setRepostTarget] = useState<BlogPost | null>(null);
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null);

  const isOwnProfile = Boolean(user && user.id === profile.id);

  const filteredPosts = useMemo(() => {
    const tag = activeTag.trim().toLowerCase();
    if (!tag) return posts;
    return posts.filter((item) =>
      item.tags.some((t) => t.toLowerCase() === tag)
    );
  }, [activeTag, posts]);

  const handleToggleFollowMain = async () => {
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    if (isOwnProfile || busyFollowMain) return;
    setBusyFollowMain(true);
    try {
      const res = await apiFetch(`/api/users/${profile.id}/follow`, {
        method: 'POST',
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        following: boolean;
        followersCount: number;
      };
      setProfile((prev) => ({
        ...prev,
        followedByMe: data.following,
        followersCount: data.followersCount,
      }));
      // Also reflect current user in the followers list immediately
      if (data.following) {
        setFollowers((prev) => {
          if (prev.some((f) => f.id === user.id)) return prev;
          return [
            {
              id: user.id,
              username: user.username,
              displayName: user.displayName,
              photoUrl: user.photoUrl,
              bio: user.bio,
              emailVerified: user.emailVerified,
              followersCount: user.followersCount ?? 0,
              followingCount: user.followingCount ?? 0,
              postsCount: 0,
              followedByMe: false,
              followsViewerBack: profile.followsViewerBack ?? false,
              followedAt: new Date().toISOString(),
              latestPostSlug: null,
              latestPostTitle: null,
            },
            ...prev,
          ];
        });
      } else {
        setFollowers((prev) => prev.filter((f) => f.id !== user.id));
      }
    } finally {
      setBusyFollowMain(false);
    }
  };

  const handleToggleFollowPerson = async (personId: number) => {
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    if (personId === user.id || busyPersonId === personId) return;
    setBusyPersonId(personId);
    try {
      const res = await apiFetch(`/api/users/${personId}/follow`, {
        method: 'POST',
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        following: boolean;
        followersCount: number;
      };
      const updateList = (list: FollowConnectionUser[]) =>
        list.map((p) =>
          p.id === personId
            ? { ...p, followedByMe: data.following, followersCount: data.followersCount }
            : p
        );
      setFollowers((prev) => updateList(prev));
      setFollowing((prev) => updateList(prev));
    } finally {
      setBusyPersonId(null);
    }
  };

  const handleToggleLike = async (post: BlogPost) => {
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    if (busyLikeId === post.id) return;
    setBusyLikeId(post.id);
    try {
      const res = await apiFetch(`/api/posts/${post.id}/like`, { method: 'POST' });
      if (!res.ok) return;
      const data = (await res.json()) as { liked: boolean; likesCount: number };
      const applyLike = (list: BlogPost[]) =>
        list.map((item) =>
          item.id === post.id
            ? { ...item, likedByMe: data.liked, likesCount: data.likesCount }
            : item
        );
      setPosts((prev) => applyLike(prev));
      setReposts((prev) => applyLike(prev));
      if (post.authorId === profile.id) {
        setProfile((prev) => ({
          ...prev,
          totalLikes: Math.max(
            0,
            (prev.totalLikes ?? 0) + (data.liked ? 1 : -1)
          ),
        }));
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
    if (busySaveId === post.id) return;
    setBusySaveId(post.id);
    try {
      const res = await apiFetch(`/api/posts/${post.id}/save`, { method: 'POST' });
      if (!res.ok) return;
      const data = (await res.json()) as { saved: boolean };
      const applySave = (list: BlogPost[]) =>
        list.map((item) =>
          item.id === post.id ? { ...item, savedByMe: data.saved } : item
        );
      setPosts((prev) => applySave(prev));
      setReposts((prev) => applySave(prev));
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

  const handlePollVoted = (targetId: number, nextSummary: PollVoteSummary) => {
    const applyPoll = (list: BlogPost[]) =>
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
    setPosts((prev) => applyPoll(prev));
    setReposts((prev) => applyPoll(prev));
  };

  const socialItems = [
    { label: 'Website', href: profile.websiteUrl, icon: Globe },
    { label: 'X / Twitter', href: profile.twitterUrl, icon: Twitter },
    { label: 'GitHub', href: profile.githubUrl, icon: Github },
    { label: 'LinkedIn', href: profile.linkedinUrl, icon: Linkedin },
  ].filter((item) => Boolean(item.href));

  const joinedLabel = profile.createdAt
    ? new Date(profile.createdAt).toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric',
      })
    : null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      <div className="flex flex-col lg:flex-row items-start gap-6">
        {/* LEFT STICKY PROFILE COLUMN */}
        <aside className="w-full lg:w-64 xl:w-72 shrink-0 lg:sticky lg:top-20 space-y-4">
          <div className="rounded-xl bg-transparent overflow-hidden">
            <div className="relative h-32 w-full rounded-xl bg-stone-200/40 dark:bg-stone-800/40 overflow-hidden">
              <SafeImage
                src={
                  profile.bannerUrl ||
                  resolveMediaUrl(GENERATED_ASSETS.defaultBanner)
                }
                alt={`${profile.displayName} banner`}
                fallbackLabel={profile.displayName}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="px-5 pb-5">
              <div className="-mt-11 mb-3 flex items-end justify-between gap-3 relative z-10">
                {profile.photoUrl ? (
                  <img
                    src={resolveMediaUrl(profile.photoUrl)}
                    alt={profile.displayName}
                    referrerPolicy="no-referrer"
                    className="w-24 h-24 rounded-full object-cover border-4 border-[#f0f2f5] dark:border-[#0d0f14] shadow-sm bg-[#f0f2f5] dark:bg-[#0d0f14]"
                  />
                ) : (
                  <span className="w-24 h-24 rounded-full border-4 border-[#f0f2f5] dark:border-[#0d0f14] bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-2xl font-semibold inline-flex items-center justify-center shadow-sm">
                    {getInitials(profile.displayName)}
                  </span>
                )}

                {isOwnProfile ? (
                  <Link
                    href="/settings"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-stone-300/80 dark:border-stone-700 bg-transparent text-stone-800 dark:text-stone-100 hover:bg-stone-200/50 dark:hover:bg-stone-800/70 transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit Profile</span>
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled={busyFollowMain}
                    onClick={() => void handleToggleFollowMain()}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors disabled:opacity-70 ${
                      profile.followedByMe
                        ? 'border border-stone-200 dark:border-stone-700 bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-100 hover:bg-stone-200 dark:hover:bg-stone-700'
                        : 'bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950'
                    }`}
                  >
                    {busyFollowMain ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{profile.followedByMe ? 'Following' : 'Follow'}</span>
                      </>
                    ) : profile.followedByMe ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Following</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>
                          {profile.followsViewerBack ? 'Follow Back' : 'Follow'}
                        </span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-semibold text-stone-950 dark:text-stone-50">
                  {profile.displayName}
                </h1>
                {profile.emailVerified && (
                  <span
                    title="Verified author"
                    className="inline-flex items-center text-[#9a3412] dark:text-[#ea8c55]"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                  </span>
                )}
                {profile.followsViewerBack && !isOwnProfile && (
                  <span className="px-2 py-0.5 text-[11px] font-medium rounded-md bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                    Follows you
                  </span>
                )}
              </div>

              {profile.username && (
                <p className="text-xs font-medium text-stone-500 dark:text-stone-400 mt-0.5">
                  @{profile.username}
                </p>
              )}

              {joinedLabel && (
                <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Joined {joinedLabel}</span>
                </p>
              )}

              {profile.bio ? (
                <p className="mt-3 text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                  {profile.bio}
                </p>
              ) : (
                <p className="mt-3 text-xs text-stone-400 dark:text-stone-500 italic">
                  Independent writer on blozee.
                </p>
              )}

              {profile.skills && profile.skills.length > 0 && (
                <div className="mt-4 pt-3 border-t border-stone-200/80 dark:border-stone-800">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 mb-2">
                    Skills
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {profile.skills.map((skill) => (
                      <span
                        key={skill}
                        className="px-2 py-0.5 text-[11px] font-medium rounded-md border border-stone-200 dark:border-stone-700/80 text-stone-700 dark:text-stone-300"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Followers / Following / Posts */}
              <div className="mt-5 pt-4 border-t border-stone-200/80 dark:border-stone-800 grid grid-cols-3 gap-2 text-center">
                <button
                  type="button"
                  onClick={() => setActiveTab('followers')}
                  className="rounded-lg py-1.5 px-1 hover:bg-stone-100 dark:hover:bg-stone-800/70 transition-colors group"
                >
                  <p className="text-lg font-semibold text-stone-950 dark:text-stone-50 group-hover:text-[#9a3412] dark:group-hover:text-[#ea8c55] tabular-nums transition-colors">
                    {profile.followersCount.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Followers
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('following')}
                  className="rounded-lg py-1.5 px-1 hover:bg-stone-100 dark:hover:bg-stone-800/70 transition-colors group"
                >
                  <p className="text-lg font-semibold text-stone-950 dark:text-stone-50 group-hover:text-[#9a3412] dark:group-hover:text-[#ea8c55] tabular-nums transition-colors">
                    {profile.followingCount.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Following
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('posts')}
                  className="rounded-lg py-1.5 px-1 hover:bg-stone-100 dark:hover:bg-stone-800/70 transition-colors group"
                >
                  <p className="text-lg font-semibold text-stone-950 dark:text-stone-50 group-hover:text-[#9a3412] dark:group-hover:text-[#ea8c55] tabular-nums transition-colors">
                    {posts.length.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Posts
                  </p>
                </button>
              </div>

              {/* Readership Reach Summary */}
              <div className="mt-3 pt-3 border-t border-stone-200/80 dark:border-stone-800 flex items-center justify-around text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Eye className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                  {(profile.totalViews ?? 0).toLocaleString()} views
                </span>
                <span className="inline-flex items-center gap-1">
                  <Heart className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                  {(profile.totalLikes ?? 0).toLocaleString()} likes
                </span>
                <span className="inline-flex items-center gap-1">
                  <MessageSquare className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                  {(profile.totalComments ?? 0).toLocaleString()}
                </span>
              </div>

              <Link
                href={`/connections?userId=${profile.id}&tab=followers`}
                className="mt-4 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-stone-200/90 dark:border-stone-700/80 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800/70 transition-colors"
              >
                <Users className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                <span>Explore Full Network</span>
              </Link>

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

              {isOwnProfile && (
                <div className="mt-4 pt-4 border-t border-stone-200/80 dark:border-stone-800">
                  <Link
                    href="/profile?compose=1"
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
                  >
                    <PenLine className="w-3.5 h-3.5" />
                    <span>Write New Post</span>
                  </Link>
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* CENTER COLUMN: New Post Card + User's Posts / Active View */}
        <main className="flex-1 min-w-0 w-full space-y-5">
          {/* Mobile/Tablet Section Tabs (Desktop uses Right Sidebar Menu) */}
          <div
            role="tablist"
            aria-label="User profile tabs"
            className="lg:hidden rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] px-2 py-1.5 flex items-center gap-1 overflow-x-auto shadow-2xs"
          >
            {(
              [
                { id: 'posts', label: `Posts (${posts.length})` },
                { id: 'reposts', label: `Reposts (${reposts.length})` },
                { id: 'followers', label: `Followers (${followers.length})` },
                { id: 'following', label: `Following (${following.length})` },
              ] as const
            ).map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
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

          {/* Top Inline Toggle Share Post Box (Only on logged-in user's own profile) */}
          {isOwnProfile && (
            <InlinePostComposer
              mode="feed"
              onCreated={(createdPost) => {
                if (createdPost.status === 'published') {
                  setPosts((prev) => [createdPost, ...prev]);
                }
              }}
            />
          )}

          {/* TAB 1: Published Posts */}
          {activeTab === 'posts' && (
            <div className="space-y-4">
              {activeTag && (
                <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] px-4 py-3 flex items-center justify-between gap-3 text-xs text-stone-600 dark:text-stone-300">
                  <div className="flex items-center gap-2">
                    <span>Showing</span>
                    <span className="font-semibold text-stone-950 dark:text-stone-50 tabular-nums">
                      {filteredPosts.length}
                    </span>
                    <span>{filteredPosts.length === 1 ? 'post' : 'posts'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-stone-900 dark:text-stone-100">
                      #{activeTag}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTag('')}
                    className="font-semibold text-[#9a3412] dark:text-[#ea8c55] hover:underline"
                  >
                    Clear filter
                  </button>
                </div>
              )}

              {filteredPosts.length === 0 ? (
                <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] py-12 px-6 text-center space-y-2 shadow-2xs">
                  <FileText className="w-9 h-9 text-stone-400 mx-auto" />
                  <h2 className="text-base font-semibold text-stone-950 dark:text-stone-50">
                    {posts.length === 0 ? 'No published posts yet' : 'No matching posts'}
                  </h2>
                  <p className="text-sm text-stone-500 dark:text-stone-400">
                    {posts.length === 0
                      ? `${profile.displayName} hasn’t published a post yet.`
                      : 'Try clearing your tag filter.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {filteredPosts.map((post) => (
                    <FeedPostCard
                      key={post.id}
                      post={post}
                      viewerId={user?.id ?? null}
                      busyLike={busyLikeId === post.id}
                      busySave={busySaveId === post.id}
                      busyFollow={busyFollowMain}
                      onEdit={isOwnProfile ? (p) => setEditingPost(p) : undefined}
                      onSelectTag={(tag) => setActiveTag(tag)}
                      onToggleLike={(p) => void handleToggleLike(p)}
                      onToggleSave={(p) => void handleToggleSave(p)}
                      onOpenRepost={handleOpenRepost}
                      onToggleFollow={() => void handleToggleFollowMain()}
                      onPollVoted={handlePollVoted}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Reposts */}
          {activeTab === 'reposts' && (
            <div>
              {reposts.length === 0 ? (
                <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] py-12 px-6 text-center space-y-2 shadow-2xs">
                  <Repeat2 className="w-9 h-9 text-stone-400 mx-auto" />
                  <h2 className="text-base font-semibold text-stone-950 dark:text-stone-50">
                    No reposts yet
                  </h2>
                  <p className="text-sm text-stone-500 dark:text-stone-400">
                    {isOwnProfile
                      ? 'Posts you repost from other writers across blozee will appear here on your profile.'
                      : `${profile.displayName} hasn’t reposted anything yet.`}
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {reposts.map((post) => (
                    <FeedPostCard
                      key={post.id}
                      post={post}
                      viewerId={user?.id ?? null}
                      busyLike={busyLikeId === post.id}
                      busySave={busySaveId === post.id}
                      busyFollow={
                        post.authorId === profile.id
                          ? busyFollowMain
                          : busyPersonId === post.authorId
                      }
                      onToggleLike={(p) => void handleToggleLike(p)}
                      onToggleSave={(p) => void handleToggleSave(p)}
                      onOpenRepost={handleOpenRepost}
                      onToggleFollow={(id) =>
                        void (id === profile.id
                          ? handleToggleFollowMain()
                          : handleToggleFollowPerson(id))
                      }
                      onPollVoted={handlePollVoted}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3 & 4: Followers / Following */}
          {(activeTab === 'followers' || activeTab === 'following') && (() => {
            const list = activeTab === 'followers' ? followers : following;
            if (list.length === 0) {
              return (
                <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] py-12 px-6 text-center space-y-2 shadow-2xs">
                  <Users className="w-9 h-9 text-stone-400 mx-auto" />
                  <h2 className="text-base font-semibold text-stone-950 dark:text-stone-50">
                    {activeTab === 'followers'
                      ? 'No followers yet'
                      : 'Not following anyone yet'}
                  </h2>
                  <p className="text-sm text-stone-500 dark:text-stone-400">
                    {activeTab === 'followers'
                      ? `Be the first to follow ${profile.displayName}.`
                      : `${profile.displayName} hasn’t followed any writers yet.`}
                  </p>
                </div>
              );
            }

            return (
              <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-5 divide-y divide-stone-200/80 dark:divide-stone-800 shadow-2xs">
                {list.map((person) => {
                  const isSelf = user?.id === person.id;
                  const isBusy = busyPersonId === person.id;
                  const personHref = getUserProfilePath(person);
                  return (
                    <div
                      key={person.id}
                      className="py-4 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-3.5 min-w-0 flex-1">
                        <Link href={personHref} className="shrink-0">
                          {person.photoUrl ? (
                            <img
                              src={resolveMediaUrl(person.photoUrl)}
                              alt={person.displayName}
                              referrerPolicy="no-referrer"
                              className="w-11 h-11 rounded-full object-cover border border-stone-200 dark:border-stone-700"
                            />
                          ) : (
                            <span className="w-11 h-11 rounded-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-sm font-semibold inline-flex items-center justify-center">
                              {getInitials(person.displayName)}
                            </span>
                          )}
                        </Link>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Link
                              href={personHref}
                              className="text-sm font-semibold text-stone-950 dark:text-stone-50 hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors truncate"
                            >
                              {person.displayName}
                            </Link>
                            {person.emailVerified && (
                              <CheckCircle2
                                aria-label="Verified author"
                                className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55] shrink-0"
                              />
                            )}
                            {person.username && (
                              <span className="text-xs text-stone-500 dark:text-stone-400">
                                @{person.username}
                              </span>
                            )}
                            {person.followsViewerBack && !isSelf && (
                              <span className="px-2 py-0.5 text-[11px] font-medium rounded-md bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                                Follows you
                              </span>
                            )}
                          </div>
                          {person.bio && (
                            <p className="text-xs text-stone-600 dark:text-stone-300 mt-1 line-clamp-2">
                              {person.bio}
                            </p>
                          )}
                          <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                            <span>{person.followersCount} followers</span>
                            <span aria-hidden="true">·</span>
                            <span>{person.postsCount} posts</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatRelativeTime(person.followedAt)}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Link
                          href={personHref}
                          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
                        >
                          View Profile
                        </Link>
                        {!isSelf && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleFollowPerson(person.id)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors disabled:opacity-70 ${
                              person.followedByMe
                                ? 'border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1e222d] text-stone-800 dark:text-stone-200'
                                : 'bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950'
                            }`}
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : person.followedByMe ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <UserPlus className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {person.followedByMe
                                ? 'Following'
                                : person.followsViewerBack
                                  ? 'Follow back'
                                  : 'Follow'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </main>

        {/* RIGHT STICKY MENU COLUMN: Profile Sections & Essential Links */}
        <aside className="hidden lg:block lg:w-64 xl:w-72 shrink-0 lg:sticky lg:top-20 space-y-5 bg-transparent">
          <div className="space-y-1">
            <p className="px-3.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Profile Menu
            </p>
            {(
              [
                { id: 'posts', label: 'Posts', count: posts.length, icon: FileText },
                { id: 'reposts', label: 'Reposts', count: reposts.length, icon: Repeat2 },
                { id: 'followers', label: 'Followers', count: followers.length, icon: Users },
                { id: 'following', label: 'Following', count: following.length, icon: UserCheck },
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
                  <span className="text-xs font-medium opacity-75 tabular-nums">
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="pt-4 border-t border-stone-200/80 dark:border-stone-800/80 space-y-1">
            <p className="px-3.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Quick Links
            </p>
            {isOwnProfile ? (
              <>
                <Link
                  href="/profile?compose=1"
                  className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70 transition-colors"
                >
                  <PenLine className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55] shrink-0" />
                  <span>Write New Post</span>
                </Link>
                <Link
                  href="/profile?tab=drafts"
                  className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70 transition-colors"
                >
                  <FileEdit className="w-4 h-4 shrink-0" />
                  <span>Drafts</span>
                </Link>
                <Link
                  href="/profile?tab=saved"
                  className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70 transition-colors"
                >
                  <Bookmark className="w-4 h-4 shrink-0" />
                  <span>Saved Posts</span>
                </Link>
                <Link
                  href="/analytics"
                  className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70 transition-colors"
                >
                  <BarChart3 className="w-4 h-4 shrink-0" />
                  <span>Analytics</span>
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
              </>
            ) : (
              <>
                <Link
                  href={`/connections?userId=${profile.id}&tab=followers`}
                  className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70 transition-colors"
                >
                  <Users className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55] shrink-0" />
                  <span>Full Network</span>
                </Link>
                <Link
                  href="/"
                  className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70 transition-colors"
                >
                  <Compass className="w-4 h-4 shrink-0" />
                  <span>Discover Feed</span>
                </Link>
                <Link
                  href={user ? '/profile' : '/auth?mode=login'}
                  className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                  <span>{user ? 'Your Profile' : 'Sign In'}</span>
                </Link>
              </>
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
            prev.map((item) =>
              item.id === rootPostId
                ? { ...item, repostedByMe: reposted, repostsCount }
                : item
            )
          );
          if (isOwnProfile && !reposted) {
            setReposts((prev) =>
              prev.filter(
                (item) =>
                  item.id !== rootPostId && item.repostedPost?.id !== rootPostId
              )
            );
          } else {
            setReposts((prev) =>
              prev.map((item) =>
                item.id === rootPostId || item.repostedPost?.id === rootPostId
                  ? { ...item, repostedByMe: reposted, repostsCount }
                  : item
              )
            );
          }
        }}
      />
      <EditPostDialog
        post={editingPost}
        onClose={() => setEditingPost(null)}
        onUpdated={(updated) => {
          setPosts((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item))
          );
          setEditingPost(null);
        }}
      />
    </div>
  );
}
