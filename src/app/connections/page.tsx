'use client';

import {
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Bell,
  Check,
  CheckCircle2,
  Compass,
  FileText,
  Loader2,
  PenLine,
  RotateCcw,
  Search,
  Settings,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import SafeImage from '@/components/SafeImage';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { GENERATED_ASSETS } from '@/lib/constants';
import { formatRelativeTime, getUserProfilePath } from '@/lib/sanitize';
import type { AuthorPublicProfile, FollowConnectionUser } from '@/lib/types';

type ConnectionsTab = 'followers' | 'following';
type ConnectionFilter = 'all' | 'mutual' | 'verified' | 'has_posts';
type ConnectionSort = 'recent' | 'most_followers' | 'most_posts' | 'name_az';

function getInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'B'
  );
}

function ConnectionsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, authLoading, apiFetch, resolveMediaUrl } = useApp();

  const tabParam = searchParams.get('tab');
  const userIdParam = searchParams.get('userId');
  const parsedParamId = userIdParam ? Number(userIdParam) : null;
  const targetUserId =
    parsedParamId && Number.isInteger(parsedParamId) && parsedParamId > 0
      ? parsedParamId
      : user?.id ?? null;

  const [activeTab, setActiveTab] = useState<ConnectionsTab>(
    tabParam === 'following' ? 'following' : 'followers'
  );
  const [profile, setProfile] = useState<AuthorPublicProfile | null>(null);
  const [followers, setFollowers] = useState<FollowConnectionUser[]>([]);
  const [following, setFollowing] = useState<FollowConnectionUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<number | null>(null);

  // Filters & sorting
  const [query, setQuery] = useState('');
  const [filterBy, setFilterBy] = useState<ConnectionFilter>('all');
  const [sortBy, setSortBy] = useState<ConnectionSort>('recent');

  useEffect(() => {
    if (tabParam === 'following' || tabParam === 'followers') {
      setActiveTab(tabParam);
    }
  }, [tabParam]);

  useEffect(() => {
    if (!authLoading && !user && !userIdParam) {
      router.replace('/auth?mode=login');
    }
  }, [authLoading, router, user, userIdParam]);

  const loadConnections = useCallback(async () => {
    if (!targetUserId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch(`/api/users/${targetUserId}/connections`);
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Unable to load connections.');
      }
      const data = (await res.json()) as {
        profile: AuthorPublicProfile;
        followers: FollowConnectionUser[];
        following: FollowConnectionUser[];
      };
      setProfile(data.profile);
      setFollowers(data.followers || []);
      setFollowing(data.following || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load connections.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, targetUserId]);

  useEffect(() => {
    if (!authLoading && targetUserId) {
      void loadConnections();
    }
  }, [authLoading, loadConnections, targetUserId]);

  const handleSelectTab = (tab: ConnectionsTab) => {
    setActiveTab(tab);
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', tab);
    router.replace(`/connections?${params.toString()}`, { scroll: false });
  };

  const handleToggleFollow = async (targetId: number) => {
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    if (targetId === user.id) return;

    setBusyUserId(targetId);
    try {
      const res = await apiFetch(`/api/users/${targetId}/follow`, {
        method: 'POST',
      });
      if (!res.ok) {
        return;
      }
      const data = (await res.json()) as {
        following: boolean;
        followersCount: number;
      };

      const updateList = (list: FollowConnectionUser[]) =>
        list.map((person) =>
          person.id === targetId
            ? {
                ...person,
                followedByMe: data.following,
                followersCount: data.followersCount,
              }
            : person
        );

      setFollowers((prev) => updateList(prev));
      setFollowing((prev) => {
        const updated = updateList(prev);
        // If viewing our own Following tab and we just unfollowed, remove from Following list
        if (profile && user.id === profile.id && !data.following) {
          return updated.filter((p) => p.id !== targetId);
        }
        return updated;
      });

      setProfile((prev) => {
        if (!prev) return prev;
        if (prev.id === targetId) {
          return {
            ...prev,
            followedByMe: data.following,
            followersCount: data.followersCount,
          };
        }
        if (prev.id === user.id) {
          return {
            ...prev,
            followingCount: Math.max(0, prev.followingCount + (data.following ? 1 : -1)),
          };
        }
        return prev;
      });

      // Refresh if viewing own profile and we followed someone from Followers tab so Following stays exact
      if (profile && user.id === profile.id && data.following) {
        void loadConnections();
      }
    } finally {
      setBusyUserId(null);
    }
  };

  const activeList = activeTab === 'followers' ? followers : following;

  const filteredList = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = activeList.filter((person) => {
      if (filterBy === 'mutual' && !(person.followedByMe && person.followsViewerBack)) {
        return false;
      }
      if (filterBy === 'verified' && !person.emailVerified) return false;
      if (filterBy === 'has_posts' && person.postsCount <= 0) return false;
      if (!q) return true;
      return (
        person.displayName.toLowerCase().includes(q) ||
        person.bio.toLowerCase().includes(q) ||
        (person.latestPostTitle?.toLowerCase().includes(q) ?? false)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'most_followers') return b.followersCount - a.followersCount;
      if (sortBy === 'most_posts') return b.postsCount - a.postsCount;
      if (sortBy === 'name_az') return a.displayName.localeCompare(b.displayName);
      return Date.parse(b.followedAt) - Date.parse(a.followedAt);
    });
  }, [activeList, filterBy, query, sortBy]);

  const hasActiveFilters =
    query.trim() !== '' || filterBy !== 'all' || sortBy !== 'recent';

  const isOwnNetwork = Boolean(user && profile && user.id === profile.id);

  if (authLoading || loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        <div className="flex flex-col lg:flex-row gap-6">
          <div className="w-full lg:w-64 xl:w-72 h-72 rounded-xl bg-transparent animate-pulse" />
          <div className="flex-1 h-96 rounded-xl bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-800 animate-pulse" />
          <div className="hidden lg:block lg:w-64 xl:w-72 h-64 rounded-xl bg-stone-200/50 dark:bg-stone-800/40 animate-pulse" />
        </div>
      </div>
    );
  }

  if (errorMsg || !profile) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center">
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] p-10 space-y-4">
          <Users className="w-10 h-10 text-stone-400 mx-auto" />
          <h1 className="text-xl font-semibold text-stone-950 dark:text-stone-50">
            {errorMsg || 'User network unavailable'}
          </h1>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            The requested profile could not be found or is unavailable.
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-0 sm:px-6 py-0 sm:py-6">
      <div className="flex flex-col lg:flex-row items-start gap-6">
        {/* LEFT COLUMN: User Profile Card */}
        <aside className="w-full lg:w-64 xl:w-72 shrink-0 lg:sticky lg:top-20 space-y-4">
          <div className="sm:rounded-xl bg-transparent overflow-hidden">
            <div className="h-28 w-full sm:rounded-xl bg-stone-200/40 dark:bg-stone-800/40 overflow-hidden">
              <SafeImage
                src={profile.bannerUrl || resolveMediaUrl(GENERATED_ASSETS.defaultBanner)}
                alt={`${profile.displayName} banner`}
                fallbackLabel={profile.displayName}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="px-5 pb-5">
              <div className="-mt-10 mb-3 flex items-end justify-between gap-3 relative z-10">
                <Link href={getUserProfilePath(profile)} className="shrink-0">
                  {profile.photoUrl ? (
                    <img
                      src={resolveMediaUrl(profile.photoUrl)}
                      alt={profile.displayName}
                      referrerPolicy="no-referrer"
                      className="w-20 h-20 rounded-full object-cover border-4 border-[#f0f2f5] dark:border-[#0d0f14] bg-[#f0f2f5] dark:bg-[#0d0f14] shadow-sm shrink-0"
                    />
                  ) : (
                    <span className="w-20 h-20 rounded-full border-4 border-[#f0f2f5] dark:border-[#0d0f14] bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-xl font-semibold inline-flex items-center justify-center shadow-sm shrink-0">
                      {getInitials(profile.displayName)}
                    </span>
                  )}
                </Link>

                {!isOwnNetwork && (
                  <button
                    type="button"
                    disabled={busyUserId === profile.id}
                    onClick={() => void handleToggleFollow(profile.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                      profile.followedByMe
                        ? 'border border-stone-200 dark:border-stone-700 bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-100 hover:bg-stone-200 dark:hover:bg-stone-700'
                        : 'bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950'
                    }`}
                  >
                    {busyUserId === profile.id ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{profile.followedByMe ? 'Following' : 'Follow'}</span>
                      </>
                    ) : profile.followedByMe ? (
                      <>
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Following</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Follow</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <Link
                  href={getUserProfilePath(profile)}
                  className="text-lg font-semibold text-stone-950 dark:text-stone-50 hover:text-[#9a3412] dark:hover:text-[#ea8c55] truncate transition-colors"
                >
                  {profile.displayName}
                </Link>
                {profile.emailVerified && (
                  <CheckCircle2
                    aria-label="Verified author"
                    className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55] shrink-0"
                  />
                )}
              </div>

              {profile.username && (
                <p className="text-xs font-medium text-stone-500 dark:text-stone-400 mt-0.5">
                  @{profile.username}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
                <button
                  type="button"
                  onClick={() => handleSelectTab('followers')}
                  className="hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors"
                >
                  <strong className="font-semibold text-stone-950 dark:text-stone-50 tabular-nums">
                    {followers.length.toLocaleString()}
                  </strong>{' '}
                  Followers
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => handleSelectTab('following')}
                  className="hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors"
                >
                  <strong className="font-semibold text-stone-950 dark:text-stone-50 tabular-nums">
                    {following.length.toLocaleString()}
                  </strong>{' '}
                  Following
                </button>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="font-semibold text-stone-950 dark:text-stone-50 tabular-nums">
                    {profile.postsCount.toLocaleString()}
                  </strong>{' '}
                  Posts
                </span>
              </div>

              {profile.bio && (
                <p className="mt-3 text-xs text-stone-600 dark:text-stone-300 leading-relaxed line-clamp-3">
                  {profile.bio}
                </p>
              )}
            </div>
          </div>
        </aside>

        {/* CENTER COLUMN: Followers / Following List */}
        <main className="flex-1 min-w-0 w-full space-y-5">
          {/* Tabs + Search/Filter + User List */}
          <section className="sm:rounded-xl border-y sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] overflow-hidden shadow-2xs">
        <div
          role="tablist"
          aria-label="Followers and following tabs"
          className="flex items-center justify-between gap-4 px-4 sm:px-6 border-b border-stone-200/80 dark:border-stone-800"
        >
          <div className="flex items-center gap-1">
            {(
              [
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
                  onClick={() => handleSelectTab(tab.id)}
                  className={`px-4 py-3.5 text-sm font-medium border-b-2 transition-colors ${
                    selected
                      ? 'border-[#9a3412] dark:border-[#ea8c55] text-stone-950 dark:text-stone-50 font-semibold'
                      : 'border-transparent text-stone-500 dark:text-stone-400 hover:text-stone-950 dark:hover:text-stone-100'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Search & Filter Controls */}
        <div className="p-4 sm:px-6 border-b border-stone-200/80 dark:border-stone-800 bg-stone-50/60 dark:bg-[#101216]/50 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${activeTab} by name, bio, or essay...`}
                className="pl-9 pr-3"
              />
            </div>

            <Select
              value={filterBy}
              onValueChange={(v) => setFilterBy(v as ConnectionFilter)}
            >
              <SelectTrigger aria-label="Filter connections" className="w-44 h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All People</SelectItem>
                <SelectItem value="mutual">Mutual Connections</SelectItem>
                <SelectItem value="verified">Verified Only</SelectItem>
                <SelectItem value="has_posts">Published Writers</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={sortBy}
              onValueChange={(v) => setSortBy(v as ConnectionSort)}
            >
              <SelectTrigger aria-label="Sort connections" className="w-44 h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="recent">Sort: Most Recent</SelectItem>
                <SelectItem value="most_followers">Sort: Most Followers</SelectItem>
                <SelectItem value="most_posts">Sort: Most Essays</SelectItem>
                <SelectItem value="name_az">Sort: Name A–Z</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
            <span className="tabular-nums">
              Showing{' '}
              <span className="font-semibold text-stone-800 dark:text-stone-200">
                {filteredList.length}
              </span>{' '}
              of {activeList.length} {activeTab}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setFilterBy('all');
                  setSortBy('recent');
                }}
                className="inline-flex items-center gap-1 font-medium text-[#9a3412] dark:text-[#ea8c55] hover:underline"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset filters</span>
              </button>
            )}
          </div>
        </div>

        {/* List Body */}
        {filteredList.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Users className="w-9 h-9 text-stone-400 mx-auto" />
            <h2 className="text-base font-semibold text-stone-950 dark:text-stone-50">
              {activeList.length === 0
                ? activeTab === 'followers'
                  ? 'No followers yet'
                  : 'Not following anyone yet'
                : `No ${activeTab} match your filter`}
            </h2>
            <p className="text-sm text-stone-500 dark:text-stone-400 max-w-md mx-auto">
              {activeList.length === 0
                ? activeTab === 'followers'
                  ? 'Publish thoughtful essays and engage in discussions to connect with readers.'
                  : 'Explore essays on the feed to discover writers worth following.'
                : 'Try clearing the search query or switching your filter options.'}
            </p>
            {activeList.length === 0 && (
              <Link
                href="/"
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950"
              >
                Explore Feed
              </Link>
            )}
          </div>
        ) : (
          <div className="divide-y divide-stone-200/80 dark:divide-stone-800">
            {filteredList.map((person) => {
              const isSelf = user?.id === person.id;
              const isBusy = busyUserId === person.id;
              const personHref = getUserProfilePath(person);
              return (
                <div
                  key={person.id}
                  className="p-4 sm:px-6 sm:py-5 hover:bg-stone-50/70 dark:hover:bg-stone-900/30 transition-colors"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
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
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <Link
                              href={personHref}
                              className="text-sm sm:text-base font-semibold text-stone-950 dark:text-stone-50 hover:text-[#9a3412] dark:hover:text-[#ea8c55] transition-colors truncate"
                            >
                              {person.displayName}
                            </Link>
                            {person.emailVerified && (
                              <CheckCircle2
                                aria-label="Verified author"
                                className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55] shrink-0"
                              />
                            )}
                          </div>
                          <div className="flex items-center gap-2 flex-wrap mt-0.5">
                            {person.username && (
                              <span className="text-xs text-stone-500 dark:text-stone-400">
                                @{person.username}
                              </span>
                            )}
                            {person.followsViewerBack && !isSelf && (
                              <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                                Follows you
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0">
                          {isSelf ? (
                            <span className="px-3 py-1.5 text-xs font-medium rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400">
                              You
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleFollow(person.id)}
                              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 ${
                                person.followedByMe
                                  ? 'border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1e222d] text-stone-800 dark:text-stone-200 hover:border-red-300 dark:hover:border-red-800 hover:text-red-700 dark:hover:text-red-300'
                                  : 'bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950'
                              }`}
                            >
                              {isBusy ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  <span>
                                    {person.followedByMe
                                      ? 'Following'
                                      : person.followsViewerBack
                                        ? 'Follow back'
                                        : 'Follow'}
                                  </span>
                                </>
                              ) : person.followedByMe ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Following</span>
                                </>
                              ) : (
                                <>
                                  <UserPlus className="w-3.5 h-3.5" />
                                  <span>
                                    {person.followsViewerBack ? 'Follow back' : 'Follow'}
                                  </span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      {person.bio && (
                        <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 mt-2 line-clamp-2 leading-relaxed">
                          {person.bio}
                        </p>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
                        <Link
                          href={`/connections?userId=${person.id}&tab=followers`}
                          className="hover:text-stone-900 dark:hover:text-stone-200 tabular-nums"
                        >
                          <strong className="font-semibold text-stone-800 dark:text-stone-200">
                            {person.followersCount}
                          </strong>{' '}
                          followers
                        </Link>
                        <span aria-hidden="true">·</span>
                        <Link
                          href={`/connections?userId=${person.id}&tab=following`}
                          className="hover:text-stone-900 dark:hover:text-stone-200 tabular-nums"
                        >
                          <strong className="font-semibold text-stone-800 dark:text-stone-200">
                            {person.followingCount}
                          </strong>{' '}
                          following
                        </Link>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          <strong className="font-semibold text-stone-800 dark:text-stone-200">
                            {person.postsCount}
                          </strong>{' '}
                          essays
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {activeTab === 'followers' ? 'Followed' : 'Connected'}{' '}
                          {formatRelativeTime(person.followedAt)}
                        </span>
                      </div>

                      {person.latestPostSlug && person.latestPostTitle && (
                        <Link
                          href={`/post/${person.latestPostSlug}`}
                          className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#9a3412] dark:text-[#ea8c55] hover:underline max-w-full"
                        >
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            Latest: {person.latestPostTitle}
                          </span>
                          <ArrowUpRight className="w-3 h-3 shrink-0" />
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
        </main>

        {/* RIGHT STICKY MENU COLUMN */}
        <aside className="hidden lg:block lg:w-64 xl:w-72 shrink-0 lg:sticky lg:top-20 space-y-5 bg-transparent">
          <div className="space-y-1">
            <p className="px-3.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Connections
            </p>
            <button
              type="button"
              onClick={() => handleSelectTab('followers')}
              className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                activeTab === 'followers'
                  ? 'bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                  : 'text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70'
              }`}
            >
              <span className="flex items-center gap-3">
                <Users className="w-4 h-4 shrink-0" />
                <span>Followers</span>
              </span>
              <span className="text-xs font-medium opacity-75 tabular-nums">
                {followers.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab('following')}
              className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                activeTab === 'following'
                  ? 'bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                  : 'text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70'
              }`}
            >
              <span className="flex items-center gap-3">
                <UserCheck className="w-4 h-4 shrink-0" />
                <span>Following</span>
              </span>
              <span className="text-xs font-medium opacity-75 tabular-nums">
                {following.length}
              </span>
            </button>
          </div>

          <div className="pt-4 border-t border-stone-200/80 dark:border-stone-800/80 space-y-1">
            <p className="px-3.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Quick Menu
            </p>
            <Link
              href={isOwnNetwork ? '/profile' : getUserProfilePath(profile)}
              className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70 transition-colors"
            >
              <FileText className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55] shrink-0" />
              <span>{isOwnNetwork ? 'Back to Profile' : 'View Profile Posts'}</span>
            </Link>
            <Link
              href="/"
              className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70 transition-colors"
            >
              <Compass className="w-4 h-4 shrink-0" />
              <span>Discover Feed</span>
            </Link>
            {isOwnNetwork && (
              <>
                <Link
                  href="/profile?compose=1"
                  className="flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70 transition-colors"
                >
                  <PenLine className="w-4 h-4 shrink-0" />
                  <span>Write New Post</span>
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
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

export default function ConnectionsPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
          <div className="flex flex-col lg:flex-row gap-6">
            <div className="w-full lg:w-64 xl:w-72 h-72 rounded-xl bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-800 animate-pulse" />
            <div className="flex-1 h-96 rounded-xl bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-800 animate-pulse" />
            <div className="hidden lg:block lg:w-64 xl:w-72 h-64 rounded-xl bg-stone-200/50 dark:bg-stone-800/40 animate-pulse" />
          </div>
        </div>
      }
    >
      <ConnectionsContent />
    </Suspense>
  );
}
