'use client';

import {
  CheckCircle2,
  Loader2,
  Search,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import LeftNavSidebar from '@/components/LeftNavSidebar';
import TrendingWritersSidebar from '@/components/TrendingWritersSidebar';
import { Button } from '@/components/ui/button';
import { getUserProfilePath } from '@/lib/sanitize';
import type { FollowConnectionUser } from '@/lib/types';

function getInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'B'
  );
}

function FollowersFeedContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, authLoading, apiFetch, resolveMediaUrl } = useApp();

  const initialTab =
    searchParams.get('tab') === 'following' ? 'following' : 'followers';
  const [activeTab, setActiveTab] = useState<'followers' | 'following'>(initialTab);
  const [followers, setFollowers] = useState<FollowConnectionUser[]>([]);
  const [following, setFollowing] = useState<FollowConnectionUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'following' || t === 'followers') {
      setActiveTab(t);
    }
  }, [searchParams]);

  const loadConnections = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch(`/api/users/${user.id}/connections`);
      if (res.ok) {
        const data = (await res.json()) as {
          followers?: FollowConnectionUser[];
          following?: FollowConnectionUser[];
        };
        setFollowers(data.followers ?? []);
        setFollowing(data.following ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch, user?.id]);

  useEffect(() => {
    if (!authLoading) {
      void loadConnections();
    }
  }, [authLoading, loadConnections]);

  const handleToggleFollow = async (targetId: number) => {
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    setBusyId(targetId);
    try {
      const res = await apiFetch(`/api/users/${targetId}/follow`, {
        method: 'POST',
      });
      if (res.ok) {
        const data = (await res.json()) as { following: boolean };
        setFollowers((prev) =>
          prev.map((u) =>
            u.id === targetId ? { ...u, followedByMe: data.following } : u
          )
        );
        setFollowing((prev) =>
          data.following
            ? prev.map((u) =>
                u.id === targetId ? { ...u, followedByMe: true } : u
              )
            : prev.filter((u) => u.id !== targetId)
        );
        if (data.following) {
          void loadConnections();
        }
      }
    } finally {
      setBusyId(null);
    }
  };

  const rawList = activeTab === 'followers' ? followers : following;
  const filteredList = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rawList;
    return rawList.filter(
      (item) =>
        item.displayName.toLowerCase().includes(q) ||
        item.username.toLowerCase().includes(q) ||
        item.bio.toLowerCase().includes(q)
    );
  }, [query, rawList]);

  return (
    <div className="max-w-7xl mx-auto px-0 sm:px-6 py-0 sm:py-6">
      <div className="flex flex-col lg:flex-row items-start gap-6">
        <LeftNavSidebar />

        <main className="flex-1 min-w-0 w-full space-y-4">
          {/* Header & Tabs in Center */}
          <div className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] px-5 py-4 space-y-4 shadow-2xs">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55] inline-flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5" />
                </span>
                <div>
                  <h1 className="font-display text-xl font-bold text-stone-950 dark:text-stone-50">
                    Followers &amp; Following
                  </h1>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Manage your network and discover people connected to you.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-stone-100 dark:bg-[#0d0f14]">
              <button
                type="button"
                onClick={() => setActiveTab('followers')}
                className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors tabular-nums ${
                  activeTab === 'followers'
                    ? 'bg-white dark:bg-[#161922] text-stone-950 dark:text-stone-50 shadow-2xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                }`}
              >
                Followers ({followers.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('following')}
                className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors tabular-nums ${
                  activeTab === 'following'
                    ? 'bg-white dark:bg-[#161922] text-stone-950 dark:text-stone-50 shadow-2xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                }`}
              >
                Following ({following.length})
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Filter ${activeTab}...`}
                className="w-full pl-9 pr-4 py-2 text-sm rounded-xl border border-stone-200 dark:border-stone-700/80 bg-[#f0f2f5]/70 dark:bg-[#0d0f14]/80 text-stone-900 dark:text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-[#9a3412] dark:focus:border-[#ea8c55]"
              />
            </div>
          </div>

          {!authLoading && !user ? (
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] py-12 px-6 text-center space-y-3 shadow-2xs">
              <Users className="w-9 h-9 text-stone-400 mx-auto" />
              <p className="text-sm text-stone-600 dark:text-stone-400">
                Sign in to view your followers and who you follow.
              </p>
              <Button asChild size="sm">
                <Link href="/auth?mode=login">Sign In</Link>
              </Button>
            </div>
          ) : loading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-20 rounded-xl bg-white dark:bg-[#161922] border border-stone-200/80 dark:border-stone-800 animate-pulse"
                />
              ))}
            </div>
          ) : filteredList.length === 0 ? (
            <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] py-12 px-6 text-center space-y-2 shadow-2xs">
              <Users className="w-9 h-9 text-stone-400 mx-auto" />
              <h2 className="text-base font-semibold text-stone-950 dark:text-stone-50">
                {activeTab === 'followers'
                  ? 'No followers found'
                  : 'Not following anyone yet'}
              </h2>
              <p className="text-sm text-stone-500 dark:text-stone-400">
                {activeTab === 'followers'
                  ? 'Publish posts and engage with writers to grow your audience.'
                  : 'Follow creators from Discover or Trending Writers.'}
              </p>
            </div>
          ) : (
            <div className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] divide-y divide-stone-200/70 dark:divide-stone-800 overflow-hidden shadow-2xs">
              {filteredList.map((person) => {
                const profileHref = getUserProfilePath({
                  id: person.id,
                  username: person.username,
                });
                const isSelf = user?.id === person.id;
                const busy = busyId === person.id;
                return (
                  <div
                    key={person.id}
                    className="p-4 flex items-center justify-between gap-3"
                  >
                    <Link
                      href={profileHref}
                      className="flex items-center gap-3 min-w-0 flex-1 group"
                    >
                      {person.photoUrl ? (
                        <img
                          src={resolveMediaUrl(person.photoUrl)}
                          alt={person.displayName}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                        />
                      ) : (
                        <span className="w-11 h-11 rounded-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-xs font-bold inline-flex items-center justify-center shrink-0">
                          {getInitials(person.displayName)}
                        </span>
                      )}

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-semibold text-stone-950 dark:text-stone-50 group-hover:text-[#9a3412] dark:group-hover:text-[#ea8c55] truncate">
                            {person.displayName}
                          </p>
                          {person.emailVerified && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55] shrink-0" />
                          )}
                        </div>
                        <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                          @{person.username || person.id} ·{' '}
                          {person.followersCount.toLocaleString()} followers ·{' '}
                          {person.postsCount} posts
                        </p>
                        {person.bio && (
                          <p className="text-xs text-stone-600 dark:text-stone-300 truncate mt-0.5">
                            {person.bio}
                          </p>
                        )}
                      </div>
                    </Link>

                    {!isSelf && (
                      <Button
                        type="button"
                        size="xs"
                        variant={person.followedByMe ? 'outline' : 'default'}
                        disabled={busy}
                        onClick={() => void handleToggleFollow(person.id)}
                        className="shrink-0 gap-1"
                      >
                        {busy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : person.followedByMe ? (
                          <UserCheck className="w-3.5 h-3.5" />
                        ) : (
                          <UserPlus className="w-3.5 h-3.5" />
                        )}
                        <span>{person.followedByMe ? 'Following' : 'Follow'}</span>
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </main>

        <TrendingWritersSidebar />
      </div>
    </div>
  );
}

export default function FollowersPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
          <div className="h-72 rounded-xl bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-800 animate-pulse" />
        </div>
      }
    >
      <FollowersFeedContent />
    </Suspense>
  );
}
