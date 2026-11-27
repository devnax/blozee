'use client';

import {
  BarChart3,
  Bookmark,
  Clock,
  Compass,
  Eye,
  FileEdit,
  Flame,
  History,
  Loader2,
  LogOut,
  Moon,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { GENERATED_ASSETS } from '@/lib/constants';
import { formatRelativeTime, getPostPath } from '@/lib/sanitize';
import type { BlogPost, UserActivityItem } from '@/lib/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Switch } from '@/components/ui/switch';
import { useApp } from './AppProviders';
import NotificationBellMenu from './NotificationBellMenu';

const GUEST_HISTORY_KEY = 'blozee_guest_activity_history_v1';

const NAV_ITEMS = [
  { id: 'discover', label: 'Discover', href: '/', icon: Compass },
  { id: 'following', label: 'Following', href: '/?tab=following', icon: Users },
  { id: 'newest', label: 'Newest', href: '/?tab=newest', icon: Clock },
  { id: 'trend', label: 'Trend', href: '/?tab=trend', icon: Flame },
] as const;

function readGuestHistory(): UserActivityItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GUEST_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 20) : [];
  } catch {
    return [];
  }
}

function writeGuestHistory(items: UserActivityItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GUEST_HISTORY_KEY, JSON.stringify(items.slice(0, 20)));
  } catch {
    // ignore quota errors
  }
}

function useActiveNavTab(searchOpen: boolean) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tab = searchParams.get('tab');
  const sort = searchParams.get('sort');

  const isHome = pathname === '/';
  if (!isHome || searchOpen) return null;
  if (tab === 'following' || sort === 'following') return 'following';
  if (tab === 'newest' || tab === 'latest' || sort === 'latest') return 'newest';
  if (tab === 'trend' || sort === 'trending') return 'trend';
  return 'discover';
}

function CenterNavIcons({
  searchOpen,
  onToggleSearch,
}: {
  searchOpen: boolean;
  onToggleSearch: () => void;
}) {
  const activeTab = useActiveNavTab(searchOpen);

  return (
    <nav
      aria-label="Primary navigation"
      className="hidden md:flex items-center justify-center gap-1"
    >
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const selected = activeTab === item.id;
        return (
          <Link
            key={item.id}
            href={item.href}
            title={item.label}
            aria-label={item.label}
            aria-current={selected ? 'page' : undefined}
            className={`relative w-14 lg:w-16 h-10 inline-flex items-center justify-center rounded-xl transition-colors ${
              selected
                ? 'text-[#9a3412] dark:text-[#ea8c55]'
                : 'text-stone-500 dark:text-stone-400 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70'
            }`}
          >
            <Icon className="w-[19px] h-[19px]" />
            {selected && (
              <span
                aria-hidden="true"
                className="absolute -bottom-1 left-2.5 right-2.5 h-0.5 rounded-full bg-[#9a3412] dark:bg-[#ea8c55]"
              />
            )}
          </Link>
        );
      })}

      <button
        type="button"
        onClick={onToggleSearch}
        title="Search"
        aria-label="Search"
        aria-expanded={searchOpen}
        aria-haspopup="dialog"
        className={`relative w-14 lg:w-16 h-10 inline-flex items-center justify-center rounded-xl transition-colors ${
          searchOpen
            ? 'text-[#9a3412] dark:text-[#ea8c55] bg-[#9a3412]/10 dark:bg-[#ea8c55]/15'
            : 'text-stone-500 dark:text-stone-400 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70'
        }`}
      >
        <Search className="w-[19px] h-[19px]" />
        {searchOpen && (
          <span
            aria-hidden="true"
            className="absolute -bottom-1 left-2.5 right-2.5 h-0.5 rounded-full bg-[#9a3412] dark:bg-[#ea8c55]"
          />
        )}
      </button>
    </nav>
  );
}

function MobileBottomNavIcons({
  searchOpen,
  onToggleSearch,
}: {
  searchOpen: boolean;
  onToggleSearch: () => void;
}) {
  const activeTab = useActiveNavTab(searchOpen);

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 border-t border-stone-200 dark:border-stone-800 bg-white/95 dark:bg-[#161922]/95 backdrop-blur-md px-2 grid grid-cols-5 items-center"
    >
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const selected = activeTab === item.id;
        return (
          <Link
            key={item.id}
            href={item.href}
            aria-label={item.label}
            aria-current={selected ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition-colors ${
              selected
                ? 'text-[#9a3412] dark:text-[#ea8c55]'
                : 'text-stone-500 dark:text-stone-400'
            }`}
          >
            {selected && (
              <span
                aria-hidden="true"
                className="absolute top-0 left-3 right-3 h-0.5 rounded-full bg-[#9a3412] dark:bg-[#ea8c55]"
              />
            )}
            <Icon className="w-5 h-5" />
            <span className="text-[10px] font-semibold leading-none">{item.label}</span>
          </Link>
        );
      })}

      <button
        type="button"
        onClick={onToggleSearch}
        aria-label="Search"
        aria-expanded={searchOpen}
        className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition-colors ${
          searchOpen
            ? 'text-[#9a3412] dark:text-[#ea8c55]'
            : 'text-stone-500 dark:text-stone-400'
        }`}
      >
        {searchOpen && (
          <span
            aria-hidden="true"
            className="absolute top-0 left-3 right-3 h-0.5 rounded-full bg-[#9a3412] dark:bg-[#ea8c55]"
          />
        )}
        <Search className="w-5 h-5" />
        <span className="text-[10px] font-semibold leading-none">Search</span>
      </button>
    </nav>
  );
}

function SearchPopoverContent({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { user, apiFetch, resolveMediaUrl } = useApp();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<BlogPost[]>([]);
  const [activities, setActivities] = useState<UserActivityItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadActivities = useCallback(async () => {
    if (!user) {
      setActivities(readGuestHistory());
      return;
    }
    setLoadingHistory(true);
    try {
      const res = await apiFetch('/api/activities?limit=15');
      if (res.ok) {
        const data = (await res.json()) as { activities?: UserActivityItem[] };
        setActivities(data.activities || []);
      }
    } catch {
      // ignore transient error
    } finally {
      setLoadingHistory(false);
    }
  }, [apiFetch, user]);

  useEffect(() => {
    if (!open) return;
    const focusTimer = setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    void loadActivities();
    return () => clearTimeout(focusTimer);
  }, [loadActivities, open]);

  // Strictly popover-only search; never mutates main page URL/content
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      const params = new URLSearchParams();
      params.set('search', trimmed);
      params.set('limit', '8');

      void apiFetch(`/api/posts?${params.toString()}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { posts?: BlogPost[] } | null) => {
          if (!cancelled) {
            setResults(data?.posts || []);
          }
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [apiFetch, open, query]);

  const saveActivity = useCallback(
    async (payload: {
      type: 'search' | 'view_post';
      queryText?: string;
      targetType?: string;
      targetId?: number | null;
      targetSlug?: string;
      targetTitle?: string;
      targetUrl?: string;
    }) => {
      if (user) {
        try {
          const res = await apiFetch('/api/activities', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          if (res.ok) {
            const data = (await res.json()) as { activity?: UserActivityItem };
            if (data.activity) {
              setActivities((prev) => [
                data.activity!,
                ...prev.filter((a) => a.id !== data.activity!.id),
              ]);
            }
          }
        } catch {
          // ignore
        }
      } else {
        const nextItem: UserActivityItem = {
          id: Date.now(),
          type: payload.type,
          queryText: payload.queryText || '',
          targetType: payload.targetType || '',
          targetId: payload.targetId ?? null,
          targetSlug: payload.targetSlug || '',
          targetTitle: payload.targetTitle || '',
          targetUrl: payload.targetUrl || '',
          createdAt: new Date().toISOString(),
        };
        const current = readGuestHistory().filter((item) => {
          if (payload.type === 'search' && payload.queryText) {
            return !(
              item.type === 'search' &&
              item.queryText.toLowerCase() === payload.queryText.toLowerCase()
            );
          }
          if (payload.targetUrl) {
            return item.targetUrl !== payload.targetUrl;
          }
          return true;
        });
        const updated = [nextItem, ...current].slice(0, 20);
        writeGuestHistory(updated);
        setActivities(updated);
      }
    },
    [apiFetch, user]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    // Stay inside popover, record search query to user history
    void saveActivity({
      type: 'search',
      queryText: trimmed,
    });
  };

  const handleRemoveActivity = async (activityId: number) => {
    setActivities((prev) => prev.filter((item) => item.id !== activityId));
    if (user) {
      await apiFetch(`/api/activities?id=${activityId}`, { method: 'DELETE' }).catch(() => {});
    } else {
      const updated = readGuestHistory().filter((item) => item.id !== activityId);
      writeGuestHistory(updated);
    }
  };

  const handleClearAllActivities = async () => {
    setActivities([]);
    if (user) {
      await apiFetch('/api/activities?all=1', { method: 'DELETE' }).catch(() => {});
    } else {
      writeGuestHistory([]);
    }
  };

  const handleClickPostResult = (post: BlogPost) => {
    const trimmed = query.trim();
    if (trimmed) {
      void saveActivity({
        type: 'search',
        queryText: trimmed,
      });
    }
    void saveActivity({
      type: 'view_post',
      targetType: 'post',
      targetId: post.id,
      targetSlug: post.slug,
      targetTitle:
        post.title.trim() ||
        post.templateData?.pollQuestion ||
        post.templateData?.products?.[0]?.title ||
        `${post.authorName}'s post`,
      targetUrl: getPostPath(post),
    });
    onClose();
  };

  const trimmedQuery = query.trim();

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-label="Search posts"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.14 }}
          className="fixed md:absolute left-1/2 -translate-x-1/2 top-12 md:top-full mt-0 w-[calc(100vw-1rem)] max-w-lg rounded-b-2xl rounded-t-none border border-t-0 border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] shadow-2xl overflow-hidden z-50"
        >
          {/* Top Searchbar */}
          <form
            onSubmit={handleSubmit}
            role="search"
            className="p-3 border-b border-stone-200/80 dark:border-stone-800"
          >
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 pointer-events-none" />
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search posts, topics, or writers..."
                aria-label="Search posts, topics, or writers"
                className="w-full pl-9 pr-9 py-2 text-sm rounded-full border border-stone-200 dark:border-stone-700/80 bg-[#f0f2f5]/70 dark:bg-[#0d0f14]/80 text-stone-900 dark:text-stone-100 placeholder:text-stone-500 dark:placeholder:text-stone-400 focus:outline-none focus:border-[#9a3412] dark:focus:border-[#ea8c55] transition-colors"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    inputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="absolute right-3 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                >
                  <X className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close search"
                  className="absolute right-3 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </form>

          {/* Bottom Result List OR User Past Activity History */}
          <div className="max-h-96 overflow-y-auto p-2">
            {trimmedQuery ? (
              <>
                <div className="px-2.5 py-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  <span>Matching Results</span>
                  {loading && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#9a3412] dark:text-[#ea8c55]" />
                  )}
                </div>

                {loading && results.length === 0 ? (
                  <div className="p-2 space-y-2">
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="h-14 rounded-xl bg-stone-100 dark:bg-stone-800/70 animate-pulse"
                      />
                    ))}
                  </div>
                ) : results.length === 0 ? (
                  <div className="py-8 px-4 text-center text-sm text-stone-500 dark:text-stone-400">
                    No matching posts found for “{trimmedQuery}”.
                  </div>
                ) : (
                  <div className="divide-y divide-stone-100 dark:divide-stone-800/80">
                    {results.map((post) => {
                      const authorInitials =
                        post.authorName
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((part) => part[0]?.toUpperCase() || '')
                          .join('') || 'B';
                      return (
                        <Link
                          key={post.id}
                          href={getPostPath(post)}
                          onClick={() => handleClickPostResult(post)}
                          className="flex items-start gap-3 p-2.5 rounded-xl hover:bg-stone-100/80 dark:hover:bg-stone-800/70 transition-colors group"
                        >
                          {post.authorPhoto ? (
                            <img
                              src={resolveMediaUrl(post.authorPhoto)}
                              alt={post.authorName}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0 mt-0.5"
                            />
                          ) : (
                            <span
                              aria-hidden="true"
                              className="w-9 h-9 rounded-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-xs font-semibold inline-flex items-center justify-center shrink-0 mt-0.5"
                            >
                              {authorInitials}
                            </span>
                          )}

                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-stone-950 dark:text-stone-50 group-hover:text-[#9a3412] dark:group-hover:text-[#ea8c55] line-clamp-1 transition-colors">
                              {post.title.trim() ||
                                post.templateData?.pollQuestion ||
                                post.templateData?.products?.[0]?.title ||
                                post.templateData?.documents?.[0]?.name ||
                                `${post.authorName}'s post`}
                            </p>
                            {post.excerpt && (
                              <p className="text-xs text-stone-500 dark:text-stone-400 line-clamp-1 mt-0.5">
                                {post.excerpt}
                              </p>
                            )}
                            <p className="text-[11px] text-stone-400 dark:text-stone-500 mt-1 tabular-nums">
                              {post.authorName} · {formatRelativeTime(post.publishedAt)}
                            </p>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="px-2.5 py-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  <span className="inline-flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                    <span>Recent Activity &amp; History</span>
                  </span>
                  {activities.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleClearAllActivities()}
                      className="text-[11px] font-semibold normal-case text-stone-500 hover:text-red-600 dark:text-stone-400 dark:hover:text-red-400 inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Clear all</span>
                    </button>
                  )}
                </div>

                {loadingHistory ? (
                  <div className="p-2 space-y-2">
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="h-11 rounded-xl bg-stone-100 dark:bg-stone-800/70 animate-pulse"
                      />
                    ))}
                  </div>
                ) : activities.length === 0 ? (
                  <div className="py-8 px-4 text-center space-y-1.5">
                    <History className="w-6 h-6 text-stone-400 mx-auto" />
                    <p className="text-sm font-medium text-stone-700 dark:text-stone-300">
                      No recent activity yet
                    </p>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      Your past searches and visited posts will appear here.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-stone-100 dark:divide-stone-800/80">
                    {activities.map((activity) => {
                      const isSearch = activity.type === 'search' && activity.queryText;
                      return (
                        <div
                          key={activity.id}
                          className="flex items-center justify-between gap-2 px-2 py-2 rounded-xl hover:bg-stone-100/80 dark:hover:bg-stone-800/70 transition-colors group"
                        >
                          {isSearch ? (
                            <button
                              type="button"
                              onClick={() => {
                                setQuery(activity.queryText);
                                inputRef.current?.focus();
                              }}
                              className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                            >
                              <span className="w-8 h-8 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400 inline-flex items-center justify-center shrink-0">
                                <Search className="w-3.5 h-3.5" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-stone-900 dark:text-stone-100 truncate group-hover:text-[#9a3412] dark:group-hover:text-[#ea8c55]">
                                  {activity.queryText}
                                </p>
                                <p className="text-[11px] text-stone-400 dark:text-stone-500">
                                  Searched · {formatRelativeTime(activity.createdAt)}
                                </p>
                              </div>
                            </button>
                          ) : (
                            <Link
                              href={activity.targetUrl || '/'}
                              onClick={onClose}
                              className="flex items-center gap-2.5 min-w-0 flex-1"
                            >
                              <span className="w-8 h-8 rounded-full bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55] inline-flex items-center justify-center shrink-0">
                                <Eye className="w-3.5 h-3.5" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-stone-900 dark:text-stone-100 truncate group-hover:text-[#9a3412] dark:group-hover:text-[#ea8c55]">
                                  {activity.targetTitle || activity.targetUrl}
                                </p>
                                <p className="text-[11px] text-stone-400 dark:text-stone-500">
                                  Viewed · {formatRelativeTime(activity.createdAt)}
                                </p>
                              </div>
                            </Link>
                          )}

                          <button
                            type="button"
                            onClick={() => void handleRemoveActivity(activity.id)}
                            aria-label="Remove from history"
                            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-200/70 dark:hover:bg-stone-700/70 shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default function Navbar() {
  const router = useRouter();
  const { user, authLoading, theme, toggleTheme, signOut, resolveMediaUrl } = useApp();
  const [searchPopoverOpen, setSearchPopoverOpen] = useState(false);
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const searchPopoverContainerRef = useRef<HTMLDivElement>(null);
  const mobileBarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!avatarMenuOpen && !notifMenuOpen && !searchPopoverOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(target)
      ) {
        setAvatarMenuOpen(false);
        setNotifMenuOpen(false);
      }
      if (
        searchPopoverContainerRef.current &&
        !searchPopoverContainerRef.current.contains(target) &&
        (!mobileBarRef.current || !mobileBarRef.current.contains(target))
      ) {
        setSearchPopoverOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAvatarMenuOpen(false);
        setNotifMenuOpen(false);
        setSearchPopoverOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [avatarMenuOpen, notifMenuOpen, searchPopoverOpen]);

  const initials =
    user?.displayName
      ?.split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'B';

  const handleLogout = async () => {
    setAvatarMenuOpen(false);
    await signOut();
    router.push('/');
  };

  const toggleSearch = () => {
    setAvatarMenuOpen(false);
    setNotifMenuOpen(false);
    setSearchPopoverOpen((v) => !v);
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-stone-200 dark:border-stone-800/90 bg-white/95 dark:bg-[#161922]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-12 flex items-center justify-between gap-2 sm:gap-4 relative">
          {/* Left: Social B Icon Logo */}
          <Link
            href="/"
            aria-label="Discover"
            className="group flex items-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9a3412] rounded-lg"
          >
            <img
              src={resolveMediaUrl(GENERATED_ASSETS.socialLogo)}
              alt="Logo"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover shadow-2xs transition-transform duration-150 group-hover:scale-[1.04]"
            />
          </Link>

          {/* Center: Desktop Icon Nav (Discover, Following, Newest, Trend, Search) + Search Popover touching nav bottom */}
          <div
            ref={searchPopoverContainerRef}
            className="flex-1 flex items-center justify-center min-w-0 h-full"
          >
            <Suspense
              fallback={
                <div className="hidden md:flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <div
                      key={i}
                      className="w-14 h-9 rounded-xl bg-stone-100 dark:bg-stone-800 animate-pulse"
                    />
                  ))}
                </div>
              }
            >
              <CenterNavIcons
                searchOpen={searchPopoverOpen}
                onToggleSearch={toggleSearch}
              />
            </Suspense>

            <SearchPopoverContent
              open={searchPopoverOpen}
              onClose={() => setSearchPopoverOpen(false)}
            />
          </div>

          {/* Right: Notifications + Avatar / Login */}
          <div className="flex items-center gap-2 shrink-0">
            {authLoading ? (
              <div className="flex items-center gap-2 shrink-0">
                <div className="w-8 h-8 rounded-full bg-stone-200/70 dark:bg-stone-800/70 animate-pulse shrink-0" />
                <div className="w-8 h-8 rounded-full bg-stone-200/70 dark:bg-stone-800/70 animate-pulse shrink-0" />
              </div>
            ) : user ? (
              <div ref={menuContainerRef} className="flex items-center gap-2 shrink-0">
                <NotificationBellMenu
                  open={notifMenuOpen}
                  onToggle={() => {
                    setAvatarMenuOpen(false);
                    setSearchPopoverOpen(false);
                    setNotifMenuOpen((open) => !open);
                  }}
                  onClose={() => setNotifMenuOpen(false)}
                />

                <DropdownMenu
                  open={avatarMenuOpen}
                  onOpenChange={(nextOpen) => {
                    if (nextOpen) {
                      setNotifMenuOpen(false);
                      setSearchPopoverOpen(false);
                    }
                    setAvatarMenuOpen(nextOpen);
                  }}
                >
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label={`Account menu for ${user.displayName}`}
                      className={`w-8 h-8 rounded-full overflow-hidden inline-flex items-center justify-center border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9a3412] ${
                        avatarMenuOpen
                          ? 'border-[#9a3412] dark:border-[#ea8c55] ring-2 ring-[#9a3412]/25 dark:ring-[#ea8c55]/25'
                          : 'border-stone-300 dark:border-stone-700 hover:border-[#9a3412] dark:hover:border-[#ea8c55]'
                      }`}
                    >
                      {user.photoUrl ? (
                        <img
                          src={user.photoUrl}
                          alt={user.displayName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="w-full h-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-xs font-bold inline-flex items-center justify-center">
                          {initials}
                        </span>
                      )}
                    </button>
                  </DropdownMenuTrigger>

                  <DropdownMenuContent align="end" sideOffset={8} className="w-64 p-0 overflow-hidden">
                    <DropdownMenuLabel className="px-4 py-3 border-b border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 font-normal">
                      <p className="text-sm font-semibold text-stone-950 dark:text-stone-50 truncate">
                        {user.displayName}
                      </p>
                      <p className="text-xs text-stone-500 dark:text-stone-400 truncate mt-0.5">
                        {user.email}
                      </p>
                    </DropdownMenuLabel>

                    <div className="p-1.5 space-y-0.5">
                      {user.isAdmin && (
                        <DropdownMenuItem asChild className="mb-1 justify-between bg-[#9a3412]/[0.07] dark:bg-[#ea8c55]/10 text-[#9a3412] dark:text-[#ea8c55] font-semibold">
                          <Link href="/admin">
                            <span className="flex items-center gap-2.5">
                              <ShieldCheck className="w-4 h-4 shrink-0" />
                              <span>Admin Panel</span>
                            </span>
                            <Badge className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0">
                              Admin
                            </Badge>
                          </Link>
                        </DropdownMenuItem>
                      )}

                      <DropdownMenuItem asChild className="text-sm py-2">
                        <Link href="/profile">
                          <User className="w-4 h-4 text-stone-500 dark:text-stone-400 shrink-0" />
                          <span>Profile</span>
                        </Link>
                      </DropdownMenuItem>

                      <DropdownMenuItem asChild className="text-sm py-2">
                        <Link href="/connections?tab=followers">
                          <Users className="w-4 h-4 text-stone-500 dark:text-stone-400 shrink-0" />
                          <span>Followers &amp; Following</span>
                        </Link>
                      </DropdownMenuItem>

                      <DropdownMenuItem asChild className="text-sm py-2">
                        <Link href="/analytics">
                          <BarChart3 className="w-4 h-4 text-stone-500 dark:text-stone-400 shrink-0" />
                          <span>Analytics</span>
                        </Link>
                      </DropdownMenuItem>

                      <DropdownMenuItem asChild className="text-sm py-2">
                        <Link href="/profile?tab=drafts">
                          <FileEdit className="w-4 h-4 text-stone-500 dark:text-stone-400 shrink-0" />
                          <span>Drafts</span>
                        </Link>
                      </DropdownMenuItem>

                      <DropdownMenuItem asChild className="text-sm py-2">
                        <Link href="/profile?tab=saved">
                          <Bookmark className="w-4 h-4 text-stone-500 dark:text-stone-400 shrink-0" />
                          <span>Saved Posts</span>
                        </Link>
                      </DropdownMenuItem>

                      <DropdownMenuItem asChild className="text-sm py-2">
                        <Link href="/settings">
                          <Settings className="w-4 h-4 text-stone-500 dark:text-stone-400 shrink-0" />
                          <span>Settings</span>
                        </Link>
                      </DropdownMenuItem>

                      <DropdownMenuItem
                        onSelect={(e) => {
                          e.preventDefault();
                          toggleTheme();
                        }}
                        className="justify-between text-sm py-2"
                      >
                        <span className="flex items-center gap-2.5">
                          {theme === 'dark' ? (
                            <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                          ) : (
                            <Moon className="w-4 h-4 text-stone-500 shrink-0" />
                          )}
                          <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
                        </span>
                        <Switch checked={theme === 'dark'} aria-hidden="true" tabIndex={-1} />
                      </DropdownMenuItem>
                    </div>

                    <DropdownMenuSeparator className="my-0" />

                    <div className="p-1.5">
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() => void handleLogout()}
                        className="text-sm font-medium py-2"
                      >
                        <LogOut className="w-4 h-4 shrink-0" />
                        <span>Logout</span>
                      </DropdownMenuItem>
                    </div>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  onClick={toggleTheme}
                  aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                >
                  {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </Button>
                <Button asChild size="sm">
                  <Link href="/auth?mode=login">Login</Link>
                </Button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Fixed Mobile Bottom Navigation Bar */}
      <div ref={mobileBarRef}>
        <Suspense fallback={null}>
          <MobileBottomNavIcons
            searchOpen={searchPopoverOpen}
            onToggleSearch={toggleSearch}
          />
        </Suspense>
      </div>
    </>
  );
}
