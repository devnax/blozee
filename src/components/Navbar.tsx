'use client';

import {
  BarChart3,
  Bell,
  Bookmark,
  Briefcase,
  Compass,
  Eye,
  FileEdit,
  FileText,
  GraduationCap,
  History,
  Loader2,
  LogOut,
  Moon,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sun,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { GENERATED_ASSETS } from '@/lib/constants';
import { formatRelativeTime, getPostPath } from '@/lib/sanitize';
import type { BlogPost, UserActivityItem } from '@/lib/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog';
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
import InlinePostComposer from './InlinePostComposer';
import NotificationBellMenu from './NotificationBellMenu';

const GUEST_HISTORY_KEY = 'blozee_guest_activity_history_v1';

const NAV_ITEMS = [
  { id: 'discover', label: 'Discover', href: '/', icon: Compass },
  { id: 'jobs', label: 'Jobs', href: '/jobs', icon: Briefcase },
  { id: 'course', label: 'Course', href: '/courses', icon: GraduationCap },
  { id: 'market', label: 'Market', href: '/market', icon: ShoppingBag },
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

function useActiveNavTab(searchOpen: boolean, notifOpen: boolean) {
  const pathname = usePathname();

  if (notifOpen) return 'notifications';
  if (searchOpen) return null;
  if (pathname === '/jobs' || pathname.startsWith('/jobs/')) return 'jobs';
  if (pathname === '/courses' || pathname.startsWith('/courses/')) return 'course';
  if (pathname === '/market' || pathname.startsWith('/market/')) return 'market';
  if (pathname === '/') return 'discover';
  return null;
}

function CenterNavIcons({
  searchOpen,
  notifOpen,
  unreadCount,
  onToggleNotifications,
}: {
  searchOpen: boolean;
  notifOpen: boolean;
  unreadCount: number;
  onToggleNotifications: () => void;
}) {
  const activeTab = useActiveNavTab(searchOpen, notifOpen);

  return (
    <nav
      aria-label="Primary navigation"
      className="hidden md:flex items-center justify-center gap-1 h-full"
    >
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const selected = activeTab === item.id;
        return (
          <div key={item.id} className="relative h-full flex items-center">
            <Link
              href={item.href}
              title={item.label}
              aria-label={item.label}
              aria-current={selected ? 'page' : undefined}
              className={`w-14 lg:w-16 h-10 inline-flex items-center justify-center rounded-xl transition-colors ${
                selected
                  ? 'text-[#9a3412] dark:text-[#ea8c55]'
                  : 'text-stone-600 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70'
              }`}
            >
              <Icon className="w-[21px] h-[21px]" strokeWidth={2.5} />
            </Link>
            {selected && (
              <span
                aria-hidden="true"
                className="absolute bottom-0 left-2 right-2 h-0.5 rounded-t-full bg-[#9a3412] dark:bg-[#ea8c55]"
              />
            )}
          </div>
        );
      })}

      <div className="relative h-full flex items-center">
        <button
          type="button"
          onClick={onToggleNotifications}
          title="Notifications"
          aria-label={
            unreadCount > 0
              ? `Notifications (${unreadCount} unread)`
              : 'Notifications'
          }
          aria-expanded={notifOpen}
          aria-haspopup="dialog"
          className={`relative w-14 lg:w-16 h-10 inline-flex items-center justify-center rounded-xl transition-colors ${
            notifOpen
              ? 'text-[#9a3412] dark:text-[#ea8c55] bg-[#9a3412]/10 dark:bg-[#ea8c55]/15'
              : 'text-stone-600 dark:text-stone-300 hover:text-stone-950 dark:hover:text-stone-50 hover:bg-stone-100/80 dark:hover:bg-stone-800/70'
          }`}
        >
          <Bell className="w-[21px] h-[21px]" strokeWidth={2.5} />
          {unreadCount > 0 && (
            <span className="absolute top-1.5 right-3 min-w-[16px] h-[16px] px-1 rounded-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-[10px] font-bold leading-none inline-flex items-center justify-center tabular-nums">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
        {notifOpen && (
          <span
            aria-hidden="true"
            className="absolute bottom-0 left-2 right-2 h-0.5 rounded-t-full bg-[#9a3412] dark:bg-[#ea8c55]"
          />
        )}
      </div>
    </nav>
  );
}

function MobileBottomNavIcons({
  searchOpen,
  notifOpen,
  unreadCount,
  onToggleNotifications,
}: {
  searchOpen: boolean;
  notifOpen: boolean;
  unreadCount: number;
  onToggleNotifications: () => void;
}) {
  const activeTab = useActiveNavTab(searchOpen, notifOpen);

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 border-t border-stone-200 dark:border-stone-800 bg-white/95 dark:bg-[#161922]/95 backdrop-blur-md px-2 grid grid-cols-5 items-center"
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
                : 'text-stone-600 dark:text-stone-300'
            }`}
          >
            {selected && (
              <span
                aria-hidden="true"
                className="absolute top-0 left-3 right-3 h-0.5 rounded-full bg-[#9a3412] dark:bg-[#ea8c55]"
              />
            )}
            <Icon className="w-5 h-5" strokeWidth={2.5} />
            <span className="text-[10px] font-semibold leading-none">{item.label}</span>
          </Link>
        );
      })}

      <button
        type="button"
        onClick={onToggleNotifications}
        aria-label="Notifications"
        aria-expanded={notifOpen}
        className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition-colors ${
          notifOpen
            ? 'text-[#9a3412] dark:text-[#ea8c55]'
            : 'text-stone-600 dark:text-stone-300'
        }`}
      >
        {notifOpen && (
          <span
            aria-hidden="true"
            className="absolute top-0 left-3 right-3 h-0.5 rounded-full bg-[#9a3412] dark:bg-[#ea8c55]"
          />
        )}
        <span className="relative">
          <Bell className="w-5 h-5" strokeWidth={2.5} />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-[9px] font-bold leading-none inline-flex items-center justify-center">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </span>
        <span className="text-[10px] font-semibold leading-none">Alerts</span>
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
      setActivities(
        readGuestHistory().filter(
          (item) => item.type === 'search' && item.queryText.trim().length > 0
        )
      );
      return;
    }
    setLoadingHistory(true);
    try {
      const res = await apiFetch('/api/activities?limit=25');
      if (res.ok) {
        const data = (await res.json()) as { activities?: UserActivityItem[] };
        setActivities(
          (data.activities || []).filter(
            (item) => item.type === 'search' && item.queryText.trim().length > 0
          )
        );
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
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Search posts"
          className="fixed inset-0 z-50 flex justify-end"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
          />

          {/* Right Slide-Over Search Drawer */}
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className="relative z-10 w-full max-w-md h-full bg-white dark:bg-[#161922] border-l border-stone-200 dark:border-stone-800 shadow-2xl flex flex-col"
          >
            {/* Header matching Notification drawer */}
            <div className="px-4 py-3.5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" strokeWidth={2.5} />
                <h2 className="text-base font-bold text-stone-950 dark:text-stone-50">
                  Search
                </h2>
              </div>

              <div className="flex items-center gap-1">
                {!trimmedQuery && activities.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => void handleClearAllActivities()}
                    className="h-7 px-2 text-xs text-stone-500 hover:text-red-600 dark:text-stone-400 dark:hover:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear all</span>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={onClose}
                  aria-label="Close search"
                  className="size-8 text-stone-500 dark:text-stone-400"
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>
            </div>

            {/* Search Input Bar */}
            <form
              onSubmit={handleSubmit}
              role="search"
              className="px-4 py-3 border-b border-stone-200/80 dark:border-stone-800 shrink-0"
            >
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-stone-500 absolute left-3.5 pointer-events-none" strokeWidth={2.5} />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search posts, topics, or writers..."
                  aria-label="Search posts, topics, or writers"
                  className="w-full pl-9 pr-9 py-2 text-sm rounded-full border border-stone-200 dark:border-stone-700/80 bg-[#f0f2f5]/70 dark:bg-[#0d0f14]/80 text-stone-900 dark:text-stone-100 placeholder:text-stone-500 dark:placeholder:text-stone-400 focus:outline-none focus:border-[#9a3412] dark:focus:border-[#ea8c55] transition-colors"
                />
                {query && (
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
                )}
              </div>
            </form>

            {/* Drawer Body: Matching Results OR Recent Searches */}
            <div className="flex-1 overflow-y-auto divide-y divide-stone-100 dark:divide-stone-800/80">
              {trimmedQuery ? (
                <>
                  <div className="px-4 py-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 bg-stone-50/60 dark:bg-[#101216]/60">
                    <span>Matching Results</span>
                    {loading && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#9a3412] dark:text-[#ea8c55]" />
                    )}
                  </div>

                  {loading && results.length === 0 ? (
                    <div className="p-4 space-y-2.5">
                      {[1, 2, 3].map((i) => (
                        <div
                          key={i}
                          className="h-14 rounded-xl bg-stone-100 dark:bg-stone-800/70 animate-pulse"
                        />
                      ))}
                    </div>
                  ) : results.length === 0 ? (
                    <div className="py-16 px-4 text-center text-sm text-stone-500 dark:text-stone-400">
                      No matching posts found for “{trimmedQuery}”.
                    </div>
                  ) : (
                    results.map((post) => {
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
                          className="flex items-start gap-3 px-4 py-3.5 hover:bg-stone-50 dark:hover:bg-stone-800/60 transition-colors group"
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
                    })
                  )}
                </>
              ) : (
                <>
                  <div className="px-4 py-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 bg-stone-50/60 dark:bg-[#101216]/60">
                    <span className="inline-flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                      <span>Recent Searches</span>
                    </span>
                  </div>

                  {loadingHistory ? (
                    <div className="p-4 space-y-2.5">
                      {[1, 2, 3].map((i) => (
                        <div
                          key={i}
                          className="h-12 rounded-xl bg-stone-100 dark:bg-stone-800/70 animate-pulse"
                        />
                      ))}
                    </div>
                  ) : activities.length === 0 ? (
                    <div className="py-16 px-4 text-center space-y-2">
                      <History className="w-8 h-8 text-stone-300 dark:text-stone-700 mx-auto" />
                      <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                        No recent searches yet
                      </p>
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        Your past searches will appear here.
                      </p>
                    </div>
                  ) : (
                    activities.map((activity) => (
                      <div
                        key={activity.id}
                        className="flex items-center justify-between gap-2 px-4 py-3 hover:bg-stone-50 dark:hover:bg-stone-800/60 transition-colors group"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setQuery(activity.queryText);
                            inputRef.current?.focus();
                          }}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left"
                        >
                          <span className="w-9 h-9 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400 inline-flex items-center justify-center shrink-0">
                            <Search className="w-4 h-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate group-hover:text-[#9a3412] dark:group-hover:text-[#ea8c55]">
                              {activity.queryText}
                            </p>
                            <p className="text-[11px] text-stone-400 dark:text-stone-500">
                              Searched · {formatRelativeTime(activity.createdAt)}
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleRemoveActivity(activity.id)}
                          aria-label="Remove from history"
                          className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-200/70 dark:hover:bg-stone-700/70 shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

export default function Navbar() {
  const router = useRouter();
  const { user, authLoading, theme, toggleTheme, signOut, unreadCount, resolveMediaUrl } = useApp();
  const [searchPopoverOpen, setSearchPopoverOpen] = useState(false);
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [createModalTemplate, setCreateModalTemplate] = useState<'post' | 'product' | 'jobs' | null>(null);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const mobileBarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!searchPopoverOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSearchPopoverOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [searchPopoverOpen]);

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
    setCreateMenuOpen(false);
    setNotifMenuOpen(false);
    setSearchPopoverOpen((v) => !v);
  };

  const toggleNotifications = () => {
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    setAvatarMenuOpen(false);
    setCreateMenuOpen(false);
    setSearchPopoverOpen(false);
    setNotifMenuOpen((v) => !v);
  };

  const handleOpenCreate = (target: 'post' | 'jobs' | 'course' | 'product') => {
    setCreateMenuOpen(false);
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    if (target === 'course') {
      router.push('/course/publish');
      return;
    }
    setCreateModalTemplate(target);
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-stone-200 dark:border-stone-800/90 bg-white/95 dark:bg-[#161922]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4 relative">
          {/* Left: Social B Icon Logo */}
          <div className="justify-self-start flex items-center">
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
          </div>

          {/* Center: Desktop Icon Nav (Discover, Jobs, Course, Market, Notifications) */}
          <div className="justify-self-center flex items-center justify-center min-w-0 h-full">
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
                notifOpen={notifMenuOpen}
                unreadCount={unreadCount}
                onToggleNotifications={toggleNotifications}
              />
            </Suspense>
          </div>

          {/* Right: Search Icon + Plus Create Dropdown + Profile Avatar */}
          <div className="justify-self-end flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleSearch}
              title="Search"
              aria-label="Search"
              aria-expanded={searchPopoverOpen}
              aria-haspopup="dialog"
              className={`w-9 h-9 rounded-full inline-flex items-center justify-center transition-colors ${
                searchPopoverOpen
                  ? 'bg-[#9a3412]/12 text-[#9a3412] dark:bg-[#ea8c55]/15 dark:text-[#ea8c55]'
                  : 'bg-stone-100/90 dark:bg-stone-800/80 text-stone-700 dark:text-stone-200 hover:bg-stone-200 dark:hover:bg-stone-700'
              }`}
            >
              <Search className="w-[18px] h-[18px]" strokeWidth={2.5} />
            </button>

            <DropdownMenu
              open={createMenuOpen}
              onOpenChange={(nextOpen) => {
                if (nextOpen) {
                  setAvatarMenuOpen(false);
                  setNotifMenuOpen(false);
                  setSearchPopoverOpen(false);
                }
                setCreateMenuOpen(nextOpen);
              }}
            >
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  title="Create"
                  aria-label="Create new content"
                  className={`w-9 h-9 rounded-full inline-flex items-center justify-center transition-colors ${
                    createMenuOpen
                      ? 'bg-[#9a3412] text-white dark:bg-[#ea8c55] dark:text-stone-950'
                      : 'bg-stone-100/90 dark:bg-stone-800/80 text-stone-700 dark:text-stone-200 hover:bg-stone-200 dark:hover:bg-stone-700'
                  }`}
                >
                  <Plus className="w-[19px] h-[19px]" strokeWidth={2.7} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={8} className="w-52 p-1.5">
                <DropdownMenuLabel className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 px-2.5 py-1.5">
                  Create New
                </DropdownMenuLabel>
                <DropdownMenuItem
                  onSelect={() => handleOpenCreate('post')}
                  className="text-sm py-2 cursor-pointer"
                >
                  <FileText className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55] shrink-0" strokeWidth={2.3} />
                  <span>New Post</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => handleOpenCreate('jobs')}
                  className="text-sm py-2 cursor-pointer"
                >
                  <Briefcase className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" strokeWidth={2.3} />
                  <span>Job Opportunity</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => handleOpenCreate('course')}
                  className="text-sm py-2 cursor-pointer"
                >
                  <GraduationCap className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" strokeWidth={2.3} />
                  <span>Educational Course</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => handleOpenCreate('product')}
                  className="text-sm py-2 cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" strokeWidth={2.3} />
                  <span>Product Listing</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {authLoading ? (
              <div className="w-9 h-9 rounded-full bg-stone-200/70 dark:bg-stone-800/70 animate-pulse shrink-0" />
            ) : user ? (
              <div ref={menuContainerRef} className="flex items-center shrink-0">
                <DropdownMenu
                  open={avatarMenuOpen}
                  onOpenChange={(nextOpen) => {
                    if (nextOpen) {
                      setNotifMenuOpen(false);
                      setCreateMenuOpen(false);
                      setSearchPopoverOpen(false);
                    }
                    setAvatarMenuOpen(nextOpen);
                  }}
                >
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label={`Account menu for ${user.displayName}`}
                      className={`w-9 h-9 rounded-full overflow-hidden inline-flex items-center justify-center border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9a3412] ${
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
                        <Link href="/followers">
                          <Users className="w-4 h-4 text-stone-500 dark:text-stone-400 shrink-0" />
                          <span>Followers &amp; Following</span>
                        </Link>
                      </DropdownMenuItem>

                      <DropdownMenuItem asChild className="text-sm py-2">
                        <Link href="/u/analytics">
                          <BarChart3 className="w-4 h-4 text-stone-500 dark:text-stone-400 shrink-0" />
                          <span>Analytics</span>
                        </Link>
                      </DropdownMenuItem>

                      <DropdownMenuItem asChild className="text-sm py-2">
                        <Link href="/drafts">
                          <FileEdit className="w-4 h-4 text-stone-500 dark:text-stone-400 shrink-0" />
                          <span>Drafts</span>
                        </Link>
                      </DropdownMenuItem>

                      <DropdownMenuItem asChild className="text-sm py-2">
                        <Link href="/u/saved">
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
                <Button asChild size="sm">
                  <Link href="/auth?mode=login">Login</Link>
                </Button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Right Search Slide-Over Drawer */}
      <SearchPopoverContent
        open={searchPopoverOpen}
        onClose={() => setSearchPopoverOpen(false)}
      />

      {/* Right Notification Slide-Over Drawer */}
      <NotificationBellMenu
        open={notifMenuOpen}
        onClose={() => setNotifMenuOpen(false)}
      />

      {/* Quick Create Dialog triggered from '+' dropdown */}
      <Dialog
        open={Boolean(createModalTemplate)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setCreateModalTemplate(null);
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="sm:max-w-2xl max-h-[90vh] overflow-y-auto p-0 border-0 bg-transparent dark:bg-transparent shadow-none gap-0 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
        >
          <DialogTitle className="sr-only">
            {createModalTemplate === 'jobs'
              ? 'Post a Job Opportunity'
              : createModalTemplate === 'product'
                ? 'Create Product Listing'
                : 'Create New Post'}
          </DialogTitle>
          {createModalTemplate && (
            <InlinePostComposer
              key={createModalTemplate}
              initialTemplate={createModalTemplate}
              defaultExpanded
              hideCourseTemplate
              onCreated={(created) => {
                setCreateModalTemplate(null);
                router.push(getPostPath(created));
              }}
              onCancelEdit={() => setCreateModalTemplate(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Fixed Mobile Bottom Navigation Bar */}
      <div ref={mobileBarRef}>
        <Suspense fallback={null}>
          <MobileBottomNavIcons
            searchOpen={searchPopoverOpen}
            notifOpen={notifMenuOpen}
            unreadCount={unreadCount}
            onToggleNotifications={toggleNotifications}
          />
        </Suspense>
      </div>
    </>
  );
}
