'use client';

import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Ban,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Flag,
  Flame,
  Heart,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  Moon,
  PenLine,
  RefreshCw,
  Repeat2,
  RotateCcw,
  Search,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Sun,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import ConfirmDeleteModal from '@/components/ConfirmDeleteModal';
import EditPostDialog from '@/components/EditPostDialog';
import { GENERATED_ASSETS } from '@/lib/constants';
import { formatRelativeTime } from '@/lib/sanitize';
import type {
  AdminDashboardBundle,
  AdminPostRow,
  AdminReportRow,
  AdminUserRow,
  BlogPost,
} from '@/lib/types';

export type AdminMenu =
  | 'dashboard'
  | 'posts'
  | 'comments'
  | 'users'
  | 'reports'
  | 'activity'
  | 'settings';

type DeleteTarget =
  | { kind: 'post'; id: number; label: string }
  | { kind: 'bulk_posts'; ids: number[]; label: string }
  | { kind: 'user'; id: number; label: string }
  | { kind: 'comment'; id: number; label: string }
  | { kind: 'bulk_comments'; ids: number[]; label: string }
  | { kind: 'report'; id: number; label: string };

interface DeliveryConfig {
  configured: boolean;
  channel: string;
}

interface StorageConfig {
  configured: boolean;
  mode: 'binding' | 's3' | 'none';
  publicBaseUrl: string | null;
  missingVars: string[];
}

function getInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'A'
  );
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<string | number | boolean>>) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

type DateWindowFilter = 'all' | '24h' | '7d' | '30d';

function matchesDateWindow(isoDate: string, windowFilter: DateWindowFilter): boolean {
  if (windowFilter === 'all') return true;
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return true;
  const ageMs = Date.now() - parsed;
  if (windowFilter === '24h') return ageMs <= 24 * 60 * 60 * 1000;
  if (windowFilter === '7d') return ageMs <= 7 * 24 * 60 * 60 * 1000;
  return ageMs <= 30 * 24 * 60 * 60 * 1000;
}

const MENU_TITLES: Record<AdminMenu, { label: string; subtitle: string }> = {
  dashboard: {
    label: 'Dashboard',
    subtitle: 'Platform health, readership trends, and key performance metrics',
  },
  posts: {
    label: 'Posts',
    subtitle: 'Publish, draft, bulk moderate, and edit all essays',
  },
  comments: {
    label: 'Comments',
    subtitle: 'Inspect community discussions and moderate or bulk-remove replies',
  },
  users: {
    label: 'Users',
    subtitle: 'Verify accounts, suspend abusers, reset MFA, and edit profiles',
  },
  reports: {
    label: 'Reports',
    subtitle: 'Moderation queue for flagged essays & comments plus CSV analytics exports',
  },
  activity: {
    label: 'Activity Log',
    subtitle: 'Live engagement stream and administrator signup email delivery logs',
  },
  settings: {
    label: 'Settings',
    subtitle: 'Alert recipients, delivery configuration, and server cache controls',
  },
};

interface CachedAdminOverview {
  bundle: AdminDashboardBundle;
  deliveryConfig: DeliveryConfig;
  storageConfig: StorageConfig;
  fetchedAt: number;
}

const adminOverviewCache = new Map<number, CachedAdminOverview>();

export default function AdminDashboardClient({
  section = 'dashboard',
}: {
  section?: AdminMenu;
}) {
  const router = useRouter();
  const {
    user,
    authLoading,
    theme,
    toggleTheme,
    signOut,
    apiFetch,
    resolveMediaUrl,
  } = useApp();

  const activeMenu: AdminMenu = section;
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [days, setDays] = useState<7 | 14 | 30>(14);
  const initialCached = adminOverviewCache.get(14);
  const [bundle, setBundle] = useState<AdminDashboardBundle | null>(
    initialCached?.bundle ?? null
  );
  const [deliveryConfig, setDeliveryConfig] = useState<DeliveryConfig>(
    initialCached?.deliveryConfig ?? {
      configured: false,
      channel: 'none',
    }
  );
  const [storageConfig, setStorageConfig] = useState<StorageConfig>(
    initialCached?.storageConfig ?? {
      configured: false,
      mode: 'none',
      publicBaseUrl: null,
      missingVars: [],
    }
  );
  const [loading, setLoading] = useState(!initialCached);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [hoveredChartIdx, setHoveredChartIdx] = useState<number | null>(null);
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null);

  const handleOpenEditPost = async (postId: number) => {
    try {
      const res = await apiFetch(`/api/posts/${postId}`);
      if (!res.ok) return;
      const data = (await res.json()) as { post?: BlogPost };
      if (data.post) setEditingPost(data.post);
    } catch {
      // Ignore fetch errors
    }
  };

  // Filters & Selection
  const [globalSearch, setGlobalSearch] = useState('');

  // Posts filters
  const [postQuery, setPostQuery] = useState('');
  const [postStatusFilter, setPostStatusFilter] = useState<'all' | 'published' | 'draft'>(
    'all'
  );
  const [postAuthorFilter, setPostAuthorFilter] = useState<string>('all');
  const [postEngagementFilter, setPostEngagementFilter] = useState<
    'all' | 'has_views' | 'has_likes' | 'has_comments' | 'no_engagement'
  >('all');
  const [postSort, setPostSort] = useState<
    'newest' | 'oldest' | 'most_views' | 'most_likes' | 'most_comments' | 'title_az'
  >('newest');
  const [selectedPostIds, setSelectedPostIds] = useState<number[]>([]);

  // Users filters
  const [userQuery, setUserQuery] = useState('');
  const [userProviderFilter, setUserProviderFilter] = useState<'all' | 'email' | 'google'>(
    'all'
  );
  const [userStatusFilter, setUserStatusFilter] = useState<
    'all' | 'verified' | 'unverified' | 'mfa_on' | 'mfa_off' | 'suspended' | 'active'
  >('all');
  const [userActivityFilter, setUserActivityFilter] = useState<
    'all' | 'admins' | 'writers' | 'no_posts' | 'has_followers'
  >('all');
  const [userSort, setUserSort] = useState<
    'newest' | 'oldest' | 'most_views' | 'most_posts' | 'most_followers' | 'name_az'
  >('newest');

  // Comments filters
  const [commentQuery, setCommentQuery] = useState('');
  const [commentPostFilter, setCommentPostFilter] = useState<string>('all');
  const [commentAuthorFilter, setCommentAuthorFilter] = useState<string>('all');
  const [commentDateFilter, setCommentDateFilter] = useState<DateWindowFilter>('all');
  const [commentSort, setCommentSort] = useState<'newest' | 'oldest' | 'longest'>('newest');
  const [selectedCommentIds, setSelectedCommentIds] = useState<number[]>([]);

  // Reports filters
  const [reportFilter, setReportFilter] = useState<
    'open' | 'resolved' | 'dismissed' | 'all'
  >('open');
  const [reportTargetFilter, setReportTargetFilter] = useState<'all' | 'post' | 'comment'>(
    'all'
  );
  const [reportReasonFilter, setReportReasonFilter] = useState<string>('all');
  const [reportSort, setReportSort] = useState<'newest' | 'oldest'>('newest');
  const [reportQuery, setReportQuery] = useState('');
  const [reportNotes, setReportNotes] = useState<Record<number, string>>({});

  // Activity Log filters
  const [activityQuery, setActivityQuery] = useState('');
  const [activityTypeFilter, setActivityTypeFilter] = useState<
    'all' | 'like' | 'comment' | 'follow'
  >('all');
  const [activityDateFilter, setActivityDateFilter] = useState<DateWindowFilter>('all');

  const [alertLogQuery, setAlertLogQuery] = useState('');
  const [alertLogStatusFilter, setAlertLogStatusFilter] = useState<
    'all' | 'sent' | 'disabled' | 'not_configured' | 'failed'
  >('all');
  const [alertLogProviderFilter, setAlertLogProviderFilter] = useState<
    'all' | 'email' | 'google'
  >('all');

  // Action busy & modals
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Edit User modal
  const [editingUser, setEditingUser] = useState<AdminUserRow | null>(null);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [savingUserEdit, setSavingUserEdit] = useState(false);

  // Settings / Signup Email Alert state
  const [alertEnabled, setAlertEnabled] = useState(true);
  const [alertRecipient, setAlertRecipient] = useState('');
  const [savingAlerts, setSavingAlerts] = useState(false);
  const [testingAlerts, setTestingAlerts] = useState(false);
  const [flushingCache, setFlushingCache] = useState(false);
  const [migratingR2, setMigratingR2] = useState(false);

  const loadDashboard = useCallback(
    async (silent = false) => {
      if (!user?.isAdmin) {
        setLoading(false);
        return;
      }
      const cached = adminOverviewCache.get(days);
      if (cached && !silent) {
        setBundle(cached.bundle);
        setDeliveryConfig(cached.deliveryConfig);
        setStorageConfig(cached.storageConfig);
        setAlertEnabled(cached.bundle.signupAlertSettings.signupEmailAlertEnabled);
        setAlertRecipient(cached.bundle.signupAlertSettings.signupAlertRecipient);
        setLoading(false);
        setRefreshing(true);
      } else if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const res = await apiFetch(`/api/admin/overview?days=${days}`);
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error || 'Failed to load admin overview.');
        }
        const data = (await res.json()) as AdminDashboardBundle & {
          deliveryConfig: { configured: boolean; channel?: string; activeChannel?: string };
          storageConfig?: StorageConfig;
        };
        const nextBundle: AdminDashboardBundle = {
          kpis: data.kpis,
          dailySeries: data.dailySeries,
          categoryBreakdown: data.categoryBreakdown,
          users: data.users,
          posts: data.posts,
          comments: data.comments,
          reports: data.reports || [],
          recentActivity: data.recentActivity || [],
          signupAlertSettings: data.signupAlertSettings,
          signupAlertLogs: data.signupAlertLogs,
        };
        const nextDelivery: DeliveryConfig = {
          configured: Boolean(data.deliveryConfig?.configured),
          channel:
            data.deliveryConfig?.activeChannel ||
            data.deliveryConfig?.channel ||
            'none',
        };
        const nextStorage: StorageConfig = data.storageConfig || {
          configured: false,
          mode: 'none',
          publicBaseUrl: null,
          missingVars: [],
        };
        adminOverviewCache.set(days, {
          bundle: nextBundle,
          deliveryConfig: nextDelivery,
          storageConfig: nextStorage,
          fetchedAt: Date.now(),
        });
        setBundle(nextBundle);
        setDeliveryConfig(nextDelivery);
        setStorageConfig(nextStorage);
        setAlertEnabled(data.signupAlertSettings.signupEmailAlertEnabled);
        setAlertRecipient(data.signupAlertSettings.signupAlertRecipient);
      } catch (err) {
        setFeedback({
          type: 'err',
          text: err instanceof Error ? err.message : 'Unable to load admin data.',
        });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [apiFetch, days, user?.isAdmin]
  );

  useEffect(() => {
    if (!authLoading) {
      void loadDashboard(false);
    }
  }, [authLoading, loadDashboard]);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  // Sync top global search with the current route's search filter
  const handleGlobalSearchChange = (value: string) => {
    setGlobalSearch(value);
    if (activeMenu === 'posts') setPostQuery(value);
    if (activeMenu === 'users') setUserQuery(value);
    if (activeMenu === 'comments') setCommentQuery(value);
    if (activeMenu === 'reports') setReportQuery(value);
    if (activeMenu === 'activity') {
      setActivityQuery(value);
      setAlertLogQuery(value);
    }
  };

  // Post actions
  const handleTogglePostStatus = async (post: AdminPostRow) => {
    const nextStatus = post.status === 'published' ? 'draft' : 'published';
    setBusyKey(`post-status-${post.id}`);
    try {
      const res = await apiFetch('/api/admin/posts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId: post.id, status: nextStatus }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || 'Unable to update post status.');
      }
      showToast(
        'ok',
        `"${post.title}" is now ${nextStatus === 'published' ? 'Published' : 'Draft'}.`
      );
      await loadDashboard(true);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to update post.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleBulkPostStatus = async (status: 'published' | 'draft') => {
    if (selectedPostIds.length === 0) return;
    setBusyKey('bulk-posts');
    try {
      const res = await apiFetch('/api/admin/posts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postIds: selectedPostIds, status }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || 'Bulk update failed.');
      }
      showToast(
        'ok',
        `Updated ${selectedPostIds.length} essays to ${status === 'published' ? 'Published' : 'Draft'}.`
      );
      setSelectedPostIds([]);
      await loadDashboard(true);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Bulk update failed.');
    } finally {
      setBusyKey(null);
    }
  };

  // User actions
  const handleToggleVerifyUser = async (target: AdminUserRow) => {
    setBusyKey(`user-verify-${target.id}`);
    try {
      const next = !target.emailVerified;
      const res = await apiFetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: target.id, emailVerified: next }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || 'Unable to update verification.');
      }
      showToast(
        'ok',
        `${target.displayName} marked as ${next ? 'Verified' : 'Unverified'}.`
      );
      await loadDashboard(true);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleSuspendUser = async (target: AdminUserRow) => {
    setBusyKey(`user-suspend-${target.id}`);
    try {
      const next = !target.isSuspended;
      const res = await apiFetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: target.id, isSuspended: next }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || 'Unable to update suspension status.');
      }
      showToast(
        'ok',
        next
          ? `Suspended ${target.displayName}. Their active sessions are now blocked.`
          : `Restored access for ${target.displayName}.`
      );
      await loadDashboard(true);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleResetUserMfa = async (target: AdminUserRow) => {
    setBusyKey(`user-mfa-${target.id}`);
    try {
      const res = await apiFetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: target.id, mfaEnabled: false }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || 'Unable to reset MFA.');
      }
      showToast('ok', `Two-factor authentication disabled for ${target.displayName}.`);
      await loadDashboard(true);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'MFA reset failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSavingUserEdit(true);
    try {
      const res = await apiFetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: editingUser.id,
          displayName: editDisplayName.trim(),
          bio: editBio.trim(),
        }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || 'Unable to update user profile.');
      }
      setEditingUser(null);
      showToast('ok', `Updated profile details for ${editDisplayName.trim()}.`);
      await loadDashboard(true);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Profile update failed.');
    } finally {
      setSavingUserEdit(false);
    }
  };

  // Report moderation actions
  const handleModerateReport = async (
    report: AdminReportRow,
    status: 'open' | 'resolved' | 'dismissed',
    action: 'none' | 'unpublish_post' | 'delete_post' | 'delete_comment' = 'none'
  ) => {
    setBusyKey(`report-${report.id}`);
    try {
      const adminNote = reportNotes[report.id] ?? report.adminNote;
      const res = await apiFetch('/api/admin/reports', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportId: report.id,
          status,
          action,
          adminNote,
        }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || 'Moderation update failed.');
      }
      showToast('ok', `Report #${report.id} updated (${status}).`);
      await loadDashboard(true);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Moderation failed.');
    } finally {
      setBusyKey(null);
    }
  };

  // Delete handler
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      let endpoint = '/api/admin/posts';
      let payload: Record<string, unknown> = {};
      if (deleteTarget.kind === 'post') {
        endpoint = '/api/admin/posts';
        payload = { postId: deleteTarget.id };
      } else if (deleteTarget.kind === 'bulk_posts') {
        endpoint = '/api/admin/posts';
        payload = { postIds: deleteTarget.ids };
      } else if (deleteTarget.kind === 'user') {
        endpoint = '/api/admin/users';
        payload = { userId: deleteTarget.id };
      } else if (deleteTarget.kind === 'comment') {
        endpoint = '/api/admin/comments';
        payload = { commentId: deleteTarget.id };
      } else if (deleteTarget.kind === 'bulk_comments') {
        endpoint = '/api/admin/comments';
        payload = { commentIds: deleteTarget.ids };
      } else if (deleteTarget.kind === 'report') {
        endpoint = '/api/admin/reports';
        payload = { reportId: deleteTarget.id };
      }

      const res = await apiFetch(endpoint, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || 'Delete action failed.');
      }

      const label = deleteTarget.label;
      if (deleteTarget.kind === 'bulk_posts') setSelectedPostIds([]);
      if (deleteTarget.kind === 'bulk_comments') setSelectedCommentIds([]);
      setDeleteTarget(null);
      showToast('ok', `Removed: ${label}`);
      await loadDashboard(true);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeleting(false);
    }
  };

  // Settings / Alerts / Cache
  const handleSaveSignupAlerts = async (overrideEnabled?: boolean) => {
    setSavingAlerts(true);
    try {
      const nextEnabled =
        typeof overrideEnabled === 'boolean' ? overrideEnabled : alertEnabled;
      const res = await apiFetch('/api/admin/signup-alerts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signupEmailAlertEnabled: nextEnabled,
          signupAlertRecipient: alertRecipient.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        settings?: { signupEmailAlertEnabled: boolean; signupAlertRecipient: string };
      };
      if (!res.ok) throw new Error(data.error || 'Unable to save alert settings.');
      if (data.settings) {
        setAlertEnabled(data.settings.signupEmailAlertEnabled);
        setAlertRecipient(data.settings.signupAlertRecipient);
      }
      showToast('ok', 'Signup alert preferences updated.');
      await loadDashboard(true);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSavingAlerts(false);
    }
  };

  const handleTestSignupEmail = async () => {
    setTestingAlerts(true);
    try {
      const res = await apiFetch('/api/admin/signup-alerts', { method: 'POST' });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        recipientEmail?: string;
        result?: { status: string; errorMessage?: string };
      };
      if (!res.ok) throw new Error(data.error || 'Test dispatch failed.');
      if (data.result?.status === 'sent') {
        showToast('ok', `Test alert sent to ${data.recipientEmail}.`);
      } else {
        showToast(
          'err',
          data.result?.errorMessage ||
            'Alert logged; configure RESEND_API_KEY for inbox delivery.'
        );
      }
      await loadDashboard(true);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Test dispatch failed.');
    } finally {
      setTestingAlerts(false);
    }
  };

  const handleFlushCache = async () => {
    setFlushingCache(true);
    try {
      const res = await apiFetch('/api/admin/overview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'flush_cache' }),
      });
      if (!res.ok) throw new Error('Unable to flush server cache.');
      showToast('ok', 'Public feed and post caches cleared.');
      await loadDashboard(true);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Cache flush failed.');
    } finally {
      setFlushingCache(false);
    }
  };

  const handleR2Migration = async () => {
    setMigratingR2(true);

    try {
      const res = await apiFetch('/api/admin/r2-migrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'migrate_images' }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        imageMigration?: {
          localAssetsUploaded: number;
          usersUpdated: number;
          postsUpdated: number;
        } | null;
      };
      if (!res.ok) throw new Error(data.error || 'Operation failed.');
      if (data.imageMigration) {
        showToast(
          'ok',
          `R2 verified & migrated: ${data.imageMigration.localAssetsUploaded} assets uploaded, ${data.imageMigration.usersUpdated} users & ${data.imageMigration.postsUpdated} posts updated.`
        );
      }
      await loadDashboard(true);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Operation failed.');
    } finally {
      setMigratingR2(false);
    }
  };

  // Dynamic dropdown options for table filters
  const postAuthorOptions = useMemo(() => {
    if (!bundle) return [];
    const map = new Map<string, string>();
    for (const p of bundle.posts) {
      const key = String(p.authorId);
      if (!map.has(key)) map.set(key, p.authorName);
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [bundle]);

  const commentPostOptions = useMemo(() => {
    if (!bundle) return [];
    const map = new Map<string, string>();
    for (const c of bundle.comments) {
      const key = String(c.postId);
      if (!map.has(key)) map.set(key, c.postTitle);
    }
    return Array.from(map.entries())
      .map(([id, title]) => ({ id, title }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [bundle]);

  const commentAuthorOptions = useMemo(() => {
    if (!bundle) return [];
    const map = new Map<string, string>();
    for (const c of bundle.comments) {
      const key = String(c.authorId);
      if (!map.has(key)) map.set(key, c.authorName);
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [bundle]);

  const reportReasonOptions = useMemo(() => {
    if (!bundle) return [];
    return Array.from(new Set(bundle.reports.map((r) => r.reason).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b)
    );
  }, [bundle]);

  // Filtered & sorted datasets
  const filteredPosts = useMemo(() => {
    if (!bundle) return [];
    const q = postQuery.trim().toLowerCase();
    const list = bundle.posts.filter((p) => {
      if (postStatusFilter !== 'all' && p.status !== postStatusFilter) return false;
      if (postAuthorFilter !== 'all' && String(p.authorId) !== postAuthorFilter) return false;
      if (postEngagementFilter === 'has_views' && p.viewsCount <= 0) return false;
      if (postEngagementFilter === 'has_likes' && p.likesCount <= 0) return false;
      if (postEngagementFilter === 'has_comments' && p.commentsCount <= 0) return false;
      if (
        postEngagementFilter === 'no_engagement' &&
        (p.viewsCount > 0 || p.likesCount > 0 || p.commentsCount > 0)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.authorName.toLowerCase().includes(q) ||
        p.authorEmail.toLowerCase().includes(q) ||
        `#${p.id}`.includes(q) ||
        String(p.id) === q
      );
    });

    return [...list].sort((a, b) => {
      if (postSort === 'oldest') {
        return Date.parse(a.publishedAt) - Date.parse(b.publishedAt);
      }
      if (postSort === 'most_views') return b.viewsCount - a.viewsCount;
      if (postSort === 'most_likes') return b.likesCount - a.likesCount;
      if (postSort === 'most_comments') return b.commentsCount - a.commentsCount;
      if (postSort === 'title_az') return a.title.localeCompare(b.title);
      return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
    });
  }, [
    bundle,
    postAuthorFilter,
    postEngagementFilter,
    postQuery,
    postSort,
    postStatusFilter,
  ]);

  const filteredUsers = useMemo(() => {
    if (!bundle) return [];
    const q = userQuery.trim().toLowerCase();
    const list = bundle.users.filter((u) => {
      if (userProviderFilter !== 'all' && u.authProvider !== userProviderFilter) return false;
      if (userStatusFilter === 'verified' && !u.emailVerified) return false;
      if (userStatusFilter === 'unverified' && u.emailVerified) return false;
      if (userStatusFilter === 'mfa_on' && !u.mfaEnabled) return false;
      if (userStatusFilter === 'mfa_off' && u.mfaEnabled) return false;
      if (userStatusFilter === 'suspended' && !u.isSuspended) return false;
      if (userStatusFilter === 'active' && u.isSuspended) return false;

      if (userActivityFilter === 'admins' && !u.isAdmin) return false;
      if (userActivityFilter === 'writers' && u.postsCount <= 0) return false;
      if (userActivityFilter === 'no_posts' && u.postsCount > 0) return false;
      if (userActivityFilter === 'has_followers' && u.followersCount <= 0) return false;

      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.bio.toLowerCase().includes(q) ||
        `#${u.id}`.includes(q) ||
        String(u.id) === q
      );
    });

    return [...list].sort((a, b) => {
      if (userSort === 'oldest') return Date.parse(a.createdAt) - Date.parse(b.createdAt);
      if (userSort === 'most_views') return b.totalViews - a.totalViews;
      if (userSort === 'most_posts') return b.postsCount - a.postsCount;
      if (userSort === 'most_followers') return b.followersCount - a.followersCount;
      if (userSort === 'name_az') return a.displayName.localeCompare(b.displayName);
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
  }, [
    bundle,
    userActivityFilter,
    userProviderFilter,
    userQuery,
    userSort,
    userStatusFilter,
  ]);

  const filteredComments = useMemo(() => {
    if (!bundle) return [];
    const q = commentQuery.trim().toLowerCase();
    const list = bundle.comments.filter((c) => {
      if (commentPostFilter !== 'all' && String(c.postId) !== commentPostFilter) return false;
      if (commentAuthorFilter !== 'all' && String(c.authorId) !== commentAuthorFilter) {
        return false;
      }
      if (!matchesDateWindow(c.createdAt, commentDateFilter)) return false;
      if (!q) return true;
      return (
        c.body.toLowerCase().includes(q) ||
        c.authorName.toLowerCase().includes(q) ||
        c.authorEmail.toLowerCase().includes(q) ||
        c.postTitle.toLowerCase().includes(q) ||
        c.postSlug.toLowerCase().includes(q) ||
        `#${c.id}`.includes(q) ||
        String(c.id) === q
      );
    });

    return [...list].sort((a, b) => {
      if (commentSort === 'oldest') return Date.parse(a.createdAt) - Date.parse(b.createdAt);
      if (commentSort === 'longest') return b.body.length - a.body.length;
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
  }, [
    bundle,
    commentAuthorFilter,
    commentDateFilter,
    commentPostFilter,
    commentQuery,
    commentSort,
  ]);

  const filteredReports = useMemo(() => {
    if (!bundle) return [];
    const q = reportQuery.trim().toLowerCase();
    const list = bundle.reports.filter((r) => {
      if (reportFilter !== 'all' && r.status !== reportFilter) return false;
      if (reportTargetFilter !== 'all' && r.targetType !== reportTargetFilter) return false;
      if (reportReasonFilter !== 'all' && r.reason !== reportReasonFilter) return false;
      if (!q) return true;
      return (
        r.reason.toLowerCase().includes(q) ||
        r.details.toLowerCase().includes(q) ||
        r.postTitle.toLowerCase().includes(q) ||
        r.commentBody.toLowerCase().includes(q) ||
        r.reporterName.toLowerCase().includes(q) ||
        r.reporterEmail.toLowerCase().includes(q) ||
        r.targetAuthorName.toLowerCase().includes(q) ||
        r.adminNote.toLowerCase().includes(q) ||
        `#${r.id}`.includes(q) ||
        String(r.id) === q
      );
    });

    return [...list].sort((a, b) => {
      if (reportSort === 'oldest') return Date.parse(a.createdAt) - Date.parse(b.createdAt);
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
  }, [
    bundle,
    reportFilter,
    reportQuery,
    reportReasonFilter,
    reportSort,
    reportTargetFilter,
  ]);

  const filteredRecentActivity = useMemo(() => {
    if (!bundle) return [];
    const q = activityQuery.trim().toLowerCase();
    return bundle.recentActivity.filter((item) => {
      if (activityTypeFilter !== 'all' && item.type !== activityTypeFilter) return false;
      if (!matchesDateWindow(item.createdAt, activityDateFilter)) return false;
      if (!q) return true;
      return (
        item.actorName.toLowerCase().includes(q) ||
        item.recipientName.toLowerCase().includes(q) ||
        item.postTitle.toLowerCase().includes(q) ||
        item.excerpt.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q)
      );
    });
  }, [activityDateFilter, activityQuery, activityTypeFilter, bundle]);

  const filteredSignupAlertLogs = useMemo(() => {
    if (!bundle) return [];
    const q = alertLogQuery.trim().toLowerCase();
    return bundle.signupAlertLogs.filter((log) => {
      if (alertLogStatusFilter !== 'all' && log.deliveryStatus !== alertLogStatusFilter) {
        return false;
      }
      if (alertLogProviderFilter !== 'all' && log.authProvider !== alertLogProviderFilter) {
        return false;
      }
      if (!q) return true;
      return (
        log.newUserName.toLowerCase().includes(q) ||
        log.newUserEmail.toLowerCase().includes(q) ||
        log.recipientEmail.toLowerCase().includes(q) ||
        log.deliveryChannel.toLowerCase().includes(q) ||
        log.errorMessage.toLowerCase().includes(q) ||
        log.deliveryStatus.toLowerCase().includes(q)
      );
    });
  }, [alertLogProviderFilter, alertLogQuery, alertLogStatusFilter, bundle]);

  const hasActivePostFilters =
    postQuery.trim() !== '' ||
    postStatusFilter !== 'all' ||
    postAuthorFilter !== 'all' ||
    postEngagementFilter !== 'all' ||
    postSort !== 'newest';

  const hasActiveCommentFilters =
    commentQuery.trim() !== '' ||
    commentPostFilter !== 'all' ||
    commentAuthorFilter !== 'all' ||
    commentDateFilter !== 'all' ||
    commentSort !== 'newest';

  const hasActiveUserFilters =
    userQuery.trim() !== '' ||
    userProviderFilter !== 'all' ||
    userStatusFilter !== 'all' ||
    userActivityFilter !== 'all' ||
    userSort !== 'newest';

  const hasActiveReportFilters =
    reportQuery.trim() !== '' ||
    reportTargetFilter !== 'all' ||
    reportReasonFilter !== 'all' ||
    reportSort !== 'newest';

  const hasActiveActivityFilters =
    activityQuery.trim() !== '' ||
    activityTypeFilter !== 'all' ||
    activityDateFilter !== 'all';

  const hasActiveAlertLogFilters =
    alertLogQuery.trim() !== '' ||
    alertLogStatusFilter !== 'all' ||
    alertLogProviderFilter !== 'all';

  if (authLoading) {
    return (
      <div className="min-h-screen flex bg-[#f4f6f9] dark:bg-[#0b0e14]">
        <div className="hidden lg:block w-64 bg-white dark:bg-[#111622] border-r border-slate-200 dark:border-slate-800" />
        <div className="flex-1 p-8 space-y-6">
          <div className="h-10 w-64 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <div
                key={idx}
                className="h-28 rounded-xl bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 animate-pulse"
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f6f9] dark:bg-[#0b0e14] p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923] p-9 text-center text-slate-900 dark:text-slate-100 shadow-xl dark:shadow-2xl">
          <div className="flex items-center justify-center mx-auto mb-5">
            <img
              src={resolveMediaUrl(GENERATED_ASSETS.socialLogo)}
              alt="Logo"
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-xl object-cover shadow-xs"
            />
          </div>
          <h1 className="text-2xl font-semibold mb-2">Admin Console</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mb-6">
            Sign in with your administrator account to access moderation, analytics, and
            platform controls.
          </p>
          <div className="flex items-center justify-center gap-3">
            <Link
              href="/auth?mode=login"
              className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 transition-colors"
            >
              Sign In
            </Link>
            <Link
              href="/"
              className="px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Back to Site
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!user.isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f6f9] dark:bg-[#0b0e14] p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923] p-9 text-center text-slate-900 dark:text-slate-100 shadow-xl dark:shadow-2xl">
          <div className="w-12 h-12 rounded-xl bg-red-500/10 dark:bg-red-500/15 border border-red-500/25 dark:border-red-500/30 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto mb-5">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-semibold mb-2">Access Restricted</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mb-6">
            Signed in as{' '}
            <span className="font-medium text-slate-900 dark:text-slate-200">
              {user.email}
            </span>
            . Only the primary platform administrator may access the back-office console.
          </p>
          <Link
            href="/"
            className="inline-flex items-center px-5 py-2.5 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Return to Home Feed
          </Link>
        </div>
      </div>
    );
  }

  // Chart geometry
  const series = bundle?.dailySeries || [];
  const maxViews = Math.max(10, ...series.map((d) => d.views));
  const chartW = 760;
  const chartH = 220;
  const padX = 28;
  const padY = 20;
  const plotW = chartW - padX * 2;
  const plotH = chartH - padY * 2;

  const points = series.map((pt, idx) => {
    const x = series.length <= 1 ? padX : padX + (idx / (series.length - 1)) * plotW;
    const y = padY + plotH - (pt.views / maxViews) * plotH;
    return { ...pt, x, y };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padY + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padY + plotH).toFixed(1)} Z`
      : '';
  const hoveredPoint = hoveredChartIdx !== null ? points[hoveredChartIdx] : null;

  const topPosts = bundle
    ? [...bundle.posts]
        .sort(
          (a, b) =>
            b.likesCount * 4 +
            b.commentsCount * 6 +
            b.viewsCount -
            (a.likesCount * 4 + a.commentsCount * 6 + a.viewsCount)
        )
        .slice(0, 6)
    : [];

  const navItems: Array<{
    id: AdminMenu;
    href: string;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
    badgeAlert?: boolean;
  }> = [
    { id: 'dashboard', href: '/admin', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'posts', href: '/admin/posts', label: 'Posts', icon: FileText, badge: bundle?.kpis.totalPosts },
    {
      id: 'comments',
      href: '/admin/comments',
      label: 'Comments',
      icon: MessageSquare,
      badge: bundle?.comments.length,
    },
    { id: 'users', href: '/admin/users', label: 'Users', icon: Users, badge: bundle?.kpis.totalUsers },
    {
      id: 'reports',
      href: '/admin/reports',
      label: 'Reports',
      icon: Flag,
      badge: bundle?.kpis.openReports,
      badgeAlert: (bundle?.kpis.openReports ?? 0) > 0,
    },
    { id: 'activity', href: '/admin/activity', label: 'Activity Log', icon: Activity },
    { id: 'settings', href: '/admin/settings', label: 'Settings', icon: Settings },
  ];

  const allFilteredPostsSelected =
    filteredPosts.length > 0 &&
    filteredPosts.every((p) => selectedPostIds.includes(p.id));
  const allFilteredCommentsSelected =
    filteredComments.length > 0 &&
    filteredComments.every((c) => selectedCommentIds.includes(c.id));

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-white dark:bg-[#111622] text-slate-700 dark:text-slate-200 select-none transition-colors">
      {/* Brand Header */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800/90 shrink-0">
        <Link
          href="/admin"
          onClick={() => setMobileSidebarOpen(false)}
          className="flex items-center gap-2.5 text-left group"
        >
          <img
            src={resolveMediaUrl(GENERATED_ASSETS.socialLogo)}
            alt="Logo"
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-lg object-cover shrink-0 transition-transform duration-150 group-hover:scale-[1.04]"
          />
          <span className="text-[11px] font-semibold uppercase tracking-widest text-[#9a3412] dark:text-amber-400">
            Admin Console
          </span>
        </Link>

        <button
          type="button"
          onClick={() => setMobileSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Close sidebar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation Menus */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Admin sections">
        <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
          Control Center
        </p>
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeMenu === item.id;
          return (
            <Link
              key={item.id}
              href={item.href}
              onClick={() => setMobileSidebarOpen(false)}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                active
                  ? 'bg-[#9a3412]/10 dark:bg-amber-500/15 text-[#9a3412] dark:text-amber-300 border border-[#9a3412]/25 dark:border-amber-500/25'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70 border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active
                      ? 'text-[#9a3412] dark:text-amber-400'
                      : 'text-slate-400 dark:text-slate-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.badge === 'number' && (
                <span
                  className={`text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded-md ${
                    item.badgeAlert
                      ? 'bg-rose-500 text-white'
                      : active
                        ? 'bg-[#9a3412]/15 dark:bg-amber-500/25 text-[#9a3412] dark:text-amber-200'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Bottom Utilities */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800/90 space-y-2 shrink-0">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-slate-600" />
                <span>Dark</span>
              </>
            )}
          </button>
          <Link
            href="/"
            className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span>Live Site</span>
          </Link>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-[#9a3412] dark:bg-amber-500 text-white dark:text-slate-950 font-semibold text-xs inline-flex items-center justify-center shrink-0">
              {getInitials(user.displayName)}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {user.displayName}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {user.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              void signOut().then(() => router.push('/'));
            }}
            title="Sign Out"
            aria-label="Sign out"
            className="p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f4f6f9] dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#111622]/95 backdrop-blur-md flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open admin menu"
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline">
                Console
              </span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 dark:text-white truncate">
                {MENU_TITLES[activeMenu].label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="relative hidden md:block w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => handleGlobalSearchChange(e.target.value)}
                placeholder="Quick search..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="hidden sm:flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14]">
              {([7, 14, 30] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(d)}
                  className={`px-2 py-1 text-[11px] font-semibold rounded-md tabular-nums transition-colors ${
                    days === d
                      ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {d}D
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={refreshing}
              onClick={() => void loadDashboard(true)}
              title="Refresh dashboard data"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141923] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden xl:inline">Refresh</span>
            </button>

            <button
              type="button"
              disabled={flushingCache}
              onClick={() => void handleFlushCache()}
              title="Clear server feed caches"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141923] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <Flame className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span className="hidden xl:inline">
                {flushingCache ? 'Clearing...' : 'Flush Cache'}
              </span>
            </button>

            <Link
              href="/profile?compose=1"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 transition-colors"
            >
              <PenLine className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">New Essay</span>
            </Link>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {/* Page Header */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                {MENU_TITLES[activeMenu].label}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                {MENU_TITLES[activeMenu].subtitle}
              </p>
            </div>
          </div>

          {/* Feedback Banner */}
          {feedback && (
            <div
              className={`px-4 py-3 rounded-xl border flex items-center justify-between gap-3 text-sm ${
                feedback.type === 'ok'
                  ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                  : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300'
              }`}
            >
              <span>{feedback.text}</span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                aria-label="Close message"
                className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {loading || !bundle ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[1, 2, 3, 4, 5, 6].map((idx) => (
                  <div
                    key={idx}
                    className="h-28 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923] animate-pulse"
                  />
                ))}
              </div>
              <div className="h-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923] animate-pulse" />
            </div>
          ) : (
            <>
              {/* 1. DASHBOARD */}
              {activeMenu === 'dashboard' && (
                <div className="space-y-6">
                  {bundle.kpis.openReports > 0 && (
                    <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <div>
                          <p className="text-sm font-semibold text-amber-950 dark:text-amber-200">
                            {bundle.kpis.openReports} open moderation{' '}
                            {bundle.kpis.openReports === 1 ? 'report' : 'reports'} awaiting
                            review
                          </p>
                          <p className="text-xs text-amber-800 dark:text-amber-300/80">
                            Inspect flagged essays or comments and resolve them from the
                            Reports queue.
                          </p>
                        </div>
                      </div>
                      <Link
                        href="/admin/reports"
                        className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white transition-colors"
                      >
                        Review Queue →
                      </Link>
                    </div>
                  )}

                  {/* 6 KPI Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                    <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923]">
                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
                        <span className="font-medium">Members &amp; Security</span>
                        <Users className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      </div>
                      <p className="text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
                        {bundle.kpis.totalUsers.toLocaleString()}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
                        {bundle.kpis.verifiedUsers} verified · {bundle.kpis.mfaUsers} MFA ·{' '}
                        {bundle.kpis.suspendedUsers} suspended
                      </p>
                    </div>

                    <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923]">
                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
                        <span className="font-medium">Essays &amp; Drafts</span>
                        <FileText className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      </div>
                      <p className="text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
                        {bundle.kpis.totalPosts.toLocaleString()}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
                        {bundle.kpis.publishedPosts} published · {bundle.kpis.draftPosts}{' '}
                        drafts
                      </p>
                    </div>

                    <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923]">
                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
                        <span className="font-medium">Total Reads</span>
                        <Eye className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      </div>
                      <p className="text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
                        {bundle.kpis.totalViews.toLocaleString()}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
                        {bundle.kpis.engagementRate}% engagement rate
                      </p>
                    </div>

                    <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923]">
                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
                        <span className="font-medium">Likes &amp; Saves</span>
                        <Heart className="w-4 h-4 text-rose-500" />
                      </div>
                      <p className="text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
                        {bundle.kpis.totalLikes.toLocaleString()}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
                        {bundle.kpis.totalSaves.toLocaleString()} saved bookmarks
                      </p>
                    </div>

                    <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923]">
                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
                        <span className="font-medium">Discussions &amp; Follows</span>
                        <MessageSquare className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      </div>
                      <p className="text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
                        {bundle.kpis.totalComments.toLocaleString()}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
                        {bundle.kpis.totalFollows.toLocaleString()} follows ·{' '}
                        {bundle.kpis.totalNotifications.toLocaleString()} alerts
                      </p>
                    </div>

                    <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923]">
                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
                        <span className="font-medium">Moderation Queue</span>
                        <Flag
                          className={`w-4 h-4 ${
                            bundle.kpis.openReports > 0
                              ? 'text-rose-500'
                              : 'text-emerald-500'
                          }`}
                        />
                      </div>
                      <p className="text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
                        {bundle.kpis.openReports.toLocaleString()}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
                        Open reports · {bundle.kpis.totalReports} total logged
                      </p>
                    </div>
                  </div>

                  {/* Readership Chart */}
                  <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923]">
                    <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                      <div>
                        <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                          <Activity className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                          <span>Readership Trend ({days} Days)</span>
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Daily platform views, likes, and discussion replies
                        </p>
                      </div>

                      {hoveredPoint && (
                        <div className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-xs tabular-nums flex items-center gap-3">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {hoveredPoint.dateKey}
                          </span>
                          <span>{hoveredPoint.views} views</span>
                          <span>{hoveredPoint.likes} likes</span>
                          <span>{hoveredPoint.comments} comments</span>
                        </div>
                      )}
                    </div>

                    <div className="w-full overflow-x-auto">
                      <svg
                        viewBox={`0 0 ${chartW} ${chartH}`}
                        className="w-full h-56 min-w-[520px]"
                        role="img"
                        aria-label="Platform daily views chart"
                      >
                        <defs>
                          <linearGradient
                            id="adminConsoleChartGrad"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop offset="0%" stopColor="#d97706" stopOpacity="0.28" />
                            <stop offset="100%" stopColor="#d97706" stopOpacity="0" />
                          </linearGradient>
                        </defs>

                        {[0.25, 0.5, 0.75, 1].map((ratio) => {
                          const y = padY + plotH - ratio * plotH;
                          return (
                            <line
                              key={ratio}
                              x1={padX}
                              x2={chartW - padX}
                              y1={y}
                              y2={y}
                              stroke="currentColor"
                              className="text-slate-200 dark:text-slate-800"
                              strokeDasharray="3 3"
                            />
                          );
                        })}

                        {areaPath && (
                          <path d={areaPath} fill="url(#adminConsoleChartGrad)" />
                        )}
                        {linePath && (
                          <path
                            d={linePath}
                            fill="none"
                            stroke="#d97706"
                            strokeWidth={2.5}
                            className="dark:stroke-amber-400"
                          />
                        )}

                        {points.map((pt, idx) => (
                          <g
                            key={pt.dateKey}
                            onMouseEnter={() => setHoveredChartIdx(idx)}
                            onMouseLeave={() => setHoveredChartIdx(null)}
                            className="cursor-pointer"
                          >
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={hoveredChartIdx === idx ? 5.5 : 3.5}
                              className="fill-amber-600 dark:fill-amber-400"
                            />
                            <rect
                              x={pt.x - 14}
                              y={padY}
                              width={28}
                              height={plotH}
                              fill="transparent"
                            />
                          </g>
                        ))}
                      </svg>
                    </div>
                  </section>

                  {/* Top Hot Essays */}
                  <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923]">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                        Top Hot Essays
                      </h2>
                      <Link
                        href="/admin/posts"
                        className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline"
                      >
                        Manage all posts →
                      </Link>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {topPosts.map((post) => (
                        <div
                          key={post.id}
                          className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
                        >
                          <div className="min-w-0">
                            <Link
                              href={`/post/${post.slug || post.id}`}
                              className="text-sm font-semibold text-slate-900 dark:text-white hover:text-amber-600 dark:hover:text-amber-400 truncate block"
                            >
                              {post.title}
                            </Link>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                              {post.authorName} ·{' '}
                              <span
                                className={
                                  post.status === 'published'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-amber-600 dark:text-amber-400'
                                }
                              >
                                {post.status}
                              </span>
                            </p>
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap shrink-0">
                            {post.viewsCount} views · {post.likesCount} likes ·{' '}
                            {post.commentsCount} comments
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              )}

              {/* 2. POSTS */}
              {activeMenu === 'posts' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923] space-y-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="relative flex-1 min-w-[220px]">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          value={postQuery}
                          onChange={(e) => setPostQuery(e.target.value)}
                          placeholder="Search by title, author, email, slug, or #ID..."
                          className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
                        />
                      </div>

                      <select
                        value={postStatusFilter}
                        onChange={(e) =>
                          setPostStatusFilter(e.target.value as 'all' | 'published' | 'draft')
                        }
                        aria-label="Filter by status"
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-800 dark:text-slate-200"
                      >
                        <option value="all">All Statuses</option>
                        <option value="published">Published Only</option>
                        <option value="draft">Drafts Only</option>
                      </select>

                      <select
                        value={postAuthorFilter}
                        onChange={(e) => setPostAuthorFilter(e.target.value)}
                        aria-label="Filter by author"
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-800 dark:text-slate-200 max-w-[180px]"
                      >
                        <option value="all">All Authors</option>
                        {postAuthorOptions.map((author) => (
                          <option key={author.id} value={author.id}>
                            {author.name}
                          </option>
                        ))}
                      </select>

                      <select
                        value={postEngagementFilter}
                        onChange={(e) =>
                          setPostEngagementFilter(
                            e.target.value as
                              | 'all'
                              | 'has_views'
                              | 'has_likes'
                              | 'has_comments'
                              | 'no_engagement'
                          )
                        }
                        aria-label="Filter by engagement"
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-800 dark:text-slate-200"
                      >
                        <option value="all">All Engagement</option>
                        <option value="has_views">Has Views</option>
                        <option value="has_likes">Has Likes</option>
                        <option value="has_comments">Has Comments</option>
                        <option value="no_engagement">Zero Engagement</option>
                      </select>

                      <select
                        value={postSort}
                        onChange={(e) =>
                          setPostSort(
                            e.target.value as
                              | 'newest'
                              | 'oldest'
                              | 'most_views'
                              | 'most_likes'
                              | 'most_comments'
                              | 'title_az'
                          )
                        }
                        aria-label="Sort posts"
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-800 dark:text-slate-200"
                      >
                        <option value="newest">Sort: Newest</option>
                        <option value="oldest">Sort: Oldest</option>
                        <option value="most_views">Sort: Most Views</option>
                        <option value="most_likes">Sort: Most Likes</option>
                        <option value="most_comments">Sort: Most Comments</option>
                        <option value="title_az">Sort: Title A–Z</option>
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                        Showing <span className="font-semibold text-slate-800 dark:text-slate-200">{filteredPosts.length}</span> of {bundle.posts.length} essays
                      </span>
                      {hasActivePostFilters && (
                        <button
                          type="button"
                          onClick={() => {
                            setPostQuery('');
                            setPostStatusFilter('all');
                            setPostAuthorFilter('all');
                            setPostEngagementFilter('all');
                            setPostSort('newest');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium text-[#9a3412] dark:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset filters</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {selectedPostIds.length > 0 && (
                    <div className="p-3 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-amber-950 dark:text-amber-200 tabular-nums">
                        {selectedPostIds.length} essays selected
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busyKey === 'bulk-posts'}
                          onClick={() => void handleBulkPostStatus('published')}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          Publish Selected
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === 'bulk-posts'}
                          onClick={() => void handleBulkPostStatus('draft')}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-700 hover:bg-slate-600 text-white"
                        >
                          Move to Draft
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === 'bulk-posts'}
                          onClick={() =>
                            setDeleteTarget({
                              kind: 'bulk_posts',
                              ids: selectedPostIds,
                              label: `${selectedPostIds.length} selected essays`,
                            })
                          }
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-700 text-white"
                        >
                          Delete Selected
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedPostIds([])}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923] overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[860px]">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          <th className="py-3 pl-4 pr-2 w-9">
                            <input
                              type="checkbox"
                              checked={allFilteredPostsSelected}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedPostIds(filteredPosts.map((p) => p.id));
                                } else {
                                  setSelectedPostIds([]);
                                }
                              }}
                              aria-label="Select all posts"
                              className="rounded border-slate-300 dark:border-slate-600"
                            />
                          </th>
                          <th className="py-3 px-3">Essay &amp; Author</th>
                          <th className="py-3 px-3">Status</th>
                          <th className="py-3 px-3 text-right">Engagement</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                        {filteredPosts.length === 0 ? (
                          <tr>
                            <td
                              colSpan={5}
                              className="py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                            >
                              No essays match the current filters.
                            </td>
                          </tr>
                        ) : (
                          filteredPosts.map((post) => {
                            const checked = selectedPostIds.includes(post.id);
                            return (
                              <tr
                                key={post.id}
                                className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                              >
                                <td className="py-3.5 pl-4 pr-2 align-top">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) => {
                                      setSelectedPostIds((prev) =>
                                        e.target.checked
                                          ? [...prev, post.id]
                                          : prev.filter((id) => id !== post.id)
                                      );
                                    }}
                                    aria-label={`Select ${post.title}`}
                                    className="rounded border-slate-300 dark:border-slate-600 mt-1"
                                  />
                                </td>
                                <td className="py-3.5 px-3 max-w-md">
                                  <Link
                                    href={`/post/${post.slug || post.id}`}
                                    className="font-semibold text-slate-900 dark:text-white hover:text-amber-600 dark:hover:text-amber-400 line-clamp-1"
                                  >
                                    {post.title}
                                  </Link>
                                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                    {post.authorName} ({post.authorEmail}) ·{' '}
                                    {formatRelativeTime(post.publishedAt)}
                                  </p>
                                </td>
                                <td className="py-3.5 px-3">
                                  <button
                                    type="button"
                                    disabled={busyKey === `post-status-${post.id}`}
                                    onClick={() => void handleTogglePostStatus(post)}
                                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                                      post.status === 'published'
                                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                        : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                                    }`}
                                  >
                                    {post.status === 'published' ? 'Published' : 'Draft'}
                                  </button>
                                </td>
                                <td className="py-3.5 px-3 text-right text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                                  {post.viewsCount} views · {post.likesCount} likes ·{' '}
                                  {post.commentsCount} comments
                                </td>
                                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    <Link
                                      href={`/post/${post.slug || post.id}`}
                                      title="View essay"
                                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                                    >
                                      <ArrowUpRight className="w-3.5 h-3.5" />
                                    </Link>
                                    <button
                                      type="button"
                                      onClick={() => void handleOpenEditPost(post.id)}
                                      title="Edit essay"
                                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDeleteTarget({
                                          kind: 'post',
                                          id: post.id,
                                          label: post.title,
                                        })
                                      }
                                      title="Delete essay"
                                      className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 3. COMMENTS */}
              {activeMenu === 'comments' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923] space-y-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="relative flex-1 min-w-[220px]">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          value={commentQuery}
                          onChange={(e) => setCommentQuery(e.target.value)}
                          placeholder="Search comments by body, author, email, essay, or #ID..."
                          className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
                        />
                      </div>

                      <select
                        value={commentPostFilter}
                        onChange={(e) => setCommentPostFilter(e.target.value)}
                        aria-label="Filter comments by essay"
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-800 dark:text-slate-200 max-w-[210px]"
                      >
                        <option value="all">All Essays</option>
                        {commentPostOptions.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.title}
                          </option>
                        ))}
                      </select>

                      <select
                        value={commentAuthorFilter}
                        onChange={(e) => setCommentAuthorFilter(e.target.value)}
                        aria-label="Filter comments by author"
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-800 dark:text-slate-200 max-w-[180px]"
                      >
                        <option value="all">All Commenters</option>
                        {commentAuthorOptions.map((author) => (
                          <option key={author.id} value={author.id}>
                            {author.name}
                          </option>
                        ))}
                      </select>

                      <select
                        value={commentDateFilter}
                        onChange={(e) =>
                          setCommentDateFilter(e.target.value as DateWindowFilter)
                        }
                        aria-label="Filter comments by timeframe"
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-800 dark:text-slate-200"
                      >
                        <option value="all">Any Time</option>
                        <option value="24h">Last 24 Hours</option>
                        <option value="7d">Last 7 Days</option>
                        <option value="30d">Last 30 Days</option>
                      </select>

                      <select
                        value={commentSort}
                        onChange={(e) =>
                          setCommentSort(e.target.value as 'newest' | 'oldest' | 'longest')
                        }
                        aria-label="Sort comments"
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-800 dark:text-slate-200"
                      >
                        <option value="newest">Sort: Newest</option>
                        <option value="oldest">Sort: Oldest</option>
                        <option value="longest">Sort: Longest</option>
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-3">
                        <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={allFilteredCommentsSelected}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedCommentIds(filteredComments.map((c) => c.id));
                              } else {
                                setSelectedCommentIds([]);
                              }
                            }}
                            className="rounded border-slate-300 dark:border-slate-600"
                          />
                          <span>Select all visible</span>
                        </label>
                        <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                          Showing <span className="font-semibold text-slate-800 dark:text-slate-200">{filteredComments.length}</span> of {bundle.comments.length} comments
                        </span>
                      </div>

                      {hasActiveCommentFilters && (
                        <button
                          type="button"
                          onClick={() => {
                            setCommentQuery('');
                            setCommentPostFilter('all');
                            setCommentAuthorFilter('all');
                            setCommentDateFilter('all');
                            setCommentSort('newest');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium text-[#9a3412] dark:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset filters</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {selectedCommentIds.length > 0 && (
                    <div className="p-3 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-amber-950 dark:text-amber-200 tabular-nums">
                        {selectedCommentIds.length} comments selected
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              kind: 'bulk_comments',
                              ids: selectedCommentIds,
                              label: `${selectedCommentIds.length} selected comments`,
                            })
                          }
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-700 text-white"
                        >
                          Delete Selected
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedCommentIds([])}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923] divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredComments.length === 0 ? (
                      <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                        No comments found.
                      </p>
                    ) : (
                      filteredComments.map((comment) => {
                        const checked = selectedCommentIds.includes(comment.id);
                        return (
                          <div
                            key={comment.id}
                            className="p-4 sm:p-5 flex items-start justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/20"
                          >
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  setSelectedCommentIds((prev) =>
                                    e.target.checked
                                      ? [...prev, comment.id]
                                      : prev.filter((id) => id !== comment.id)
                                  );
                                }}
                                aria-label={`Select comment by ${comment.authorName}`}
                                className="rounded border-slate-300 dark:border-slate-600 mt-1.5 shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <span className="font-semibold text-slate-900 dark:text-white">
                                    {comment.authorName}
                                  </span>
                                  <span className="text-slate-500 dark:text-slate-400">
                                    ({comment.authorEmail})
                                  </span>
                                  <span className="text-slate-400">·</span>
                                  <span className="text-slate-500 dark:text-slate-400">
                                    {formatRelativeTime(comment.createdAt)}
                                  </span>
                                  <span className="text-slate-400">·</span>
                                  <Link
                                    href={`/post/${comment.postSlug}#discussion`}
                                    className="font-medium text-amber-700 dark:text-amber-400 hover:underline truncate max-w-xs"
                                  >
                                    on &ldquo;{comment.postTitle}&rdquo;
                                  </Link>
                                </div>
                                <p className="mt-2 text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                                  {comment.body}
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  kind: 'comment',
                                  id: comment.id,
                                  label: `Comment by ${comment.authorName}`,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* 4. USERS */}
              {activeMenu === 'users' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923] space-y-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="relative flex-1 min-w-[220px]">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          value={userQuery}
                          onChange={(e) => setUserQuery(e.target.value)}
                          placeholder="Search members by name, email, bio, or #ID..."
                          className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
                        />
                      </div>

                      <select
                        value={userProviderFilter}
                        onChange={(e) =>
                          setUserProviderFilter(e.target.value as 'all' | 'email' | 'google')
                        }
                        aria-label="Filter users by auth provider"
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-800 dark:text-slate-200"
                      >
                        <option value="all">All Providers</option>
                        <option value="email">Email Signups</option>
                        <option value="google">Google OAuth</option>
                      </select>

                      <select
                        value={userStatusFilter}
                        onChange={(e) =>
                          setUserStatusFilter(
                            e.target.value as
                              | 'all'
                              | 'verified'
                              | 'unverified'
                              | 'mfa_on'
                              | 'mfa_off'
                              | 'suspended'
                              | 'active'
                          )
                        }
                        aria-label="Filter users by account status"
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-800 dark:text-slate-200"
                      >
                        <option value="all">All Account Status</option>
                        <option value="verified">Verified Email</option>
                        <option value="unverified">Unverified Email</option>
                        <option value="mfa_on">MFA Enabled</option>
                        <option value="mfa_off">MFA Disabled</option>
                        <option value="active">Active (Not Suspended)</option>
                        <option value="suspended">Suspended Only</option>
                      </select>

                      <select
                        value={userActivityFilter}
                        onChange={(e) =>
                          setUserActivityFilter(
                            e.target.value as
                              | 'all'
                              | 'admins'
                              | 'writers'
                              | 'no_posts'
                              | 'has_followers'
                          )
                        }
                        aria-label="Filter users by role or activity"
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-800 dark:text-slate-200"
                      >
                        <option value="all">All Roles &amp; Activity</option>
                        <option value="admins">Admins Only</option>
                        <option value="writers">Has Published/Draft Posts</option>
                        <option value="no_posts">No Posts Yet</option>
                        <option value="has_followers">Has Followers</option>
                      </select>

                      <select
                        value={userSort}
                        onChange={(e) =>
                          setUserSort(
                            e.target.value as
                              | 'newest'
                              | 'oldest'
                              | 'most_views'
                              | 'most_posts'
                              | 'most_followers'
                              | 'name_az'
                          )
                        }
                        aria-label="Sort users"
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-800 dark:text-slate-200"
                      >
                        <option value="newest">Sort: Newest Joined</option>
                        <option value="oldest">Sort: Oldest Joined</option>
                        <option value="most_views">Sort: Most Views</option>
                        <option value="most_posts">Sort: Most Posts</option>
                        <option value="most_followers">Sort: Most Followers</option>
                        <option value="name_az">Sort: Name A–Z</option>
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                        Showing <span className="font-semibold text-slate-800 dark:text-slate-200">{filteredUsers.length}</span> of {bundle.users.length} members
                      </span>
                      {hasActiveUserFilters && (
                        <button
                          type="button"
                          onClick={() => {
                            setUserQuery('');
                            setUserProviderFilter('all');
                            setUserStatusFilter('all');
                            setUserActivityFilter('all');
                            setUserSort('newest');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium text-[#9a3412] dark:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset filters</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923] overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[920px]">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          <th className="py-3 px-4">Member</th>
                          <th className="py-3 px-3">Auth &amp; Status</th>
                          <th className="py-3 px-3 text-right">Content &amp; Reach</th>
                          <th className="py-3 px-4 text-right">Account Controls</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                        {filteredUsers.length === 0 ? (
                          <tr>
                            <td
                              colSpan={4}
                              className="py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                            >
                              No members match the current filters.
                            </td>
                          </tr>
                        ) : (
                          filteredUsers.map((member) => (
                            <tr
                              key={member.id}
                              className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                            >
                              <td className="py-3.5 px-4">
                                <div className="flex items-center gap-3">
                                  {member.photoUrl ? (
                                    <img
                                      src={member.photoUrl}
                                      alt={member.displayName}
                                      referrerPolicy="no-referrer"
                                      className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                                    />
                                  ) : (
                                    <span className="w-9 h-9 rounded-full bg-slate-800 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold text-xs inline-flex items-center justify-center shrink-0">
                                      {getInitials(member.displayName)}
                                    </span>
                                  )}
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-semibold text-slate-900 dark:text-white truncate">
                                        {member.displayName}
                                      </span>
                                      {member.isAdmin && (
                                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                                          Admin
                                        </span>
                                      )}
                                      {member.isSuspended && (
                                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-300">
                                          Suspended
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                      {member.email} · joined{' '}
                                      {formatRelativeTime(member.createdAt)}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3.5 px-3">
                                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 capitalize">
                                    {member.authProvider}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded ${
                                      member.emailVerified
                                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                                        : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                                    }`}
                                  >
                                    {member.emailVerified ? 'Verified' : 'Unverified'}
                                  </span>
                                  {member.mfaEnabled && (
                                    <span className="px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 inline-flex items-center gap-1">
                                      <Lock className="w-3 h-3" />
                                      MFA
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3.5 px-3 text-right text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                                {member.publishedCount}/{member.postsCount} posts ·{' '}
                                {member.followersCount} followers ·{' '}
                                {member.totalViews.toLocaleString()} views
                              </td>
                              <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busyKey === `user-verify-${member.id}`}
                                    onClick={() => void handleToggleVerifyUser(member)}
                                    title={
                                      member.emailVerified
                                        ? 'Revoke verification'
                                        : 'Verify email'
                                    }
                                    className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                                  >
                                    <UserCheck className="w-3.5 h-3.5" />
                                    <span>
                                      {member.emailVerified ? 'Unverify' : 'Verify'}
                                    </span>
                                  </button>

                                  {!member.isAdmin && (
                                    <button
                                      type="button"
                                      disabled={busyKey === `user-suspend-${member.id}`}
                                      onClick={() => void handleToggleSuspendUser(member)}
                                      title={
                                        member.isSuspended
                                          ? 'Restore account access'
                                          : 'Suspend account'
                                      }
                                      className={`px-2.5 py-1 text-xs font-medium rounded-lg border inline-flex items-center gap-1 ${
                                        member.isSuspended
                                          ? 'border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                                          : 'border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                                      }`}
                                    >
                                      <Ban className="w-3.5 h-3.5" />
                                      <span>
                                        {member.isSuspended ? 'Unsuspend' : 'Suspend'}
                                      </span>
                                    </button>
                                  )}

                                  {member.mfaEnabled && (
                                    <button
                                      type="button"
                                      disabled={busyKey === `user-mfa-${member.id}`}
                                      onClick={() => void handleResetUserMfa(member)}
                                      title="Disable 2FA for this user"
                                      className="p-1.5 rounded-lg border border-amber-200 dark:border-amber-900/60 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                                    >
                                      <ShieldOff className="w-3.5 h-3.5" />
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingUser(member);
                                      setEditDisplayName(member.displayName);
                                      setEditBio(member.bio);
                                    }}
                                    title="Edit user profile"
                                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>

                                  {!member.isAdmin && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDeleteTarget({
                                          kind: 'user',
                                          id: member.id,
                                          label: `${member.displayName} (${member.email})`,
                                        })
                                      }
                                      title="Delete user"
                                      className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 5. REPORTS (Moderation Queue + CSV Analytics Exports) */}
              {activeMenu === 'reports' && (
                <div className="space-y-6">
                  {/* CSV Export Bar */}
                  <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923]">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                          Export Platform Reports (CSV)
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Download full datasets for posts, members, and daily traffic
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            downloadCsvFile(
                              `blozee-posts-${new Date().toISOString().slice(0, 10)}.csv`,
                              [
                                'ID',
                                'Title',
                                'Category',
                                'Status',
                                'Author',
                                'AuthorEmail',
                                'Views',
                                'Likes',
                                'Comments',
                                'PublishedAt',
                              ],
                              bundle.posts.map((p) => [
                                p.id,
                                p.title,
                                p.category,
                                p.status,
                                p.authorName,
                                p.authorEmail,
                                p.viewsCount,
                                p.likesCount,
                                p.commentsCount,
                                p.publishedAt,
                              ])
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Download className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          <span>Posts CSV</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            downloadCsvFile(
                              `blozee-users-${new Date().toISOString().slice(0, 10)}.csv`,
                              [
                                'ID',
                                'DisplayName',
                                'Email',
                                'Provider',
                                'Verified',
                                'MFA',
                                'Suspended',
                                'Posts',
                                'Followers',
                                'TotalViews',
                                'CreatedAt',
                              ],
                              bundle.users.map((u) => [
                                u.id,
                                u.displayName,
                                u.email,
                                u.authProvider,
                                u.emailVerified,
                                u.mfaEnabled,
                                u.isSuspended,
                                u.postsCount,
                                u.followersCount,
                                u.totalViews,
                                u.createdAt,
                              ])
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Download className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          <span>Users CSV</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            downloadCsvFile(
                              `blozee-traffic-${days}d-${new Date().toISOString().slice(0, 10)}.csv`,
                              ['Date', 'Views', 'Likes', 'Comments'],
                              bundle.dailySeries.map((d) => [
                                d.dateKey,
                                d.views,
                                d.likes,
                                d.comments,
                              ])
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Download className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          <span>Traffic ({days}D) CSV</span>
                        </button>
                      </div>
                    </div>
                  </section>

                  {/* Moderation Queue Filter Bar */}
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923] space-y-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0b0e14]">
                        {(['open', 'resolved', 'dismissed', 'all'] as const).map((status) => (
                          <button
                            key={status}
                            type="button"
                            onClick={() => setReportFilter(status)}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize transition-colors ${
                              reportFilter === status
                                ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {status}
                          </button>
                        ))}
                      </div>

                      <div className="relative flex-1 min-w-[200px]">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          value={reportQuery}
                          onChange={(e) => setReportQuery(e.target.value)}
                          placeholder="Search reason, essay, reporter, author, note, or #ID..."
                          className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
                        />
                      </div>

                      <select
                        value={reportTargetFilter}
                        onChange={(e) =>
                          setReportTargetFilter(e.target.value as 'all' | 'post' | 'comment')
                        }
                        aria-label="Filter reports by target type"
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-800 dark:text-slate-200"
                      >
                        <option value="all">All Targets</option>
                        <option value="post">Essays Only</option>
                        <option value="comment">Comments Only</option>
                      </select>

                      <select
                        value={reportReasonFilter}
                        onChange={(e) => setReportReasonFilter(e.target.value)}
                        aria-label="Filter reports by reason"
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-800 dark:text-slate-200 max-w-[180px]"
                      >
                        <option value="all">All Reasons</option>
                        {reportReasonOptions.map((reason) => (
                          <option key={reason} value={reason}>
                            {reason}
                          </option>
                        ))}
                      </select>

                      <select
                        value={reportSort}
                        onChange={(e) => setReportSort(e.target.value as 'newest' | 'oldest')}
                        aria-label="Sort reports"
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-800 dark:text-slate-200"
                      >
                        <option value="newest">Sort: Newest</option>
                        <option value="oldest">Sort: Oldest</option>
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                        Showing <span className="font-semibold text-slate-800 dark:text-slate-200">{filteredReports.length}</span> of {bundle.reports.length} reports
                      </span>
                      {hasActiveReportFilters && (
                        <button
                          type="button"
                          onClick={() => {
                            setReportQuery('');
                            setReportTargetFilter('all');
                            setReportReasonFilter('all');
                            setReportSort('newest');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium text-[#9a3412] dark:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset filters</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Moderation Queue List */}
                  <div className="space-y-4">
                    {filteredReports.length === 0 ? (
                      <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923] text-center">
                        <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          No {reportFilter === 'all' ? '' : reportFilter} reports
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          Reader flags on essays and comments will appear here for action.
                        </p>
                      </div>
                    ) : (
                      filteredReports.map((report) => {
                        const busy = busyKey === `report-${report.id}`;
                        return (
                          <div
                            key={report.id}
                            className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923] space-y-4"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <span
                                    className={`px-2 py-0.5 rounded font-semibold uppercase ${
                                      report.status === 'open'
                                        ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                                        : report.status === 'resolved'
                                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    {report.status}
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 font-medium capitalize">
                                    {report.targetType}
                                  </span>
                                  <span className="font-semibold text-slate-900 dark:text-white">
                                    {report.reason}
                                  </span>
                                  <span className="text-slate-400">·</span>
                                  <span className="text-slate-500 dark:text-slate-400">
                                    Reported {formatRelativeTime(report.createdAt)} by{' '}
                                    {report.reporterName}
                                  </span>
                                </div>

                                {report.details && (
                                  <p className="text-sm text-slate-600 dark:text-slate-300">
                                    &ldquo;{report.details}&rdquo;
                                  </p>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    kind: 'report',
                                    id: report.id,
                                    label: `Report #${report.id}`,
                                  })
                                }
                                title="Delete report log"
                                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-500 hover:border-rose-300"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {/* Target Preview Box */}
                            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0e14] text-xs space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-slate-800 dark:text-slate-200">
                                  Target Author: {report.targetAuthorName}
                                </span>
                                {report.postSlug && (
                                  <Link
                                    href={`/post/${report.postSlug}`}
                                    className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400 hover:underline"
                                  >
                                    <span>View Essay</span>
                                    <ArrowUpRight className="w-3 h-3" />
                                  </Link>
                                )}
                              </div>
                              <p className="text-slate-700 dark:text-slate-300 font-medium">
                                Essay: {report.postTitle}{' '}
                                {report.postStatus && (
                                  <span className="text-slate-400">
                                    ({report.postStatus})
                                  </span>
                                )}
                              </p>
                              {report.targetType === 'comment' && (
                                <p className="text-slate-600 dark:text-slate-400 whitespace-pre-wrap pt-1">
                                  Comment: {report.commentBody || '[Comment removed]'}
                                </p>
                              )}
                            </div>

                            {/* Admin Note & Actions */}
                            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                              <input
                                type="text"
                                value={reportNotes[report.id] ?? report.adminNote}
                                onChange={(e) =>
                                  setReportNotes((prev) => ({
                                    ...prev,
                                    [report.id]: e.target.value,
                                  }))
                                }
                                placeholder="Add internal moderator note..."
                                className="flex-1 min-w-[220px] px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100"
                              />

                              <div className="flex flex-wrap items-center gap-2">
                                {report.status === 'open' ? (
                                  <>
                                    {report.targetType === 'post' && report.postId && (
                                      <>
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() =>
                                            void handleModerateReport(
                                              report,
                                              'resolved',
                                              'unpublish_post'
                                            )
                                          }
                                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white"
                                        >
                                          Unpublish &amp; Resolve
                                        </button>
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() =>
                                            void handleModerateReport(
                                              report,
                                              'resolved',
                                              'delete_post'
                                            )
                                          }
                                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-700 text-white"
                                        >
                                          Delete Post &amp; Resolve
                                        </button>
                                      </>
                                    )}
                                    {report.targetType === 'comment' &&
                                      report.commentId && (
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() =>
                                            void handleModerateReport(
                                              report,
                                              'resolved',
                                              'delete_comment'
                                            )
                                          }
                                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-700 text-white"
                                        >
                                          Delete Comment &amp; Resolve
                                        </button>
                                      )}
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        void handleModerateReport(
                                          report,
                                          'resolved',
                                          'none'
                                        )
                                      }
                                      className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                      <span>Resolve</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        void handleModerateReport(
                                          report,
                                          'dismissed',
                                          'none'
                                        )
                                      }
                                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                    >
                                      Dismiss
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      void handleModerateReport(report, 'open', 'none')
                                    }
                                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                  >
                                    Reopen Case
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* 6. ACTIVITY LOG */}
              {activeMenu === 'activity' && (
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                  <section className="xl:col-span-7 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923] space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                        Live Community Activity
                      </h2>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                          {filteredRecentActivity.length} of {bundle.recentActivity.length} events
                        </span>
                        {hasActiveActivityFilters && (
                          <button
                            type="button"
                            onClick={() => {
                              setActivityQuery('');
                              setActivityTypeFilter('all');
                              setActivityDateFilter('all');
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium text-[#9a3412] dark:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reset</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 min-w-[180px]">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          value={activityQuery}
                          onChange={(e) => setActivityQuery(e.target.value)}
                          placeholder="Filter by actor, recipient, essay, or comment..."
                          className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
                        />
                      </div>

                      <select
                        value={activityTypeFilter}
                        onChange={(e) =>
                          setActivityTypeFilter(
                            e.target.value as 'all' | 'like' | 'comment' | 'follow'
                          )
                        }
                        aria-label="Filter activity by event type"
                        className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-800 dark:text-slate-200"
                      >
                        <option value="all">All Events</option>
                        <option value="like">Likes Only</option>
                        <option value="comment">Comments Only</option>
                        <option value="follow">Follows Only</option>
                      </select>

                      <select
                        value={activityDateFilter}
                        onChange={(e) =>
                          setActivityDateFilter(e.target.value as DateWindowFilter)
                        }
                        aria-label="Filter activity by timeframe"
                        className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-800 dark:text-slate-200"
                      >
                        <option value="all">Any Time</option>
                        <option value="24h">Last 24 Hours</option>
                        <option value="7d">Last 7 Days</option>
                        <option value="30d">Last 30 Days</option>
                      </select>
                    </div>

                    {filteredRecentActivity.length === 0 ? (
                      <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                        {bundle.recentActivity.length === 0
                          ? 'No recent engagement activity recorded yet.'
                          : 'No activity events match the current filters.'}
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredRecentActivity.map((item) => (
                          <div
                            key={item.id}
                            className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3 text-xs"
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              {item.type === 'like' ? (
                                <Heart className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                              ) : item.type === 'comment' ? (
                                <MessageSquare className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                              ) : item.type === 'repost' ? (
                                <Repeat2 className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
                              ) : (
                                <UserPlus className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                              )}
                              <div className="min-w-0">
                                <p className="text-slate-800 dark:text-slate-200">
                                  <span className="font-semibold">{item.actorName}</span>{' '}
                                  {item.type === 'like'
                                    ? 'liked'
                                    : item.type === 'comment'
                                      ? 'commented on'
                                      : item.type === 'repost'
                                        ? 'reposted'
                                        : 'followed'}{' '}
                                  <span className="font-semibold">
                                    {item.recipientName}
                                  </span>
                                  {item.postTitle && (
                                    <>
                                      {' · '}
                                      <Link
                                        href={`/post/${item.postSlug}`}
                                        className="text-amber-700 dark:text-amber-400 hover:underline"
                                      >
                                        {item.postTitle}
                                      </Link>
                                    </>
                                  )}
                                </p>
                                {item.excerpt && (
                                  <p className="text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                                    &ldquo;{item.excerpt}&rdquo;
                                  </p>
                                )}
                              </div>
                            </div>
                            <span className="text-slate-400 whitespace-nowrap shrink-0">
                              {formatRelativeTime(item.createdAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="xl:col-span-5 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923] space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                        Signup Alert Audit Log
                      </h2>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                          {filteredSignupAlertLogs.length} of {bundle.signupAlertLogs.length} records
                        </span>
                        {hasActiveAlertLogFilters && (
                          <button
                            type="button"
                            onClick={() => {
                              setAlertLogQuery('');
                              setAlertLogStatusFilter('all');
                              setAlertLogProviderFilter('all');
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium text-[#9a3412] dark:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reset</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 min-w-[150px]">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          value={alertLogQuery}
                          onChange={(e) => setAlertLogQuery(e.target.value)}
                          placeholder="Search member, email, or error..."
                          className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
                        />
                      </div>

                      <select
                        value={alertLogStatusFilter}
                        onChange={(e) =>
                          setAlertLogStatusFilter(
                            e.target.value as
                              | 'all'
                              | 'sent'
                              | 'disabled'
                              | 'not_configured'
                              | 'failed'
                          )
                        }
                        aria-label="Filter alert logs by delivery status"
                        className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-800 dark:text-slate-200"
                      >
                        <option value="all">All Statuses</option>
                        <option value="sent">Sent</option>
                        <option value="failed">Failed</option>
                        <option value="disabled">Disabled</option>
                        <option value="not_configured">Not Configured</option>
                      </select>

                      <select
                        value={alertLogProviderFilter}
                        onChange={(e) =>
                          setAlertLogProviderFilter(e.target.value as 'all' | 'email' | 'google')
                        }
                        aria-label="Filter alert logs by auth provider"
                        className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-800 dark:text-slate-200"
                      >
                        <option value="all">All Providers</option>
                        <option value="email">Email</option>
                        <option value="google">Google</option>
                      </select>
                    </div>

                    {filteredSignupAlertLogs.length === 0 ? (
                      <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                        {bundle.signupAlertLogs.length === 0
                          ? 'No signup alerts logged yet.'
                          : 'No audit records match the current filters.'}
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredSignupAlertLogs.map((log) => (
                          <div key={log.id} className="py-3 first:pt-0 last:pb-0 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900 dark:text-white truncate">
                                {log.newUserName} ({log.newUserEmail})
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded font-medium shrink-0 ${
                                  log.deliveryStatus === 'sent'
                                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                                    : log.deliveryStatus === 'failed'
                                      ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                                      : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                                }`}
                              >
                                {log.deliveryStatus}
                              </span>
                            </div>
                            <p className="text-slate-500 dark:text-slate-400 mt-1">
                              {log.authProvider} → {log.recipientEmail} ·{' '}
                              {formatRelativeTime(log.createdAt)}
                            </p>
                            {log.errorMessage && (
                              <p className="text-rose-600 dark:text-rose-400 mt-0.5">
                                {log.errorMessage}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* 7. SETTINGS */}
              {activeMenu === 'settings' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <section className="lg:col-span-7 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923] space-y-5">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                          <Mail className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                          <span>New Member Signup Email Alerts</span>
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          Receive an instant email whenever someone creates a new email or
                          Google account.
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={savingAlerts}
                        onClick={() => {
                          const next = !alertEnabled;
                          setAlertEnabled(next);
                          void handleSaveSignupAlerts(next);
                        }}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                          alertEnabled
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {alertEnabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Alert Recipient Email
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="email"
                          value={alertRecipient}
                          onChange={(e) => setAlertRecipient(e.target.value)}
                          placeholder="devnaxrul@gmail.com"
                          className="flex-1 min-w-[220px] px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          disabled={savingAlerts}
                          onClick={() => void handleSaveSignupAlerts()}
                          className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 disabled:opacity-50"
                        >
                          {savingAlerts ? 'Saving...' : 'Save Preferences'}
                        </button>
                        <button
                          type="button"
                          disabled={testingAlerts}
                          onClick={() => void handleTestSignupEmail()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{testingAlerts ? 'Sending...' : 'Send Test Email'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0e14] text-xs flex flex-wrap items-center justify-between gap-2">
                      <span className="text-slate-600 dark:text-slate-400">
                        Email Transport Status:
                      </span>
                      <span
                        className={`font-semibold ${
                          deliveryConfig.configured
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {deliveryConfig.configured
                          ? `Configured (${deliveryConfig.channel})`
                          : 'Log Only (Configure RESEND_API_KEY)'}
                      </span>
                    </div>
                  </section>

                  <section className="lg:col-span-5 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923] space-y-4">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      <span>System &amp; Cache Controls</span>
                    </h2>
                    <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
                      <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                        <span>Administrator Email</span>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {user.email}
                        </span>
                      </div>
                      <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                        <span>Public Feed Cache</span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          25s SWR Active
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 py-2 border-b border-slate-100 dark:border-slate-800">
                        <span>Cloudflare R2 Storage</span>
                        <span
                          className={`font-semibold text-right ${
                            storageConfig.configured
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {storageConfig.configured
                            ? `Active (${
                                storageConfig.mode === 'binding'
                                  ? 'Worker Binding'
                                  : 'S3 API'
                              }${storageConfig.publicBaseUrl ? ' + CDN URL' : ' + /api/media'})`
                            : 'Missing R2 Credentials'}
                        </span>
                      </div>
                      <div className="pt-2 space-y-2">
                        <button
                          type="button"
                          disabled={migratingR2 || !storageConfig.configured}
                          onClick={() => void handleR2Migration()}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                        >
                          <RefreshCw className={`w-4 h-4 text-emerald-600 dark:text-emerald-400 ${migratingR2 ? 'animate-spin' : ''}`} />
                          <span>
                            {migratingR2
                              ? 'Migrating Images to R2...'
                              : 'Verify R2 & Migrate All Images'}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={flushingCache}
                          onClick={() => void handleFlushCache()}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Flame className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                          <span>
                            {flushingCache
                              ? 'Clearing Server Caches...'
                              : 'Flush All Public Caches Now'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </section>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Edit User Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-user-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#141923] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2
                id="edit-user-title"
                className="text-lg font-semibold text-slate-900 dark:text-white"
              >
                Edit Member Profile
              </h2>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                aria-label="Close edit modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveUserEdit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={editDisplayName}
                  onChange={(e) => setEditDisplayName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Bio
                </label>
                <textarea
                  rows={3}
                  maxLength={300}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0e14] text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingUserEdit || !editDisplayName.trim()}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 disabled:opacity-50"
                >
                  {savingUserEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.kind === 'user'
            ? 'Delete member account?'
            : deleteTarget?.kind === 'comment' || deleteTarget?.kind === 'bulk_comments'
              ? 'Remove comment(s)?'
              : deleteTarget?.kind === 'report'
                ? 'Delete report record?'
                : 'Delete essay(s)?'
        }
        description={
          deleteTarget
            ? `Permanently delete "${deleteTarget.label}"? This action cannot be undone.`
            : ''
        }
        confirmLabel="Confirm Delete"
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
      <EditPostDialog
        post={editingPost}
        onClose={() => setEditingPost(null)}
        onUpdated={() => {
          setEditingPost(null);
          router.refresh();
        }}
      />
    </div>
  );
}
