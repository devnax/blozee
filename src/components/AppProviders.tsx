'use client';

import React, {
  Component,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Bell, Heart, MessageSquare, UserPlus, X } from 'lucide-react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'motion/react';
import { resolveAssetToR2Url } from '@/lib/constants';
import type { AuthUser, BlogPost, UserNotification } from '@/lib/types';

interface ToastAlert {
  id: number;
  type: UserNotification['type'];
  title: string;
  body: string;
  href: string;
  actionLabel: string;
}

interface AppContextValue {
  user: AuthUser | null;
  authLoading: boolean;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  setAuthSession: (user: AuthUser | null, token?: string | null) => void;
  refreshUser: () => Promise<void>;
  signOut: () => Promise<void>;
  apiFetch: (input: string, init?: RequestInit) => Promise<Response>;
  notifications: UserNotification[];
  trendingPosts: BlogPost[];
  unreadCount: number;
  notificationsHasMore: boolean;
  loadingMoreNotifications: boolean;
  refreshActivity: () => Promise<void>;
  loadMoreNotifications: () => Promise<void>;
  markNotificationRead: (id: number) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  deleteNotification: (id: number) => Promise<void>;
  pushPermission: NotificationPermission | 'unsupported';
  requestPushPermission: () => Promise<NotificationPermission | 'unsupported'>;
  resolveMediaUrl: (url: string) => string;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProviders');
  }
  return ctx;
}

class AppErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#f0f2f5] dark:bg-[#0d0f14] text-stone-900 dark:text-stone-100">
          <div className="max-w-md w-full border border-stone-200 dark:border-stone-800 rounded-xl p-8 bg-white dark:bg-[#161922]">
            <h2 className="text-2xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-sm text-stone-600 dark:text-stone-400 mb-6">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function AppProviders({
  children,
  r2AssetBaseUrl = null,
}: {
  children: React.ReactNode;
  r2AssetBaseUrl?: string | null;
}) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [serverUnreadCount, setServerUnreadCount] = useState(0);
  const [notificationsHasMore, setNotificationsHasMore] = useState(false);
  const [loadingMoreNotifications, setLoadingMoreNotifications] = useState(false);
  const [trendingPosts, setTrendingPosts] = useState<BlogPost[]>([]);
  const [toasts, setToasts] = useState<ToastAlert[]>([]);
  const [pushPermission, setPushPermission] = useState<
    NotificationPermission | 'unsupported'
  >('unsupported');

  const tokenRef = useRef<string | null>(null);
  const seenNotifIdsRef = useRef<Set<number>>(new Set());
  const initialLoadRef = useRef(true);

  const apiFetch = useCallback((input: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set('X-Requested-With', 'XMLHttpRequest');
    if (tokenRef.current) {
      headers.set('Authorization', `Bearer ${tokenRef.current}`);
    }
    return fetch(input, {
      ...init,
      headers,
      credentials: 'include',
    });
  }, []);

  useEffect(() => {
    const isDark = document.documentElement.classList.contains('dark');
    setTheme(isDark ? 'dark' : 'light');
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setPushPermission(window.Notification.permission);
    }
  }, []);

  useEffect(() => {
    const tryChunkRecovery = () => {
      try {
        const key = 'blozee-chunk-reload-at';
        const lastReload = Number(sessionStorage.getItem(key) || '0');
        const now = Date.now();
        if (!Number.isFinite(lastReload) || now - lastReload > 15000) {
          sessionStorage.setItem(key, String(now));
          window.location.reload();
        }
      } catch {
        // Ignore storage access errors in restricted frames
      }
    };

    const handleWindowError = (event: ErrorEvent) => {
      const msg = String(event.message || '');
      const file = String(event.filename || '');
      const isStaticChunk = file.includes('/_next/static/');
      const isChunkSyntax =
        msg.includes("Unexpected token '<'") || msg.includes('ChunkLoadError');
      if (isStaticChunk || (isChunkSyntax && file.includes(window.location.origin))) {
        tryChunkRecovery();
      }
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason as { name?: string; message?: string } | undefined;
      const name = String(reason?.name || '');
      const msg = String(reason?.message || '');
      if (name === 'ChunkLoadError' || msg.includes('Loading chunk')) {
        tryChunkRecovery();
      }
    };

    window.addEventListener('error', handleWindowError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);
    return () => {
      window.removeEventListener('error', handleWindowError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      document.documentElement.classList.toggle('dark', next === 'dark');
      try {
        localStorage.setItem('monograph-theme', next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const setAuthSession = useCallback(
    (nextUser: AuthUser | null, token?: string | null) => {
      if (token !== undefined) {
        tokenRef.current = token;
      }
      setUser(nextUser);
    },
    []
  );

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiFetch('/api/auth/me');
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          user?: AuthUser | null;
          token?: string | null;
        };
        if (data.token) tokenRef.current = data.token;
        setUser(data.user ?? null);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const signOut = useCallback(async () => {
    try {
      await apiFetch('/api/auth/me', { method: 'DELETE' });
    } finally {
      tokenRef.current = null;
      seenNotifIdsRef.current.clear();
      setNotifications([]);
      setToasts([]);
      setUser(null);
    }
  }, [apiFetch]);

  const refreshActivity = useCallback(async () => {
    try {
      const res = await apiFetch('/api/notifications?limit=20&offset=0&trending=1');
      if (!res.ok) return;
      const data = (await res.json()) as {
        notifications: UserNotification[];
        unreadCount?: number;
        hasMore?: boolean;
        trending: BlogPost[];
      };

      const incoming = data.notifications || [];
      setTrendingPosts(data.trending || []);
      if (typeof data.unreadCount === 'number') {
        setServerUnreadCount(data.unreadCount);
      }
      setNotifications((prev) => {
        if (prev.length <= 20) {
          setNotificationsHasMore(Boolean(data.hasMore));
          return incoming;
        }
        const incomingIds = new Set(incoming.map((n) => n.id));
        const tail = prev.filter((n) => !incomingIds.has(n.id));
        return [...incoming, ...tail];
      });

      if (initialLoadRef.current) {
        for (const item of incoming) {
          seenNotifIdsRef.current.add(item.id);
        }
        initialLoadRef.current = false;
        return;
      }

      const freshUnread = incoming.filter(
        (n) => !n.read && !seenNotifIdsRef.current.has(n.id)
      );
      for (const item of incoming) {
        seenNotifIdsRef.current.add(item.id);
      }

      if (freshUnread.length > 0) {
        const latest = freshUnread[0];
        let title = `${latest.actorName} liked your post`;
        let body = latest.postTitle;
        let href = latest.postId || latest.postSlug
          ? `/${latest.postType || 'feed'}/${latest.postSlug || latest.postId}`
          : '/';
        let actionLabel = 'View post';

        if (latest.type === 'comment') {
          title = `${latest.actorName} commented on your post`;
          body = `${latest.postTitle}${latest.excerpt ? ` — "${latest.excerpt}"` : ''}`;
        } else if (latest.type === 'repost') {
          title = `${latest.actorName} reposted your post`;
          body = latest.postTitle || latest.excerpt || 'See the reposted post';
        } else if (latest.type === 'follow') {
          title = `${latest.actorName} started following you`;
          body = 'You have a new follower on blozee.';
          href = latest.actorUsername ? `/u/${latest.actorUsername}` : '/followers';
          actionLabel = 'View profile';
        }

        const toastId = latest.id;
        setToasts((prev) => [
          {
            id: toastId,
            type: latest.type,
            title,
            body,
            href,
            actionLabel,
          },
          ...prev.filter((t) => t.id !== toastId).slice(0, 2),
        ]);

        setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== toastId));
        }, 6500);

        if (
          user?.pushNotificationsEnabled &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          window.Notification.permission === 'granted'
        ) {
          try {
            new window.Notification(title, { body });
          } catch {
            // Browser may block Notification constructor in sandboxed iframes
          }
        }
      }
    } catch {
      // Quietly ignore transient polling error
    }
  }, [apiFetch, user?.pushNotificationsEnabled]);

  useEffect(() => {
    if (authLoading || !user?.id) return;
    initialLoadRef.current = true;
    seenNotifIdsRef.current.clear();
    void refreshActivity();
    const timer = setInterval(() => {
      void refreshActivity();
    }, 15000);
    return () => clearInterval(timer);
  }, [authLoading, refreshActivity, user?.id]);

  const loadMoreNotifications = useCallback(async () => {
    if (loadingMoreNotifications || !notificationsHasMore || !user?.id) return;
    setLoadingMoreNotifications(true);
    try {
      const res = await apiFetch(
        `/api/notifications?limit=20&offset=${notifications.length}`
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        notifications: UserNotification[];
        hasMore?: boolean;
        unreadCount?: number;
      };
      const incoming = data.notifications || [];
      if (typeof data.unreadCount === 'number') {
        setServerUnreadCount(data.unreadCount);
      }
      setNotificationsHasMore(Boolean(data.hasMore));
      if (incoming.length > 0) {
        setNotifications((prev) => {
          const existingIds = new Set(prev.map((n) => n.id));
          return [...prev, ...incoming.filter((n) => !existingIds.has(n.id))];
        });
      }
    } finally {
      setLoadingMoreNotifications(false);
    }
  }, [apiFetch, loadingMoreNotifications, notifications.length, notificationsHasMore, user?.id]);

  const markNotificationRead = useCallback(
    async (id: number) => {
      setNotifications((prev) =>
        prev.map((n) => {
          if (n.id === id && !n.read) {
            setServerUnreadCount((c) => Math.max(0, c - 1));
            return { ...n, read: true };
          }
          return n;
        })
      );
      await apiFetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notificationId: id }),
      });
    },
    [apiFetch]
  );

  const markAllNotificationsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setServerUnreadCount(0);
    await apiFetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markAll: true }),
    });
  }, [apiFetch]);

  const deleteNotification = useCallback(
    async (id: number) => {
      setNotifications((prev) => {
        const target = prev.find((n) => n.id === id);
        if (target && !target.read) {
          setServerUnreadCount((c) => Math.max(0, c - 1));
        }
        return prev.filter((n) => n.id !== id);
      });
      await apiFetch('/api/notifications', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notificationId: id }),
      });
    },
    [apiFetch]
  );

  const requestPushPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPushPermission('unsupported');
      return 'unsupported';
    }
    const result = await window.Notification.requestPermission();
    setPushPermission(result);
    if (user) {
      await apiFetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pushNotificationsEnabled: result === 'granted' }),
      });
      await refreshUser();
    }
    return result;
  }, [apiFetch, refreshUser, user]);

  const resolveMediaUrl = useCallback(
    (url: string) => resolveAssetToR2Url(url, r2AssetBaseUrl),
    [r2AssetBaseUrl]
  );

  const unreadCount = Math.max(
    serverUnreadCount,
    notifications.filter((n) => !n.read).length
  );

  return (
    <AppErrorBoundary>
      <AppContext.Provider
        value={{
          user,
          authLoading,
          theme,
          toggleTheme,
          setAuthSession,
          refreshUser,
          signOut,
          apiFetch,
          notifications,
          trendingPosts,
          unreadCount,
          notificationsHasMore,
          loadingMoreNotifications,
          refreshActivity,
          loadMoreNotifications,
          markNotificationRead,
          markAllNotificationsRead,
          deleteNotification,
          pushPermission,
          requestPushPermission,
          resolveMediaUrl,
        }}
      >
        {children}

        <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-3 max-w-sm w-full pointer-events-none px-4 sm:px-0">
          <AnimatePresence>
            {toasts.map((toast) => (
              <motion.div
                key={toast.id}
                initial={{ opacity: 0, y: 14, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98 }}
                transition={{ duration: 0.18 }}
                className="pointer-events-auto border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] shadow-lg rounded-xl p-4 flex items-start gap-3"
              >
                {toast.type === 'like' ? (
                  <Heart className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55] shrink-0 mt-0.5" />
                ) : toast.type === 'comment' ? (
                  <MessageSquare className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55] shrink-0 mt-0.5" />
                ) : toast.type === 'follow' ? (
                  <UserPlus className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <Bell className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55] shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                    {toast.title}
                  </p>
                  <p className="text-xs text-stone-600 dark:text-stone-400 line-clamp-2 mt-0.5">
                    {toast.body}
                  </p>
                  <Link
                    href={toast.href}
                    onClick={() =>
                      setToasts((prev) => prev.filter((t) => t.id !== toast.id))
                    }
                    className="inline-block text-xs font-medium text-[#9a3412] dark:text-[#ea8c55] mt-2 hover:underline"
                  >
                    {toast.actionLabel}
                  </Link>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() =>
                    setToasts((prev) => prev.filter((t) => t.id !== toast.id))
                  }
                  className="text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </AppContext.Provider>
    </AppErrorBoundary>
  );
}
