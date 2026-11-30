'use client';

import {
  Bookmark,
  BookOpen,
  Briefcase,
  Check,
  CheckCircle2,
  CornerDownRight,
  Edit3,
  Flag,
  Github,
  Globe,
  GraduationCap,
  Heart,
  Linkedin,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  Repeat2,
  Reply,
  ShoppingBag,
  Sparkles,
  Trash2,
  Twitter,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import ConfirmDeleteModal from '@/components/ConfirmDeleteModal';
import EditPostDialog from '@/components/EditPostDialog';
import JobApplicationDialog from '@/components/JobApplicationDialog';
import PostTemplateRenderer, {
  hasRenderableTemplateContent,
} from '@/components/PostTemplateRenderer';
import RepostModal from '@/components/RepostModal';
import SafeImage from '@/components/SafeImage';
import SharePostMenu from '@/components/SharePostMenu';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { GENERATED_ASSETS, type PostTemplateType } from '@/lib/constants';
import { getPostPath, getUserProfilePath, normalizePostType } from '@/lib/sanitize';
import type {
  AuthorPublicProfile,
  BlogPost,
  PollVoteSummary,
  PostComment,
} from '@/lib/types';

interface PostReaderClientProps {
  initialPost: BlogPost;
  highlightedContentHtml: string;
  initialAuthorProfile: AuthorPublicProfile | null;
  initialAuthorPosts: BlogPost[];
  initialRelatedPosts: BlogPost[];
  initialComments: PostComment[];
}

function getCompactPostLabel(item: BlogPost): string {
  return (
    item.title.trim() ||
    item.templateData?.pollQuestion ||
    item.templateData?.products?.[0]?.title ||
    item.templateData?.job?.jobTitle ||
    item.templateData?.chart?.title ||
    item.templateData?.quiz?.title ||
    item.templateData?.qaItems?.[0]?.question ||
    item.templateData?.documents?.[0]?.name ||
    item.templateData?.audio?.title ||
    item.templateData?.audios?.[0]?.title ||
    `${item.authorName}'s post`
  );
}

function AvatarCircle({
  name,
  photo,
  size = 'md',
}: {
  name: string;
  photo?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const initials =
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'B';

  const dim =
    size === 'lg'
      ? 'w-20 h-20 text-xl border-4 border-[#f0f2f5] dark:border-[#0d0f14] shadow-sm'
      : size === 'sm'
        ? 'w-9 h-9 text-xs border border-stone-200 dark:border-stone-700'
        : 'w-10 h-10 text-xs border border-stone-200 dark:border-stone-700';

  if (photo) {
    return (
      <img
        src={photo}
        alt={name}
        referrerPolicy="no-referrer"
        className={`${dim} rounded-full object-cover bg-[#f0f2f5] dark:bg-[#0d0f14] shrink-0`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${dim} rounded-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 font-semibold inline-flex items-center justify-center shrink-0`}
    >
      {initials}
    </span>
  );
}

export default function PostReaderClient({
  initialPost,
  highlightedContentHtml,
  initialAuthorProfile,
  initialAuthorPosts,
  initialRelatedPosts,
  initialComments,
}: PostReaderClientProps) {
  const router = useRouter();
  const { user, apiFetch, resolveMediaUrl } = useApp();

  const [post, setPost] = useState<BlogPost>(initialPost);
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null);
  const [applicantsOpen, setApplicantsOpen] = useState(false);
  const [authorProfile, setAuthorProfile] = useState<AuthorPublicProfile | null>(
    initialAuthorProfile
  );
  const [authorPosts] = useState<BlogPost[]>(initialAuthorPosts);
  const [relatedPosts, setRelatedPosts] = useState<BlogPost[]>(initialRelatedPosts);
  const [comments, setComments] = useState<PostComment[]>(initialComments);
  const [scrollProgress, setScrollProgress] = useState(0);

  const [commentBody, setCommentBody] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [replyingToId, setReplyingToId] = useState<number | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);
  const [liking, setLiking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [repostModalOpen, setRepostModalOpen] = useState(false);
  const [followingBusy, setFollowingBusy] = useState(false);
  const [busyRelatedFollowId, setBusyRelatedFollowId] = useState<number | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingPost, setDeletingPost] = useState(false);
  const [actionError, setActionError] = useState('');
  const [reportTarget, setReportTarget] = useState<{
    targetType: 'post' | 'comment';
    postId: number;
    commentId?: number;
    label: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState('Spam or misleading');
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportSuccessMsg, setReportSuccessMsg] = useState('');

  // Record view once per browser session for published essays
  useEffect(() => {
    if (post.status !== 'published') return;
    const key = `monograph_viewed_${post.id}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch {
      // Ignore storage restrictions
    }
    void apiFetch(`/api/posts/${post.id}/view`, { method: 'POST' });
  }, [apiFetch, post.id, post.status]);

  useEffect(() => {
    const onScroll = () => {
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (docHeight <= 0) {
        setScrollProgress(0);
        return;
      }
      setScrollProgress(Math.min(100, Math.round((window.scrollY / docHeight) * 100)));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleToggleLike = async () => {
    setActionError('');
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    setLiking(true);
    try {
      const res = await apiFetch(`/api/posts/${post.id}/like`, { method: 'POST' });
      const data = (await res.json().catch(() => ({}))) as {
        liked?: boolean;
        likesCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setActionError(data.error || 'Unable to update like.');
        return;
      }
      setPost((prev) => ({
        ...prev,
        likedByMe: Boolean(data.liked),
        likesCount: data.likesCount ?? prev.likesCount,
      }));
    } finally {
      setLiking(false);
    }
  };

  const handleToggleSave = async () => {
    setActionError('');
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch(`/api/posts/${post.id}/save`, { method: 'POST' });
      const data = (await res.json().catch(() => ({}))) as { saved?: boolean; error?: string };
      if (!res.ok) {
        setActionError(data.error || 'Unable to save post.');
        return;
      }
      setPost((prev) => ({ ...prev, savedByMe: Boolean(data.saved) }));
    } finally {
      setSaving(false);
    }
  };

  const handleOpenRepostModal = () => {
    setActionError('');
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    const targetAuthorId = post.repostedPost
      ? post.repostedPost.authorId
      : post.authorId;
    if (user.id === targetAuthorId) return;
    setRepostModalOpen(true);
  };

  const handlePollVoted = (targetId: number, nextSummary: PollVoteSummary) => {
    setPost((prev) => {
      if (prev.id === targetId) {
        return { ...prev, pollResults: nextSummary };
      }
      if (prev.repostedPost && prev.repostedPost.id === targetId) {
        return {
          ...prev,
          repostedPost: { ...prev.repostedPost, pollResults: nextSummary },
        };
      }
      return prev;
    });
  };

  const handleToggleFollow = async () => {
    if (!authorProfile) return;
    setActionError('');
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    if (user.id === authorProfile.id) return;
    setFollowingBusy(true);
    try {
      const res = await apiFetch(`/api/users/${authorProfile.id}/follow`, {
        method: 'POST',
      });
      const data = (await res.json().catch(() => ({}))) as {
        following?: boolean;
        followersCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setActionError(data.error || 'Unable to update follow status.');
        return;
      }
      setAuthorProfile((prev) =>
        prev
          ? {
              ...prev,
              followedByMe: Boolean(data.following),
              followersCount: data.followersCount ?? prev.followersCount,
            }
          : prev
      );
      setRelatedPosts((prev) =>
        prev.map((item) =>
          item.authorId === authorProfile.id
            ? {
                ...item,
                authorFollowedByMe: Boolean(data.following),
                authorFollowersCount: data.followersCount ?? item.authorFollowersCount,
              }
            : item
        )
      );
    } finally {
      setFollowingBusy(false);
    }
  };

  const handleToggleFollowRelated = async (targetAuthorId: number) => {
    setActionError('');
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    if (user.id === targetAuthorId || busyRelatedFollowId === targetAuthorId) return;
    setBusyRelatedFollowId(targetAuthorId);
    try {
      const res = await apiFetch(`/api/users/${targetAuthorId}/follow`, {
        method: 'POST',
      });
      const data = (await res.json().catch(() => ({}))) as {
        following?: boolean;
        followersCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setActionError(data.error || 'Unable to update follow status.');
        return;
      }
      const nextFollowing = Boolean(data.following);
      setRelatedPosts((prev) =>
        prev.map((item) =>
          item.authorId === targetAuthorId
            ? {
                ...item,
                authorFollowedByMe: nextFollowing,
                authorFollowersCount: data.followersCount ?? item.authorFollowersCount,
              }
            : item
        )
      );
      setAuthorProfile((prev) =>
        prev && prev.id === targetAuthorId
          ? {
              ...prev,
              followedByMe: nextFollowing,
              followersCount: data.followersCount ?? prev.followersCount,
            }
          : prev
      );
    } finally {
      setBusyRelatedFollowId(null);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    setActionError('');
    setSubmittingComment(true);
    try {
      const res = await apiFetch(`/api/posts/${post.id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: commentBody.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { comment?: PostComment; error?: string };
      if (!res.ok || !data.comment) {
        setActionError(data.error || 'Unable to post comment.');
        return;
      }
      setComments((prev) => [data.comment!, ...prev]);
      setPost((prev) => ({ ...prev, commentsCount: prev.commentsCount + 1 }));
      setCommentBody('');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleAddReply = async (e: React.FormEvent, parentId: number) => {
    e.preventDefault();
    if (!replyBody.trim()) return;
    setActionError('');
    setSubmittingReply(true);
    try {
      const res = await apiFetch(`/api/posts/${post.id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: replyBody.trim(), parentId }),
      });
      const data = (await res.json().catch(() => ({}))) as { comment?: PostComment; error?: string };
      if (!res.ok || !data.comment) {
        setActionError(data.error || 'Unable to post reply.');
        return;
      }
      setComments((prev) => [...prev, data.comment!]);
      setPost((prev) => ({ ...prev, commentsCount: prev.commentsCount + 1 }));
      setReplyBody('');
      setReplyingToId(null);
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    setActionError('');
    const res = await apiFetch(
      `/api/posts/${post.id}/comments?commentId=${commentId}`,
      { method: 'DELETE' }
    );
    if (res.ok) {
      const idsToRemove = new Set<number>([commentId]);
      let added = true;
      while (added) {
        added = false;
        for (const item of comments) {
          if (item.parentId && idsToRemove.has(item.parentId) && !idsToRemove.has(item.id)) {
            idsToRemove.add(item.id);
            added = true;
          }
        }
      }
      if (replyingToId && idsToRemove.has(replyingToId)) {
        setReplyingToId(null);
        setReplyBody('');
      }
      setComments((prev) => prev.filter((c) => !idsToRemove.has(c.id)));
      setPost((prev) => ({
        ...prev,
        commentsCount: Math.max(0, prev.commentsCount - idsToRemove.size),
      }));
    } else {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setActionError(data.error || 'Unable to remove comment.');
    }
  };

  const { topLevelComments, repliesByParentId } = useMemo(() => {
    const idSet = new Set(comments.map((c) => c.id));
    const topLevel: PostComment[] = [];
    const byParent = new Map<number, PostComment[]>();

    for (const c of comments) {
      if (c.parentId && idSet.has(c.parentId)) {
        const list = byParent.get(c.parentId) ?? [];
        list.push(c);
        byParent.set(c.parentId, list);
      } else {
        topLevel.push(c);
      }
    }

    topLevel.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    for (const [, list] of byParent) {
      list.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    }

    return { topLevelComments: topLevel, repliesByParentId: byParent };
  }, [comments]);

  const handleConfirmDeletePost = async () => {
    setDeletingPost(true);
    try {
      const res = await apiFetch(`/api/posts/${post.id}`, { method: 'DELETE' });
      if (res.ok) {
        setConfirmDeleteOpen(false);
        router.push('/profile');
      } else {
        setActionError('Unable to delete this post.');
      }
    } finally {
      setDeletingPost(false);
    }
  };

  const openReportDialog = (target: {
    targetType: 'post' | 'comment';
    postId: number;
    commentId?: number;
    label: string;
  }) => {
    if (!user) {
      router.push('/auth?mode=login');
      return;
    }
    setActionError('');
    setReportReason('Spam or misleading');
    setReportDetails('');
    setReportTarget(target);
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget) return;
    setSubmittingReport(true);
    try {
      const res = await apiFetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: reportTarget.targetType,
          postId: reportTarget.postId,
          commentId: reportTarget.commentId,
          reason: reportReason,
          details: reportDetails.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        duplicate?: boolean;
      };
      if (!res.ok) {
        setActionError(data.error || 'Unable to submit report.');
        setReportTarget(null);
        return;
      }
      setReportTarget(null);
      setReportSuccessMsg(
        data.duplicate
          ? 'You have already reported this item. Moderators will review it shortly.'
          : 'Report submitted to the moderation queue. Thank you for helping keep blozee trustworthy.'
      );
      setTimeout(() => setReportSuccessMsg(''), 6000);
    } finally {
      setSubmittingReport(false);
    }
  };

  const isAuthor = user?.id === post.authorId;
  const socialLinks = authorProfile
    ? [
        { label: 'Website', href: authorProfile.websiteUrl, icon: Globe },
        { label: 'X', href: authorProfile.twitterUrl, icon: Twitter },
        { label: 'GitHub', href: authorProfile.githubUrl, icon: Github },
        { label: 'LinkedIn', href: authorProfile.linkedinUrl, icon: Linkedin },
      ].filter((item) => Boolean(item.href))
    : [];

  return (
    <>
      {/* Reading Depth Progress Line */}
      <div className="fixed top-12 left-0 right-0 h-0.5 z-30 bg-transparent pointer-events-none">
        <div
          className="h-full bg-[#9a3412] dark:bg-[#ea8c55] transition-[width] duration-100"
          style={{ width: `${scrollProgress}%` }}
        />
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        <div className="flex flex-col lg:flex-row items-start gap-6">
          {/* LEFT COLUMN: User Profile Card + Author's Other Posts */}
          <aside className="w-full lg:w-64 xl:w-72 shrink-0 lg:sticky lg:top-20 space-y-5 order-2 lg:order-1">
            {authorProfile && (
              <div className="rounded-xl bg-transparent overflow-hidden">
                <div className="h-24 w-full rounded-xl bg-stone-200/40 dark:bg-stone-800/40 overflow-hidden">
                  <SafeImage
                    src={
                      authorProfile.bannerUrl ||
                      resolveMediaUrl(GENERATED_ASSETS.defaultBanner)
                    }
                    alt={`${authorProfile.displayName} banner`}
                    fallbackLabel={authorProfile.displayName}
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="px-5 pt-0 pb-5">
                  <div className="-mt-10 mb-3 flex items-end justify-between gap-3 relative z-10">
                    <Link
                      href={getUserProfilePath(authorProfile)}
                      aria-label={`View ${authorProfile.displayName}'s profile`}
                    >
                      <AvatarCircle
                        name={authorProfile.displayName}
                        photo={authorProfile.photoUrl}
                        size="lg"
                      />
                    </Link>

                    {isAuthor ? (
                      <Link
                        href="/profile"
                        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-300/80 dark:border-stone-700 text-stone-800 dark:text-stone-200 hover:bg-stone-200/60 dark:hover:bg-stone-800/60 transition-colors"
                      >
                        Your Profile
                      </Link>
                    ) : (
                      <button
                        type="button"
                        disabled={followingBusy}
                        onClick={() => void handleToggleFollow()}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap disabled:opacity-70 ${
                          authorProfile.followedByMe
                            ? 'border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 hover:bg-stone-200/60 dark:hover:bg-stone-800/60'
                            : 'bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950'
                        }`}
                      >
                        {followingBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : authorProfile.followedByMe ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <UserPlus className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {authorProfile.followedByMe ? 'Following' : 'Follow'}
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Link
                      href={getUserProfilePath(authorProfile)}
                      className="text-lg font-semibold text-stone-950 dark:text-stone-50 hover:text-[#9a3412] dark:hover:text-[#ea8c55] hover:underline transition-colors"
                    >
                      {authorProfile.displayName}
                    </Link>
                    {authorProfile.emailVerified && (
                      <CheckCircle2
                        aria-label="Verified author"
                        className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55] shrink-0"
                      />
                    )}
                  </div>

                  {authorProfile.username && (
                    <p className="text-xs font-medium text-stone-500 dark:text-stone-400 mt-0.5">
                      @{authorProfile.username}
                    </p>
                  )}

                  {authorProfile.bio && (
                    <p className="mt-2 text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
                      {authorProfile.bio}
                    </p>
                  )}

                  {authorProfile.skills && authorProfile.skills.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {authorProfile.skills.slice(0, 6).map((skill) => (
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
                  <div className="mt-4 pt-4 border-t border-stone-200/80 dark:border-stone-800 grid grid-cols-3 gap-2 text-center">
                    <Link
                      href={`/connections?userId=${authorProfile.id}&tab=followers`}
                      className="rounded-lg py-1 px-1 hover:bg-stone-100 dark:hover:bg-stone-800/70 transition-colors group"
                    >
                      <p className="text-base font-semibold text-stone-950 dark:text-stone-50 group-hover:text-[#9a3412] dark:group-hover:text-[#ea8c55] tabular-nums transition-colors">
                        {authorProfile.followersCount.toLocaleString()}
                      </p>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400">
                        Followers
                      </p>
                    </Link>
                    <Link
                      href={`/connections?userId=${authorProfile.id}&tab=following`}
                      className="rounded-lg py-1 px-1 hover:bg-stone-100 dark:hover:bg-stone-800/70 transition-colors group"
                    >
                      <p className="text-base font-semibold text-stone-950 dark:text-stone-50 group-hover:text-[#9a3412] dark:group-hover:text-[#ea8c55] tabular-nums transition-colors">
                        {authorProfile.followingCount.toLocaleString()}
                      </p>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400">
                        Following
                      </p>
                    </Link>
                    <div className="py-1 px-1">
                      <p className="text-base font-semibold text-stone-950 dark:text-stone-50 tabular-nums">
                        {authorProfile.postsCount.toLocaleString()}
                      </p>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400">
                        Posts
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-stone-200/80 dark:border-stone-800 flex items-center justify-between gap-2">
                    {socialLinks.length > 0 ? (
                      <div className="flex items-center gap-2">
                        {socialLinks.map(({ label, href, icon: Icon }) => (
                          <a
                            key={label}
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={label}
                            title={label}
                            className="w-8 h-8 rounded-lg border border-stone-300/80 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:border-[#9a3412] dark:hover:border-[#ea8c55] hover:text-[#9a3412] dark:hover:text-[#ea8c55] inline-flex items-center justify-center transition-colors"
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </a>
                        ))}
                      </div>
                    ) : (
                      <span />
                    )}
                    <Link
                      href={getUserProfilePath(authorProfile)}
                      className="text-xs font-semibold text-[#9a3412] dark:text-[#ea8c55] hover:underline whitespace-nowrap"
                    >
                      View Profile →
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {/* Author's Other Posts (Transparent) */}
            <div className="p-2 sm:p-3 bg-transparent">
              <h3 className="text-sm font-semibold text-stone-950 dark:text-stone-50 flex items-center gap-2 mb-4">
                <BookOpen className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" />
                More by {post.authorName}
              </h3>

              {authorPosts.length === 0 ? (
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  No other published essays by this author yet.
                </p>
              ) : (
                <div className="divide-y divide-stone-200/80 dark:divide-stone-800/80">
                  {authorPosts.map((item) => (
                    <Link
                      key={item.id}
                      href={getPostPath(item)}
                      className="block py-3 first:pt-0 last:pb-0 group"
                    >
                      <p className="text-sm font-medium text-stone-900 dark:text-stone-100 group-hover:text-[#9a3412] dark:group-hover:text-[#ea8c55] transition-colors line-clamp-2 leading-snug">
                        {getCompactPostLabel(item)}
                      </p>
                      <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 tabular-nums">
                        {item.readingTimeMinutes} min ·{' '}
                        {item.likesCount.toLocaleString()} likes
                      </p>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </aside>

          {/* CENTER COLUMN: Paper 1 (Main Essay) + Paper 2 (Comments) — Only Center Cards Have Bg */}
          <main className="flex-1 min-w-0 w-full space-y-6 order-1 lg:order-2">
            {/* PAPER 1: Main Post */}
            <article className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-4 sm:p-5 shadow-2xs">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-stone-200/80 dark:border-stone-800">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Link
                    href={getUserProfilePath({
                      id: post.authorId,
                      username: post.authorUsername,
                    })}
                    className="shrink-0"
                  >
                    <AvatarCircle
                      photo={resolveMediaUrl(post.authorPhoto)}
                      name={post.authorName}
                      size="sm"
                    />
                  </Link>
                  <div className="min-w-0">
                    <Link
                      href={getUserProfilePath({
                        id: post.authorId,
                        username: post.authorUsername,
                      })}
                      className="text-sm font-semibold text-stone-950 dark:text-stone-50 hover:text-[#9a3412] dark:hover:text-[#ea8c55] truncate block transition-colors"
                    >
                      {post.authorName}
                    </Link>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                      {normalizePostType(post.type, post.templateType) === 'article' &&
                        post.category && (
                          <>
                            <span className="font-semibold text-[#9a3412] dark:text-[#ea8c55]">
                              {post.category}
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                      {normalizePostType(post.type, post.templateType) === 'course' && (
                        <>
                          <span className="inline-flex items-center gap-1 font-semibold text-[#9a3412] dark:text-[#ea8c55]">
                            <GraduationCap className="w-3.5 h-3.5" />
                            <span>Course</span>
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      {normalizePostType(post.type, post.templateType) === 'product' && (
                        <>
                          <span className="inline-flex items-center gap-1 font-semibold text-[#9a3412] dark:text-[#ea8c55]">
                            <ShoppingBag className="w-3.5 h-3.5" />
                            <span>Product</span>
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      {normalizePostType(post.type, post.templateType) === 'job' && (
                        <>
                          <span className="inline-flex items-center gap-1 font-semibold text-[#9a3412] dark:text-[#ea8c55]">
                            <Briefcase className="w-3.5 h-3.5" />
                            <span>Job</span>
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span>
                        {new Date(post.publishedAt).toLocaleDateString('en-US', {
                          month: 'long',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{post.readingTimeMinutes} min read</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {post.viewsCount.toLocaleString()} views
                      </span>
                    </div>
                  </div>
                </div>

                {isAuthor && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Post options"
                        className="text-stone-500 hover:text-stone-950 dark:text-stone-400 dark:hover:text-stone-50 shrink-0"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-44">
                      <DropdownMenuItem onClick={() => setEditingPost(post)}>
                        <Edit3 className="w-3.5 h-3.5 mr-2" />
                        <span>Edit</span>
                      </DropdownMenuItem>
                      {(post.type === 'job' || post.templateType === 'jobs') && (
                        <DropdownMenuItem onClick={() => setApplicantsOpen(true)}>
                          <Users className="w-3.5 h-3.5 mr-2" />
                          <span>Applications</span>
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => setConfirmDeleteOpen(true)}
                        className="text-red-600 dark:text-red-400 focus:text-red-600 dark:focus:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5 mr-2" />
                        <span>Delete</span>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>

              {(() => {
                const postType = normalizePostType(post.type, post.templateType);
                const effectiveTemplateType: PostTemplateType =
                  postType === 'product'
                    ? 'product'
                    : postType === 'job'
                      ? 'jobs'
                      : postType === 'course'
                        ? 'course'
                        : postType === 'article'
                          ? 'article'
                          : post.templateType || 'post';

                const plainBody = post.contentHtml
                  .replace(/<[^>]+>/g, ' ')
                  .replace(/\s+/g, ' ')
                  .trim();
                const showProductHeading =
                  postType === 'product' &&
                  Boolean(post.title.trim()) &&
                  (!plainBody || post.title.trim() !== plainBody);

                return (
                  <>
                    {post.status === 'draft' && (
                      <div className="mt-2.5">
                        <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-xs font-medium">
                          Draft
                        </span>
                      </div>
                    )}

                    {!post.repostedPost &&
                      (postType === 'article' ||
                        postType === 'course' ||
                        showProductHeading ||
                        (postType === 'job' && !post.templateData?.job)) &&
                      post.title.trim() && (
                        <div className="space-y-2 mt-4">
                          <h1 className="font-display text-2xl sm:text-4xl font-semibold tracking-tight text-stone-950 dark:text-stone-50 leading-tight">
                            {post.title}
                          </h1>
                          {post.subtitle.trim() && (
                            <p className="text-base sm:text-lg text-stone-600 dark:text-stone-300 leading-relaxed">
                              {post.subtitle}
                            </p>
                          )}
                        </div>
                      )}

                    {post.repostedPost ? (
                      <div className="my-6 space-y-4">
                        {highlightedContentHtml && (
                          <div
                            className="editorial-prose"
                            dangerouslySetInnerHTML={{ __html: highlightedContentHtml }}
                          />
                        )}
                        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-[#101216] overflow-hidden">
                          <div className="p-5 space-y-2.5">
                            <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                              <Link
                                href={getUserProfilePath({
                                  id: post.repostedPost.authorId,
                                  username: post.repostedPost.authorUsername,
                                })}
                                className="font-semibold text-stone-800 dark:text-stone-200 hover:text-[#9a3412] dark:hover:text-[#ea8c55]"
                              >
                                {post.repostedPost.authorName}
                              </Link>
                            </div>
                            {post.repostedPost.title.trim() && (
                              <Link
                                href={getPostPath({
                                  id: post.repostedPost.id,
                                  slug: post.repostedPost.slug,
                                })}
                                className="group block"
                              >
                                <h2 className="font-display text-xl font-semibold text-stone-950 dark:text-stone-50 group-hover:text-[#9a3412] dark:group-hover:text-[#ea8c55] transition-colors">
                                  {post.repostedPost.title}
                                </h2>
                              </Link>
                            )}
                            {(post.repostedPost.subtitle || post.repostedPost.excerpt) && (
                              <p className="text-sm text-stone-600 dark:text-stone-300">
                                {post.repostedPost.subtitle || post.repostedPost.excerpt}
                              </p>
                            )}
                          </div>
                          {hasRenderableTemplateContent(
                            post.repostedPost.templateType,
                            post.repostedPost.templateData
                          ) ? (
                            <div className="px-5 pb-5">
                              <PostTemplateRenderer
                                postId={post.repostedPost.id}
                                templateType={post.repostedPost.templateType}
                                templateData={post.repostedPost.templateData}
                                pollResults={post.repostedPost.pollResults ?? null}
                                compact
                                onPollVoted={(s) =>
                                  handlePollVoted(post.repostedPost!.id, s)
                                }
                              />
                            </div>
                          ) : post.repostedPost.coverImage ? (
                            <Link
                              href={getPostPath({
                                id: post.repostedPost.id,
                                slug: post.repostedPost.slug,
                              })}
                              className="block aspect-[16/9] border-t border-stone-200 dark:border-stone-800 overflow-hidden"
                            >
                              <SafeImage
                                src={post.repostedPost.coverImage}
                                alt={post.repostedPost.title}
                                fallbackLabel={post.repostedPost.title}
                                className="w-full h-full object-cover"
                              />
                            </Link>
                          ) : null}
                        </div>
                      </div>
                    ) : (
                      <>
                        {post.coverImage &&
                          postType !== 'product' &&
                          postType !== 'job' &&
                          !(post.templateData?.media?.length) &&
                          effectiveTemplateType !== 'carousel' &&
                          effectiveTemplateType !== 'gallery' && (
                            <figure className="my-7">
                              <div className="aspect-[16/9] rounded-xl overflow-hidden border border-stone-200/80 dark:border-stone-800">
                                <SafeImage
                                  src={post.coverImage}
                                  alt={post.title}
                                  fallbackLabel={post.title}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                            </figure>
                          )}

                        {hasRenderableTemplateContent(
                          effectiveTemplateType,
                          post.templateData,
                          post.courseLessons
                        ) && (
                          <div className="my-4">
                            <PostTemplateRenderer
                              postId={post.id}
                              templateType={effectiveTemplateType}
                              templateData={post.templateData}
                              courseLessons={post.courseLessons}
                              pollResults={post.pollResults ?? null}
                              compact
                              isAuthor={isAuthor}
                              jobAppliedByMe={post.jobAppliedByMe}
                              onPollVoted={(s) => handlePollVoted(post.id, s)}
                            />
                          </div>
                        )}

                        {highlightedContentHtml &&
                          !(postType === 'job' && Boolean(post.templateData?.job)) && (
                            <div
                              className="editorial-prose mt-6"
                              dangerouslySetInnerHTML={{ __html: highlightedContentHtml }}
                            />
                          )}
                      </>
                    )}
                  </>
                );
              })()}

              {/* Clickable Tags */}
              {post.tags.length > 0 && (
                <div className="mt-9 pt-5 border-t border-stone-200/80 dark:border-stone-800 flex flex-wrap items-center gap-3 text-xs font-semibold text-stone-600 dark:text-stone-300">
                  {post.tags.map((tag) => (
                    <Link
                      key={tag}
                      href={`/?tag=${encodeURIComponent(tag)}`}
                      className="hover:text-[#9a3412] dark:hover:text-[#ea8c55] hover:underline"
                    >
                      #{tag}
                    </Link>
                  ))}
                </div>
              )}

              {/* Bottom Action Strip: Icons and counts only */}
              <div className="mt-4 pt-3.5 border-t border-stone-200/80 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    disabled={liking || post.status !== 'published'}
                    onClick={() => void handleToggleLike()}
                    aria-label={post.likedByMe ? 'Unlike post' : 'Like post'}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors tabular-nums disabled:opacity-75 ${
                      post.likedByMe
                        ? 'border-[#9a3412] dark:border-[#ea8c55] bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                        : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1e222d] hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-200'
                    }`}
                  >
                    {liking ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Heart
                        className={`w-4 h-4 ${post.likedByMe ? 'fill-current' : ''}`}
                      />
                    )}
                    <span>{post.likesCount.toLocaleString()}</span>
                  </button>

                  <a
                    href="#discussion"
                    aria-label="Comments"
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1e222d] hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-200 tabular-nums"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>{post.commentsCount.toLocaleString()}</span>
                  </a>

                  {!isAuthor && (
                    <button
                      type="button"
                      disabled={post.status !== 'published'}
                      onClick={handleOpenRepostModal}
                      aria-label={post.repostedByMe ? 'Manage repost' : 'Repost'}
                      title={
                        post.repostedByMe
                          ? 'Manage or remove repost'
                          : 'Share this post to your feed'
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors tabular-nums disabled:opacity-75 ${
                        post.repostedByMe
                          ? 'border-[#9a3412] dark:border-[#ea8c55] bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                          : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1e222d] hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-200'
                      }`}
                    >
                      <Repeat2 className="w-4 h-4" />
                      {post.repostsCount > 0 && (
                        <span>{post.repostsCount.toLocaleString()}</span>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={saving || post.status !== 'published'}
                    onClick={() => void handleToggleSave()}
                    aria-label={post.savedByMe ? 'Saved' : 'Save'}
                    title={post.savedByMe ? 'Saved' : 'Save'}
                    className={`inline-flex items-center justify-center p-2 text-xs font-medium rounded-lg border transition-colors disabled:opacity-75 ${
                      post.savedByMe
                        ? 'border-[#9a3412] dark:border-[#ea8c55] bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                        : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1e222d] hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-200'
                    }`}
                  >
                    {saving ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Bookmark
                        className={`w-4 h-4 ${post.savedByMe ? 'fill-current' : ''}`}
                      />
                    )}
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  {post.status === 'published' && !isAuthor && (
                    <button
                      type="button"
                      onClick={() =>
                        openReportDialog({
                          targetType: 'post',
                          postId: post.id,
                          label: post.title,
                        })
                      }
                      aria-label="Report post"
                      title="Report post"
                      className="inline-flex items-center justify-center p-2 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1e222d] hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-300 hover:text-amber-700 dark:hover:text-amber-400 transition-colors"
                    >
                      <Flag className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <SharePostMenu
                    postId={post.id}
                    postSlug={post.slug}
                    title={post.title}
                    compact
                    iconOnly
                  />
                </div>
              </div>

              {actionError && (
                <div className="mt-4 p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                  {actionError}
                </div>
              )}

              {reportSuccessMsg && (
                <div className="mt-4 p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-300">
                  {reportSuccessMsg}
                </div>
              )}
            </article>

            {/* PAPER 2: Comments Section */}
            <section
              id="discussion"
              className="rounded-xl border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-4 shadow-2xs"
            >
              <h2 className="text-lg font-semibold text-stone-950 dark:text-stone-50 mb-3">
                Discussion ({comments.length})
              </h2>

              {user ? (
                user.emailVerified ? (
                  <form onSubmit={handleAddComment} className="mb-5">
                    <textarea
                      value={commentBody}
                      onChange={(e) => setCommentBody(e.target.value)}
                      rows={3}
                      maxLength={2000}
                      placeholder="Write a thoughtful comment..."
                      className="w-full px-4 py-3 text-sm rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#101216] text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:bg-white dark:focus:bg-[#1e222d] focus:border-[#9a3412] dark:focus:border-[#ea8c55]"
                      required
                    />
                    <div className="mt-2.5 flex justify-end">
                      <button
                        type="submit"
                        disabled={submittingComment || !commentBody.trim()}
                        className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 disabled:opacity-50 transition-colors"
                      >
                        {submittingComment ? 'Posting...' : 'Post Comment'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="mb-6 p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-sm text-amber-900 dark:text-amber-200">
                    Verify your email address in{' '}
                    <Link href="/settings" className="underline font-semibold">
                      Settings
                    </Link>{' '}
                    to post comments.
                  </div>
                )
              ) : (
                <div className="mb-6 p-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#101216] flex flex-wrap items-center justify-between gap-4">
                  <p className="text-sm text-stone-600 dark:text-stone-400">
                    Sign in to like, save, or join the conversation.
                  </p>
                  <Link
                    href="/auth?mode=login"
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
                  >
                    Sign In
                  </Link>
                </div>
              )}

              {comments.length === 0 ? (
                <p className="text-sm text-stone-500 dark:text-stone-400 py-6 border-t border-stone-200/80 dark:border-stone-800">
                  No comments yet. Be the first to respond.
                </p>
              ) : (
                <div className="divide-y divide-stone-200/80 dark:divide-stone-800 border-t border-stone-200/80 dark:border-stone-800">
                  {topLevelComments.map((comment) => {
                    const renderCommentBranch = (
                      item: PostComment,
                      depth = 0
                    ): React.ReactNode => {
                      const canDelete =
                        user?.id === item.authorId || user?.id === post.authorId;
                      const followerCount = item.authorFollowersCount ?? 0;
                      const replies = repliesByParentId.get(item.id) ?? [];
                      const isReplyingHere = replyingToId === item.id;

                      return (
                        <div
                          key={item.id}
                          className={
                            depth === 0
                              ? 'py-5 first:pt-5 last:pb-1'
                              : 'pt-4 mt-3 border-t border-stone-100 dark:border-stone-800/70'
                          }
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <Link
                                href={getUserProfilePath({
                                  id: item.authorId,
                                  username: item.authorUsername,
                                })}
                                aria-label={`View ${item.authorName}'s profile`}
                                className="shrink-0"
                              >
                                <AvatarCircle
                                  name={item.authorName}
                                  photo={item.authorPhoto}
                                  size="sm"
                                />
                              </Link>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <Link
                                    href={getUserProfilePath({
                                      id: item.authorId,
                                      username: item.authorUsername,
                                    })}
                                    className="text-sm font-semibold text-stone-950 dark:text-stone-50 hover:text-[#9a3412] dark:hover:text-[#ea8c55] hover:underline truncate transition-colors"
                                  >
                                    {item.authorName}
                                  </Link>
                                  {item.authorId === post.authorId && (
                                    <span className="text-[11px] font-semibold text-[#9a3412] dark:text-[#ea8c55]">
                                      Author
                                    </span>
                                  )}
                                  <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                                    · {followerCount.toLocaleString()}{' '}
                                    {followerCount === 1 ? 'follower' : 'followers'}
                                  </span>
                                </div>
                                <p className="text-xs text-stone-500 dark:text-stone-500">
                                  {new Date(item.createdAt).toLocaleDateString('en-US', {
                                    month: 'short',
                                    day: 'numeric',
                                    year: 'numeric',
                                  })}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  if (!user) {
                                    router.push('/auth?mode=login');
                                    return;
                                  }
                                  if (!user.emailVerified) {
                                    setActionError(
                                      'Verify your email address in Settings to reply.'
                                    );
                                    return;
                                  }
                                  if (isReplyingHere) {
                                    setReplyingToId(null);
                                    setReplyBody('');
                                  } else {
                                    setReplyingToId(item.id);
                                    setReplyBody('');
                                  }
                                }}
                                className={`inline-flex items-center gap-1 text-xs font-medium transition-colors ${
                                  isReplyingHere
                                    ? 'text-[#9a3412] dark:text-[#ea8c55]'
                                    : 'text-stone-500 hover:text-[#9a3412] dark:text-stone-400 dark:hover:text-[#ea8c55]'
                                }`}
                              >
                                <Reply className="w-3.5 h-3.5" />
                                <span>{isReplyingHere ? 'Cancel' : 'Reply'}</span>
                              </button>

                              {user?.id !== item.authorId && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openReportDialog({
                                      targetType: 'comment',
                                      postId: post.id,
                                      commentId: item.id,
                                      label: `Comment by ${item.authorName}`,
                                    })
                                  }
                                  title="Report comment"
                                  className="inline-flex items-center gap-1 text-xs text-stone-400 hover:text-amber-700 dark:hover:text-amber-400"
                                >
                                  <Flag className="w-3 h-3" />
                                  <span>Report</span>
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteComment(item.id)}
                                  title={
                                    user?.id === post.authorId && user?.id !== item.authorId
                                      ? 'Remove comment as post author'
                                      : 'Remove your comment'
                                  }
                                  className="inline-flex items-center gap-1 text-xs font-medium text-stone-500 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Remove</span>
                                </button>
                              )}
                            </div>
                          </div>

                          <p className="mt-2.5 pl-12 text-sm text-stone-700 dark:text-stone-300 leading-relaxed whitespace-pre-wrap">
                            {item.body}
                          </p>

                          {isReplyingHere && (
                            <form
                              onSubmit={(e) => void handleAddReply(e, item.id)}
                              className="mt-3 pl-12"
                            >
                              <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 mb-1.5">
                                <CornerDownRight className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                                <span>
                                  Replying to{' '}
                                  <strong className="text-stone-800 dark:text-stone-200">
                                    {item.authorName}
                                  </strong>
                                </span>
                              </div>
                              <textarea
                                value={replyBody}
                                onChange={(e) => setReplyBody(e.target.value)}
                                rows={2}
                                maxLength={2000}
                                autoFocus
                                placeholder={`Write a reply to ${item.authorName}...`}
                                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#101216] text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:bg-white dark:focus:bg-[#1e222d] focus:border-[#9a3412] dark:focus:border-[#ea8c55]"
                                required
                              />
                              <div className="mt-2 flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplyingToId(null);
                                    setReplyBody('');
                                  }}
                                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="submit"
                                  disabled={submittingReply || !replyBody.trim()}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 disabled:opacity-50 transition-colors"
                                >
                                  {submittingReply && (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  )}
                                  <span>{submittingReply ? 'Posting...' : 'Post Reply'}</span>
                                </button>
                              </div>
                            </form>
                          )}

                          {replies.length > 0 && (
                            <div
                              className={
                                depth < 3
                                  ? 'mt-3 ml-5 sm:ml-10 pl-4 border-l border-stone-200 dark:border-stone-800'
                                  : 'mt-3 pl-2'
                              }
                            >
                              {replies.map((reply) => renderCommentBranch(reply, depth + 1))}
                            </div>
                          )}
                        </div>
                      );
                    };

                    return renderCommentBranch(comment, 0);
                  })}
                </div>
              )}
            </section>
          </main>

          {/* RIGHT COLUMN: Transparent Related Posts */}
          <aside className="w-full lg:w-64 xl:w-72 shrink-0 lg:sticky lg:top-20 space-y-5 order-3 bg-transparent">
            <div className="p-2 sm:p-3 bg-transparent">
              <h3 className="text-sm font-semibold text-stone-950 dark:text-stone-50 flex items-center gap-2 mb-4">
                <Sparkles className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" />
                Related Posts
              </h3>

              {relatedPosts.length === 0 ? (
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  More related essays will appear here soon.
                </p>
              ) : (
                <div className="divide-y divide-stone-200/80 dark:divide-stone-800/80">
                  {relatedPosts.map((item) => {
                    const authorHref = getUserProfilePath({
                      id: item.authorId,
                      username: item.authorUsername,
                    });
                    const isSelf = user?.id === item.authorId;
                    const busy = busyRelatedFollowId === item.authorId;
                    return (
                      <div key={item.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            href={authorHref}
                            className="flex items-center gap-2 min-w-0 flex-1 group/author"
                          >
                            <AvatarCircle
                              name={item.authorName}
                              photo={item.authorPhoto}
                              size="sm"
                            />
                            <span className="text-xs font-semibold text-stone-800 dark:text-stone-200 group-hover/author:text-[#9a3412] dark:group-hover/author:text-[#ea8c55] truncate transition-colors">
                              {item.authorName}
                            </span>
                          </Link>

                          {!isSelf && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleFollowRelated(item.authorId)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 disabled:opacity-65 ${
                                item.authorFollowedByMe
                                  ? 'border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200'
                                  : 'border-[#9a3412]/35 dark:border-[#ea8c55]/45 text-[#9a3412] dark:text-[#ea8c55] hover:bg-[#9a3412]/5 dark:hover:bg-[#ea8c55]/10'
                              }`}
                            >
                              {busy ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : item.authorFollowedByMe ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <UserPlus className="w-3 h-3" />
                              )}
                              <span>
                                {item.authorFollowedByMe ? 'Following' : 'Follow'}
                              </span>
                            </button>
                          )}
                        </div>

                        <Link href={getPostPath(item)} className="block group">
                          <p className="text-sm font-medium text-stone-900 dark:text-stone-100 group-hover:text-[#9a3412] dark:group-hover:text-[#ea8c55] transition-colors line-clamp-2 leading-snug">
                            {getCompactPostLabel(item)}
                          </p>
                          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-1 truncate tabular-nums">
                            {item.viewsCount.toLocaleString()} views ·{' '}
                            {item.likesCount.toLocaleString()} likes
                          </p>
                        </Link>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>

      <ConfirmDeleteModal
        open={confirmDeleteOpen}
        title="Delete this post?"
        description={`"${post.title}" will be permanently removed along with its comments and analytics.`}
        loading={deletingPost}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => void handleConfirmDeletePost()}
      />

      <RepostModal
        open={repostModalOpen}
        post={post}
        onClose={() => setRepostModalOpen(false)}
        onSuccess={({ reposted, repostsCount }) => {
          setPost((prev) => ({
            ...prev,
            repostedByMe: reposted,
            repostsCount,
          }));
        }}
      />

      <Dialog
        open={Boolean(reportTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setReportTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <Flag className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>
                Report {reportTarget?.targetType === 'comment' ? 'Comment' : 'Essay'}
              </span>
            </DialogTitle>
            {reportTarget?.label && (
              <DialogDescription className="text-xs line-clamp-1">
                {reportTarget.label}
              </DialogDescription>
            )}
          </DialogHeader>

          <form onSubmit={handleSubmitReport} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="report-reason-select">Reason</Label>
              <Select value={reportReason} onValueChange={setReportReason}>
                <SelectTrigger
                  id="report-reason-select"
                  className="w-full h-9 text-sm bg-stone-50 dark:bg-[#101216]"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Spam or misleading">Spam or misleading</SelectItem>
                  <SelectItem value="Harassment or abusive behavior">
                    Harassment or abusive behavior
                  </SelectItem>
                  <SelectItem value="Plagiarism or copyright concern">
                    Plagiarism or copyright concern
                  </SelectItem>
                  <SelectItem value="Harmful or unsafe content">
                    Harmful or unsafe content
                  </SelectItem>
                  <SelectItem value="Off-topic or low quality">
                    Off-topic or low quality
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="report-details">Additional context (optional)</Label>
              <Textarea
                id="report-details"
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                rows={3}
                maxLength={1000}
                placeholder="Share specific details for moderators..."
                className="bg-stone-50 dark:bg-[#101216]"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setReportTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submittingReport}>
                {submittingReport ? 'Submitting...' : 'Submit Report'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <EditPostDialog
        post={editingPost}
        onClose={() => setEditingPost(null)}
        onUpdated={(updated) => {
          setPost(updated);
          setEditingPost(null);
          router.refresh();
        }}
      />

      {(post.type === 'job' || post.templateType === 'jobs') && (
        <JobApplicationDialog
          open={applicantsOpen}
          postId={post.id}
          jobTitle={post.templateData?.job?.jobTitle || post.title || 'Job Opening'}
          company={post.templateData?.job?.company}
          isAuthor={isAuthor}
          onClose={() => setApplicantsOpen(false)}
        />
      )}
    </>
  );
}
