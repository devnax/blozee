'use client';

import {
  Bookmark,
  CalendarClock,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Flag,
  Heart,
  Loader2,
  Lock,
  MessageSquare,
  MoreHorizontal,
  Repeat2,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import AmbientMediaFrame from '@/components/AmbientMediaFrame';
import CommentSection from '@/components/CommentSection';
import JobApplicationDialog from '@/components/JobApplicationDialog';
import PostTemplateRenderer, {
  hasRenderableTemplateContent,
} from '@/components/PostTemplateRenderer';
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
  getPostPath,
  getUserProfilePath,
  normalizePostType,
  stripHtmlToText,
} from '@/lib/sanitize';
import { renderPostContentToHtml } from '@/lib/markdown';
import type { BlogPost, PollVoteSummary } from '@/lib/types';

function formatRelativeOrShortDate(iso: string) {
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  const diffHrs = Math.floor(diffMs / (1000 * 60 * 60));
  if (diffHrs < 1) return 'Just now';
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function AvatarBadge({
  name,
  photo,
  size = 'md',
}: {
  name: string;
  photo?: string;
  size?: 'xs' | 'sm' | 'md';
}) {
  const initials =
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'B';
  const dim =
    size === 'xs'
      ? 'w-6 h-6 text-[10px]'
      : size === 'sm'
        ? 'w-8 h-8 text-xs'
        : 'w-10 h-10 text-xs';

  if (photo) {
    return (
      <img
        src={photo}
        alt={name}
        referrerPolicy="no-referrer"
        className={`${dim} rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0`}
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

interface FeedPostCardProps {
  post: BlogPost;
  viewerId?: number | null;
  busyLike?: boolean;
  busySave?: boolean;
  busyFollow?: boolean;
  hideFollowButton?: boolean;
  editHref?: string;
  onEdit?: (post: BlogPost) => void;
  onDelete?: (post: BlogPost) => void;
  onReport?: (post: BlogPost) => void;
  onSelectTag?: (tag: string) => void;
  onToggleLike: (post: BlogPost) => void;
  onToggleSave: (post: BlogPost) => void;
  onOpenRepost: (post: BlogPost) => void;
  onToggleFollow: (authorId: number) => void;
  onPollVoted?: (targetPostId: number, nextSummary: PollVoteSummary) => void;
}

function stripHtmlToPlainCardText(html: string): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function highlightHashtagsInHtml(html: string): string {
  if (!html) return '';
  return html
    .split(/(<[^>]+>)/g)
    .map((segment) => {
      if (segment.startsWith('<')) return segment;
      return segment.replace(
        /(^|[\s(>])(#[a-zA-Z0-9_]{2,32})\b/g,
        '$1<strong class="font-bold text-stone-950 dark:text-white">$2</strong>'
      );
    })
    .join('');
}

function renderTextWithBoldHashtags(text: string) {
  const parts = text.split(/(#[a-zA-Z0-9_]{2,32})/g);
  return parts.map((part, idx) =>
    /^#[a-zA-Z0-9_]{2,32}$/.test(part) ? (
      <strong
        key={idx}
        className="font-bold text-stone-950 dark:text-white"
      >
        {part}
      </strong>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
}

export default function FeedPostCard({
  post,
  viewerId = null,
  busyLike = false,
  busySave = false,
  busyFollow = false,
  hideFollowButton = false,
  editHref,
  onEdit,
  onDelete,
  onReport,
  onSelectTag,
  onToggleLike,
  onToggleSave,
  onOpenRepost,
  onToggleFollow,
  onPollVoted,
}: FeedPostCardProps) {
  const isOwnPost = viewerId === post.authorId;
  const [applicantsOpen, setApplicantsOpen] = useState(false);
  const [expandedContent, setExpandedContent] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentsCount, setCommentsCount] = useState(post.commentsCount);

  useEffect(() => {
    setCommentsCount(post.commentsCount);
  }, [post.commentsCount]);

  const postUrl = getPostPath(post);

  const handleCopyLink = async () => {
    try {
      const fullUrl =
        typeof window !== 'undefined' ? `${window.location.origin}${postUrl}` : postUrl;
      await navigator.clipboard.writeText(fullUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1500);
    } catch {
      // Ignore clipboard restriction
    }
  };
  const embedded = post.repostedPost ?? null;
  const embeddedUrl = embedded
    ? getPostPath({
        id: embedded.id,
        slug: embedded.slug,
        type: embedded.type,
        templateType: embedded.templateType,
      })
    : postUrl;

  const postType = normalizePostType(post.type, post.templateType);

  const showOuterTemplate =
    !embedded &&
    hasRenderableTemplateContent(
      post.templateType,
      post.templateData,
      post.courseLessons,
      postType
    );
  const hasInlineMedia = (post.templateData?.media?.length ?? 0) > 0;
  const showOuterCover =
    !embedded &&
    Boolean(post.coverImage) &&
    !hasInlineMedia &&
    postType !== 'product' &&
    post.templateType !== 'carousel' &&
    post.templateType !== 'gallery';

  const isScheduledFuture =
    Boolean(post.scheduledAt) && Date.parse(post.scheduledAt!) > Date.now();

  const repostCommentary = embedded ? post.subtitle.trim() : '';

  return (
    <article className="rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] shadow-2xs overflow-hidden">
      {/* Header */}
      <div className="px-5 pt-4 pb-3 flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href={getUserProfilePath({
              id: post.authorId,
              username: post.authorUsername,
            })}
            aria-label={`View ${post.authorName}'s profile`}
            className="shrink-0"
          >
            <AvatarBadge name={post.authorName} photo={post.authorPhoto} />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <Link
                href={getUserProfilePath({
                  id: post.authorId,
                  username: post.authorUsername,
                })}
                className="text-sm font-semibold text-stone-950 dark:text-stone-50 hover:text-[#9a3412] dark:hover:text-[#ea8c55] hover:underline truncate transition-colors"
              >
                {post.authorName}
              </Link>
              {embedded ? (
                <span className="inline-flex items-center gap-1 text-xs text-stone-500 dark:text-stone-400">
                  <Repeat2 className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                  <span>reposted</span>
                </span>
              ) : (
                typeof post.authorFollowersCount === 'number' &&
                post.authorFollowersCount > 0 && (
                  <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                    · {post.authorFollowersCount.toLocaleString()} followers
                  </span>
                )
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              <span>{formatRelativeOrShortDate(post.publishedAt)}</span>
              {post.visibility === 'only_me' && (
                <span
                  title="Only visible to you"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-[11px] font-medium text-stone-600 dark:text-stone-300"
                >
                  <Lock className="w-3 h-3" />
                  <span>Only me</span>
                </span>
              )}
              {post.visibility === 'specific' && (
                <span
                  title="Visible to specific people"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-[11px] font-medium text-stone-600 dark:text-stone-300"
                >
                  <UserCheck className="w-3 h-3" />
                  <span>Specific</span>
                </span>
              )}
              {isScheduledFuture && post.scheduledAt && (
                <span
                  title={`Scheduled for ${new Date(post.scheduledAt).toLocaleString()}`}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100/80 dark:bg-amber-950/50 text-[11px] font-medium text-amber-800 dark:text-amber-300"
                >
                  <CalendarClock className="w-3 h-3" />
                  <span>
                    Scheduled{' '}
                    {new Date(post.scheduledAt).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </span>
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!hideFollowButton && !isOwnPost && !post.authorFollowedByMe && (
            <Button
              type="button"
              size="xs"
              variant="secondary"
              disabled={busyFollow}
              onClick={() => onToggleFollow(post.authorId)}
              className="h-7 px-2.5 rounded-full text-xs font-semibold gap-1 bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55] hover:bg-[#9a3412]/20 dark:hover:bg-[#ea8c55]/25"
            >
              {busyFollow ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <UserPlus className="w-3 h-3" />
              )}
              <span>Follow</span>
            </Button>
          )}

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
            <DropdownMenuContent align="end" className="w-48">
              {isOwnPost && onEdit ? (
                <DropdownMenuItem onClick={() => onEdit(post)}>
                  <Edit3 className="w-3.5 h-3.5 mr-2" />
                  <span>Edit</span>
                </DropdownMenuItem>
              ) : (
                isOwnPost &&
                editHref && (
                  <DropdownMenuItem asChild>
                    <Link href={editHref}>
                      <Edit3 className="w-3.5 h-3.5 mr-2" />
                      <span>Edit</span>
                    </Link>
                  </DropdownMenuItem>
                )
              )}
              {isOwnPost && postType === 'job' && (
                <DropdownMenuItem onClick={() => setApplicantsOpen(true)}>
                  <Users className="w-3.5 h-3.5 mr-2" />
                  <span>Applications</span>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem asChild>
                <Link href={postUrl}>
                  <ExternalLink className="w-3.5 h-3.5 mr-2" />
                  <span>View Post</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void handleCopyLink()}>
                {copiedLink ? (
                  <Check className="w-3.5 h-3.5 mr-2 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5 mr-2" />
                )}
                <span>{copiedLink ? 'Copied!' : 'Copy Link'}</span>
              </DropdownMenuItem>
              {!isOwnPost && (
                <>
                  <DropdownMenuItem onClick={() => onToggleSave(post)}>
                    <Bookmark className="w-3.5 h-3.5 mr-2" />
                    <span>{post.savedByMe ? 'Unsave Post' : 'Save Post'}</span>
                  </DropdownMenuItem>
                  {post.authorFollowedByMe && (
                    <DropdownMenuItem onClick={() => onToggleFollow(post.authorId)}>
                      <UserCheck className="w-3.5 h-3.5 mr-2" />
                      <span>Unfollow {post.authorName.split(' ')[0]}</span>
                    </DropdownMenuItem>
                  )}
                  {onReport && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => onReport(post)}
                        className="text-amber-700 dark:text-amber-400"
                      >
                        <Flag className="w-3.5 h-3.5 mr-2" />
                        <span>Report</span>
                      </DropdownMenuItem>
                    </>
                  )}
                </>
              )}
              {isOwnPost && onDelete && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => onDelete(post)}
                    className="text-red-600 dark:text-red-400 focus:text-red-600 dark:focus:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5 mr-2" />
                    <span>Delete</span>
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* FB-Style Repost Body + Embedded Original Post */}
      {embedded ? (
        <div className="px-5 pb-4 space-y-3">
          {repostCommentary && (
            <p className="text-sm text-stone-800 dark:text-stone-200 leading-relaxed whitespace-pre-wrap">
              {repostCommentary}
            </p>
          )}

          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-[#101216] overflow-hidden">
            <div className="p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                <Link
                  href={getUserProfilePath({
                    id: embedded.authorId,
                    username: embedded.authorUsername,
                  })}
                  className="inline-flex items-center gap-1.5 font-semibold text-stone-800 dark:text-stone-200 hover:text-[#9a3412] dark:hover:text-[#ea8c55]"
                >
                  <AvatarBadge
                    name={embedded.authorName}
                    photo={embedded.authorPhoto}
                    size="xs"
                  />
                  <span>{embedded.authorName}</span>
                </Link>
                <span aria-hidden="true">·</span>
                <span>{formatRelativeOrShortDate(embedded.publishedAt)}</span>
              </div>

              {(() => {
                const embType = normalizePostType(embedded.type, embedded.templateType);
                const isEmbeddedTitled =
                  embType === 'article' ||
                  embType === 'course' ||
                  embType === 'job' ||
                  embedded.templateType === 'article' ||
                  embedded.templateType === 'course' ||
                  embedded.templateType === 'jobs';
                const embTitle = embedded.title.trim();
                const rawSummary = (embedded.subtitle || embedded.excerpt || '').trim();
                const plainContent = embedded.contentHtml
                  ? stripHtmlToText(embedded.contentHtml).trim()
                  : '';

                if (!isEmbeddedTitled) {
                  const embBody =
                    plainContent ||
                    (embedded.excerpt || embedded.subtitle || embTitle).trim() ||
                    embTitle;
                  return (
                    <>
                      {embTitle && (
                        <Link href={embeddedUrl} className="group block">
                          <h3 className="font-display text-base font-semibold text-stone-950 dark:text-stone-50 leading-snug group-hover:text-[#9a3412] dark:group-hover:text-[#ea8c55] transition-colors">
                            {embTitle}
                          </h3>
                        </Link>
                      )}
                      {embBody && (
                        <Link href={embeddedUrl} className="block group">
                          <p className="text-sm font-normal text-stone-800 dark:text-stone-200 leading-relaxed whitespace-pre-line line-clamp-5 group-hover:text-stone-950 dark:group-hover:text-white transition-colors">
                            {embBody}
                          </p>
                        </Link>
                      )}
                    </>
                  );
                }

                const summary =
                  embTitle && rawSummary.toLowerCase() === embTitle.toLowerCase()
                    ? ''
                    : embTitle && rawSummary.startsWith(embTitle)
                      ? rawSummary.slice(embTitle.length).replace(/^[\s.:—-]+/, '')
                      : rawSummary || plainContent;

                return (
                  <>
                    {embTitle && (
                      <Link href={embeddedUrl} className="group block">
                        <h3 className="font-display text-lg font-semibold text-stone-950 dark:text-stone-50 leading-snug group-hover:text-[#9a3412] dark:group-hover:text-[#ea8c55] transition-colors">
                          {embTitle}
                        </h3>
                      </Link>
                    )}
                    {summary && (
                      <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed line-clamp-3">
                        {summary}
                      </p>
                    )}
                  </>
                );
              })()}
            </div>

            {hasRenderableTemplateContent(
              embedded.templateType,
              embedded.templateData,
              embedded.courseLessons,
              normalizePostType(embedded.type, embedded.templateType)
            ) ? (
              <div className="px-4 pb-4">
                <PostTemplateRenderer
                  postId={embedded.id}
                  postSlug={embedded.slug}
                  postType={normalizePostType(embedded.type, embedded.templateType)}
                  templateType={embedded.templateType}
                  templateData={embedded.templateData}
                  courseLessons={embedded.courseLessons}
                  pollResults={embedded.pollResults ?? null}
                  compact
                  onPollVoted={(nextSummary) => onPollVoted?.(embedded.id, nextSummary)}
                />
              </div>
            ) : embedded.coverImage ? (
              <Link
                href={embeddedUrl}
                className="block aspect-[16/9] border-t border-stone-200/80 dark:border-stone-800 overflow-hidden group"
              >
                <SafeImage
                  src={embedded.coverImage}
                  alt={embedded.title}
                  fallbackLabel={embedded.title}
                  className="w-full h-full object-cover group-hover:scale-[1.015] transition-transform duration-300"
                />
              </Link>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          {/* Standard Post Text / Titled Card Header & Tags */}
          {(() => {
            const isJobTemplatePost = postType === 'job' && showOuterTemplate;
            const isTitledPost =
              postType === 'article' || postType === 'course';
            const trimmedTitle = isJobTemplatePost ? '' : post.title.trim();
            const rawSummary = isJobTemplatePost
              ? ''
              : (post.subtitle || post.excerpt || '').trim();
            const summary =
              trimmedTitle && rawSummary.toLowerCase() === trimmedTitle.toLowerCase()
                ? ''
                : trimmedTitle && rawSummary.startsWith(trimmedTitle)
                  ? rawSummary.slice(trimmedTitle.length).replace(/^[\s.:—-]+/, '')
                  : rawSummary;
            const renderedHtml = renderPostContentToHtml(
              post.contentHtml || post.content || '',
              post.contentType
            );
            const hasRichHtml =
              !isTitledPost &&
              Boolean(
                renderedHtml &&
                  /<(h[1-6]|ul|ol|li|pre|code|blockquote|strong|em|b|i|a|hr|table)\b/i.test(
                    renderedHtml
                  )
              );
            const normalBodyText =
              isTitledPost || isJobTemplatePost
                ? ''
                : (
                    post.excerpt ||
                    post.subtitle ||
                    trimmedTitle ||
                    stripHtmlToPlainCardText(renderedHtml)
                  ).trim();
            const visibleBodySource = isTitledPost
              ? `${trimmedTitle} ${summary}`
              : hasRichHtml
                ? renderedHtml
                : normalBodyText;
            const extraTags = (post.tags ?? []).filter(
              (tag) =>
                !new RegExp(`#${tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(
                  visibleBodySource
                )
            );
            const hasMetaChips =
              extraTags.length > 0 || (post.mentions?.length ?? 0) > 0;

            if (isTitledPost && !trimmedTitle && !summary && !hasMetaChips) {
              return null;
            }
            if (!isTitledPost && !hasRichHtml && !normalBodyText && !hasMetaChips) {
              return null;
            }

            return (
              <div className="px-5 pb-3">
                {isTitledPost ? (
                  <>
                    {trimmedTitle && (
                      <Link href={postUrl} className="group block">
                        <h3 className="font-display text-xl sm:text-[22px] font-semibold text-stone-950 dark:text-stone-50 leading-snug group-hover:text-[#9a3412] dark:group-hover:text-[#ea8c55] transition-colors">
                          {trimmedTitle}
                        </h3>
                      </Link>
                    )}
                    {summary && (
                      <p
                        className={`${
                          trimmedTitle ? 'mt-1.5' : ''
                        } text-sm text-stone-600 dark:text-stone-300 leading-relaxed line-clamp-3`}
                      >
                        {summary}
                      </p>
                    )}
                  </>
                ) : hasRichHtml ? (
                  <div className="space-y-1.5">
                    <div
                      className={`editorial-prose editorial-prose-compact ${
                        expandedContent ? '' : 'max-h-72 overflow-hidden'
                      }`}
                      dangerouslySetInnerHTML={{
                        __html: highlightHashtagsInHtml(renderedHtml),
                      }}
                    />
                    {(stripHtmlToPlainCardText(renderedHtml).length > 260 ||
                      renderedHtml.length > 420) && (
                      <button
                        type="button"
                        onClick={() => setExpandedContent((prev) => !prev)}
                        className="inline-block text-xs font-semibold text-[#9a3412] dark:text-[#ea8c55] hover:underline"
                      >
                        {expandedContent ? 'Show less' : 'Read more'}
                      </button>
                    )}
                  </div>
                ) : (
                  normalBodyText && (
                    <div className="space-y-1.5">
                      <p
                        className={`text-[15px] font-normal text-stone-800 dark:text-stone-200 leading-relaxed whitespace-pre-wrap ${
                          expandedContent ? '' : 'line-clamp-4'
                        }`}
                      >
                        {renderTextWithBoldHashtags(normalBodyText)}
                      </p>
                      {(normalBodyText.length > 220 ||
                        normalBodyText.split('\n').length > 4) && (
                        <button
                          type="button"
                          onClick={() => setExpandedContent((prev) => !prev)}
                          className="inline-block text-xs font-semibold text-[#9a3412] dark:text-[#ea8c55] hover:underline"
                        >
                          {expandedContent ? 'Show less' : 'Read more'}
                        </button>
                      )}
                    </div>
                  )
                )}
                {hasMetaChips && (
                  <div
                    className={`${
                      (isTitledPost ? trimmedTitle || summary : normalBodyText)
                        ? 'mt-2.5'
                        : ''
                    } flex flex-wrap items-center gap-2.5 text-xs font-bold text-stone-950 dark:text-white`}
                  >
                    {extraTags.map((tag) =>
                      onSelectTag ? (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => onSelectTag(tag)}
                          className="hover:text-[#9a3412] dark:hover:text-[#ea8c55] hover:underline"
                        >
                          #{tag}
                        </button>
                      ) : (
                        <Link
                          key={tag}
                          href={`/?tag=${encodeURIComponent(tag)}`}
                          className="hover:text-[#9a3412] dark:hover:text-[#ea8c55] hover:underline"
                        >
                          #{tag}
                        </Link>
                      )
                    )}
                    {(post.mentions ?? []).map((handle) => (
                      <Link
                        key={`mention-${handle}`}
                        href={`/u/${encodeURIComponent(handle)}`}
                        className="text-[#9a3412] dark:text-[#ea8c55] hover:underline"
                      >
                        @{handle}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {showOuterTemplate && (
            <PostTemplateRenderer
              postId={post.id}
              postSlug={post.slug}
              postType={postType}
              templateType={post.templateType}
              templateData={post.templateData}
              courseLessons={post.courseLessons}
              pollResults={post.pollResults ?? null}
              isAuthor={isOwnPost}
              jobAppliedByMe={post.jobAppliedByMe}
              enrolledByMe={post.enrolledByMe}
              enrollmentsCount={post.enrollmentsCount}
              onPollVoted={(nextSummary) => onPollVoted?.(post.id, nextSummary)}
            />
          )}

          {showOuterCover && (
            <Link href={postUrl} className="block group">
              <AmbientMediaFrame
                kind="image"
                src={post.coverImage}
                alt={post.title || 'Post cover'}
                fallbackLabel={post.title}
                fullWidthOnMobile
                className="sm:rounded-none sm:border-x-0"
              />
            </Link>
          )}
        </>
      )}

      {/* Action Bar: Icons and counts only */}
      <div className="px-2 sm:px-3 py-1.5 border-t border-stone-200/80 dark:border-stone-800 flex items-center justify-between gap-1">
        <button
          type="button"
          disabled={busyLike}
          onClick={() => onToggleLike(post)}
          aria-label={post.likedByMe ? 'Unlike post' : 'Like post'}
          title={post.likedByMe ? 'Unlike' : 'Like'}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium tabular-nums transition-colors disabled:opacity-75 ${
            post.likedByMe
              ? 'text-[#9a3412] dark:text-[#ea8c55] bg-[#9a3412]/10 dark:bg-[#ea8c55]/15'
              : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
          }`}
        >
          {busyLike ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Heart className={`w-4 h-4 ${post.likedByMe ? 'fill-current' : ''}`} />
          )}
          <span>{post.likesCount.toLocaleString()}</span>
        </button>

        <button
          type="button"
          onClick={() => setCommentsOpen((open) => !open)}
          aria-expanded={commentsOpen}
          aria-label="Comments"
          title="Comments"
          className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium tabular-nums transition-colors ${
            commentsOpen
              ? 'text-[#9a3412] dark:text-[#ea8c55] bg-[#9a3412]/10 dark:bg-[#ea8c55]/15'
              : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
          }`}
        >
          <MessageSquare className="w-4 h-4" />
          <span>{commentsCount.toLocaleString()}</span>
        </button>

        {viewerId !== post.authorId &&
          (!embedded || viewerId !== embedded.authorId) && (
            <button
              type="button"
              onClick={() => onOpenRepost(post)}
              aria-label={post.repostedByMe ? 'Manage repost' : 'Repost to feed'}
              title={post.repostedByMe ? 'Manage or remove repost' : 'Share to your feed'}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium tabular-nums transition-colors ${
                post.repostedByMe
                  ? 'text-[#9a3412] dark:text-[#ea8c55] bg-[#9a3412]/10 dark:bg-[#ea8c55]/15'
                  : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
            >
              <Repeat2 className="w-4 h-4" />
              <span>{post.repostsCount.toLocaleString()}</span>
            </button>
          )}

        <button
          type="button"
          disabled={busySave}
          onClick={() => onToggleSave(post)}
          aria-label={post.savedByMe ? 'Remove from saved' : 'Save post'}
          title={post.savedByMe ? 'Saved' : 'Save'}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium transition-colors disabled:opacity-75 ${
            post.savedByMe
              ? 'text-[#9a3412] dark:text-[#ea8c55] bg-[#9a3412]/10 dark:bg-[#ea8c55]/15'
              : 'text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
          }`}
        >
          {busySave ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Bookmark className={`w-4 h-4 ${post.savedByMe ? 'fill-current' : ''}`} />
          )}
        </button>

        <div className="flex-1 flex items-center justify-center">
          <SharePostMenu
            postId={embedded ? embedded.id : post.id}
            postSlug={embedded ? embedded.slug : post.slug}
            postType={embedded ? embedded.type : post.type}
            templateType={embedded ? embedded.templateType : post.templateType}
            title={(embedded ? embedded.title : post.title) || 'Post'}
            compact
            iconOnly
          />
        </div>
      </div>

      {commentsOpen && (
        <CommentSection
          postId={post.id}
          postAuthorId={post.authorId}
          compact
          onCountChange={(nextCount) => setCommentsCount(nextCount)}
        />
      )}

      {postType === 'job' && (
        <JobApplicationDialog
          open={applicantsOpen}
          postId={post.id}
          jobTitle={post.templateData?.job?.jobTitle || post.title || 'Job Opening'}
          company={post.templateData?.job?.company}
          isAuthor={isOwnPost}
          onClose={() => setApplicantsOpen(false)}
        />
      )}
    </article>
  );
}
