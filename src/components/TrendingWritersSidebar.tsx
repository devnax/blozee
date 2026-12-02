'use client';

import { CheckCircle2, Loader2, UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import { getUserProfilePath } from '@/lib/sanitize';
import type { TrendingWriter } from '@/lib/types';

let cachedTrendingWriters: TrendingWriter[] | null = null;

export function setCachedTrendingWriters(writers: TrendingWriter[]) {
  if (Array.isArray(writers) && writers.length > 0) {
    cachedTrendingWriters = writers.slice(0, 6);
  }
}

function WriterAvatar({ name, photo }: { name: string; photo?: string }) {
  const initials =
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'B';

  if (photo) {
    return (
      <img
        src={photo}
        alt={name}
        referrerPolicy="no-referrer"
        className="w-9 h-9 rounded-full object-cover border border-stone-200 dark:border-stone-700 bg-[#f0f2f5] dark:bg-[#0d0f14] shrink-0"
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className="w-9 h-9 rounded-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-xs font-semibold inline-flex items-center justify-center shrink-0"
    >
      {initials}
    </span>
  );
}

export default function TrendingWritersSidebar({
  initialWriters,
  className = '',
}: {
  initialWriters?: TrendingWriter[];
  className?: string;
}) {
  const router = useRouter();
  const { user, apiFetch, resolveMediaUrl } = useApp();
  const [writers, setWriters] = useState<TrendingWriter[]>(
    () => initialWriters ?? cachedTrendingWriters ?? []
  );
  const [hasLoaded, setHasLoaded] = useState(
    Boolean(initialWriters || cachedTrendingWriters)
  );
  const [busyFollowId, setBusyFollowId] = useState<number | null>(null);

  useEffect(() => {
    if (initialWriters) {
      setCachedTrendingWriters(initialWriters);
      setWriters(initialWriters);
      setHasLoaded(true);
      return;
    }
    let cancelled = false;
    void apiFetch('/api/users/trending?limit=6')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { writers?: TrendingWriter[] } | null) => {
        if (!cancelled && Array.isArray(data?.writers)) {
          const next = data.writers.slice(0, 6);
          setCachedTrendingWriters(next);
          setWriters(next);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setHasLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [apiFetch, initialWriters]);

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
      if (!res.ok) return;
      const data = (await res.json()) as {
        following?: boolean;
        followed?: boolean;
        followersCount?: number;
      };
      const isNowFollowing = Boolean(data.following ?? data.followed);
      setWriters((prev) => {
        const next = prev.map((w) =>
          w.id === authorId
            ? {
                ...w,
                followedByMe: isNowFollowing,
                followersCount: data.followersCount ?? w.followersCount,
              }
            : w
        );
        setCachedTrendingWriters(next);
        return next;
      });
    } finally {
      setBusyFollowId(null);
    }
  };

  return (
    <aside
      className={`hidden lg:block lg:w-64 xl:w-72 shrink-0 lg:sticky lg:top-20 space-y-4 bg-transparent ${className}`}
    >
      <section className="p-2 sm:p-3 bg-transparent">
        {writers.length === 0 ? (
          hasLoaded ? (
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Active writers will appear here soon.
            </p>
          ) : null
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
                      <WriterAvatar
                        name={writer.displayName}
                        photo={resolveMediaUrl(writer.photoUrl)}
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
                    </div>
                  </div>

                  {!isSelf && !writer.followedByMe && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleFollow(writer.id)}
                      aria-label={`Follow ${writer.displayName}`}
                      title="Follow"
                      className="w-8 h-8 inline-flex items-center justify-center rounded-full border border-[#9a3412]/35 dark:border-[#ea8c55]/45 text-[#9a3412] dark:text-[#ea8c55] hover:bg-[#9a3412]/10 dark:hover:bg-[#ea8c55]/15 transition-colors shrink-0 disabled:opacity-65"
                    >
                      {busy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <UserPlus className="w-4 h-4" />
                      )}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </aside>
  );
}
