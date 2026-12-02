'use client';

import {
  CornerDownRight,
  ImagePlus,
  Loader2,
  Send,
  Smile,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { VALIDATION_LIMITS } from '@/lib/constants';
import { formatRelativeTime, getUserProfilePath, uploadImageToR2 } from '@/lib/sanitize';
import type { PostComment } from '@/lib/types';

const EMOJI_CHOICES = [
  '😀', '😂', '🥹', '😍', '🤩', '🥳', '😎', '🤔',
  '🙌', '👏', '🔥', '❤️', '💯', '🚀', '✨', '🎉',
  '👍', '👎', '🙏', '💪', '🤝', '💡', '⚡', '🎯',
  '😢', '😮', '🤯', '🫡', '🫶', '☕', '💻', '📚',
];

const CURATED_GIFS = [
  { label: 'Applause', url: 'https://media.giphy.com/media/l3q2XhfQ8oCkm1Ts4/giphy.gif' },
  { label: 'Mind Blown', url: 'https://media.giphy.com/media/xT0xeJpnrWC4XWblEk/giphy.gif' },
  { label: 'Celebration', url: 'https://media.giphy.com/media/g9582DNuQppxC/giphy.gif' },
  { label: 'Agree 100%', url: 'https://media.giphy.com/media/3o7abKhOpu0NwenH3O/giphy.gif' },
  { label: 'Fire', url: 'https://media.giphy.com/media/3o7TKr3nzbh5WgCFxe/giphy.gif' },
  { label: 'Heart Eyes', url: 'https://media.giphy.com/media/26FLdmIp6wJr91JAI/giphy.gif' },
];

interface CommentSectionProps {
  postId: number;
  postAuthorId?: number;
  compact?: boolean;
  darkSurface?: boolean;
  onCountChange?: (count: number) => void;
}

export default function CommentSection({
  postId,
  postAuthorId,
  compact = false,
  darkSurface = false,
  onCountChange,
}: CommentSectionProps) {
  const { user, apiFetch, resolveMediaUrl } = useApp();

  const [comments, setComments] = useState<PostComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState('');

  const [body, setBody] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'gif' | ''>('');
  const [replyTo, setReplyTo] = useState<PostComment | null>(null);

  const [emojiOpen, setEmojiOpen] = useState(false);
  const [gifOpen, setGifOpen] = useState(false);
  const [customGifUrl, setCustomGifUrl] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const onCountChangeRef = useRef(onCountChange);

  useEffect(() => {
    onCountChangeRef.current = onCountChange;
  }, [onCountChange]);

  const fetchComments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/posts/${postId}/comments`);
      if (res.ok) {
        const data = (await res.json()) as { comments?: PostComment[] };
        const list = data.comments ?? [];
        setComments(list);
        onCountChangeRef.current?.(list.length);
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch, postId]);

  useEffect(() => {
    void fetchComments();
  }, [fetchComments]);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadingMedia(true);
    setError('');
    try {
      const uploadedUrl = await uploadImageToR2(file, 'inline', apiFetch);
      setMediaUrl(uploadedUrl);
      setMediaType(file.type === 'image/gif' ? 'gif' : 'image');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload image.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handlePickGif = (url: string) => {
    const clean = url.trim();
    if (!clean) return;
    setMediaUrl(clean);
    setMediaType('gif');
    setGifOpen(false);
    setCustomGifUrl('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!body.trim() && !mediaUrl) return;

    setSubmitting(true);
    setError('');
    try {
      const res = await apiFetch(`/api/posts/${postId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body: body.trim(),
          parentId: replyTo ? replyTo.id : null,
          mediaUrl,
          mediaType,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        comment?: PostComment;
        error?: string;
      };
      if (!res.ok || !data.comment) {
        setError(data.error || 'Unable to post comment.');
        return;
      }

      const nextList = [...comments, data.comment];
      setComments(nextList);
      onCountChange?.(nextList.length);
      setBody('');
      setMediaUrl('');
      setMediaType('');
      setReplyTo(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (commentId: number) => {
    setDeletingId(commentId);
    try {
      const res = await apiFetch(
        `/api/posts/${postId}/comments?commentId=${commentId}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        const idsToRemove = new Set<number>([commentId]);
        let added = true;
        while (added) {
          added = false;
          for (const c of comments) {
            if (c.parentId && idsToRemove.has(c.parentId) && !idsToRemove.has(c.id)) {
              idsToRemove.add(c.id);
              added = true;
            }
          }
        }
        const nextList = comments.filter((c) => !idsToRemove.has(c.id));
        setComments(nextList);
        onCountChange?.(nextList.length);
      }
    } finally {
      setDeletingId(null);
    }
  };

  const topLevel = comments.filter((c) => !c.parentId);
  const repliesByParent = new Map<number, PostComment[]>();
  for (const c of comments) {
    if (c.parentId) {
      const arr = repliesByParent.get(c.parentId) ?? [];
      arr.push(c);
      repliesByParent.set(c.parentId, arr);
    }
  }

  const surfaceText = darkSurface ? 'text-stone-100' : 'text-stone-900 dark:text-stone-100';
  const mutedText = darkSurface ? 'text-stone-400' : 'text-stone-500 dark:text-stone-400';

  const renderCommentItem = (c: PostComment, isReply = false) => {
    const canDelete = user && (user.id === c.authorId || user.id === postAuthorId);
    const initials =
      c.authorName
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() || '')
        .join('') || 'B';

    return (
      <div key={c.id} className={isReply ? 'ml-7 sm:ml-9 mt-2.5' : ''}>
        <div className="flex items-start gap-2.5">
          <Link
            href={getUserProfilePath({ id: c.authorId, username: c.authorUsername })}
            className="shrink-0 mt-0.5"
          >
            {c.authorPhoto ? (
              <img
                src={resolveMediaUrl(c.authorPhoto)}
                alt={c.authorName}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-full object-cover border border-stone-200 dark:border-stone-700"
              />
            ) : (
              <span className="w-7 h-7 rounded-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-[10px] font-bold inline-flex items-center justify-center">
                {initials}
              </span>
            )}
          </Link>

          <div className="min-w-0 flex-1">
            <div
              className={`rounded-2xl px-3.5 py-2 inline-block max-w-full ${
                darkSurface
                  ? 'bg-white/10'
                  : 'bg-stone-100/90 dark:bg-stone-800/75'
              }`}
            >
              <div className="flex items-center gap-2 flex-wrap">
                <Link
                  href={getUserProfilePath({
                    id: c.authorId,
                    username: c.authorUsername,
                  })}
                  className={`text-xs font-semibold hover:underline ${surfaceText}`}
                >
                  {c.authorName}
                </Link>
                <span className={`text-[11px] tabular-nums ${mutedText}`}>
                  {formatRelativeTime(c.createdAt)}
                </span>
              </div>

              {c.body && (
                <p
                  className={`text-sm mt-0.5 whitespace-pre-wrap break-words leading-snug ${surfaceText}`}
                >
                  {c.body}
                </p>
              )}

              {c.mediaUrl && (
                <div className="mt-2 rounded-lg overflow-hidden border border-stone-200/70 dark:border-stone-700 max-w-xs">
                  <img
                    src={
                      c.mediaUrl.startsWith('http')
                        ? c.mediaUrl
                        : resolveMediaUrl(c.mediaUrl)
                    }
                    alt={c.mediaType === 'gif' ? 'Comment GIF' : 'Comment image'}
                    referrerPolicy="no-referrer"
                    className="max-h-56 w-auto object-contain bg-black/5"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 mt-1 px-1">
              {user && !isReply && (
                <button
                  type="button"
                  onClick={() => {
                    setReplyTo(c);
                    inputRef.current?.focus();
                  }}
                  className={`text-[11px] font-semibold hover:text-[#9a3412] dark:hover:text-[#ea8c55] ${mutedText}`}
                >
                  Reply
                </button>
              )}
              {canDelete && (
                <button
                  type="button"
                  disabled={deletingId === c.id}
                  onClick={() => void handleDelete(c.id)}
                  className="text-[11px] font-medium text-stone-400 hover:text-red-500 inline-flex items-center gap-1"
                >
                  {deletingId === c.id ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Trash2 className="w-3 h-3" />
                  )}
                  <span>Delete</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {(repliesByParent.get(c.id) ?? []).map((reply) => renderCommentItem(reply, true))}
      </div>
    );
  };

  return (
    <div
      className={`${
        compact
          ? 'px-4 sm:px-5 py-3.5 border-t border-stone-200/80 dark:border-stone-800 bg-stone-50/50 dark:bg-[#11131a]/60'
          : ''
      } space-y-3.5`}
    >
      {/* Input Composer Box (directly below post card bar) */}
      {user ? (
        <form onSubmit={handleSubmit} className="space-y-2">
          {replyTo && (
            <div className="flex items-center justify-between text-xs px-3 py-1.5 rounded-lg bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]">
              <span className="inline-flex items-center gap-1.5 font-medium truncate">
                <CornerDownRight className="w-3.5 h-3.5 shrink-0" />
                Replying to {replyTo.authorName}
              </span>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                aria-label="Cancel reply"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div
            className={`rounded-2xl border p-2.5 space-y-2 ${
              darkSurface
                ? 'border-white/15 bg-white/5'
                : 'border-stone-200 dark:border-stone-700/80 bg-white dark:bg-[#161922]'
            }`}
          >
            <textarea
              ref={inputRef}
              rows={2}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (body.trim() || mediaUrl) {
                    void handleSubmit(e);
                  }
                }
              }}
              maxLength={VALIDATION_LIMITS.COMMENT_BODY_MAX}
              placeholder={
                replyTo
                  ? `Reply to ${replyTo.authorName}...`
                  : 'Write a comment, add emoji, image, or GIF...'
              }
              className={`w-full resize-none bg-transparent text-sm focus:outline-none placeholder:text-stone-400 ${surfaceText}`}
            />

            {mediaUrl && (
              <div className="relative inline-block rounded-lg overflow-hidden border border-stone-200 dark:border-stone-700">
                <img
                  src={mediaUrl.startsWith('http') ? mediaUrl : resolveMediaUrl(mediaUrl)}
                  alt="Attached media"
                  referrerPolicy="no-referrer"
                  className="max-h-36 object-contain"
                />
                <button
                  type="button"
                  onClick={() => {
                    setMediaUrl('');
                    setMediaType('');
                  }}
                  aria-label="Remove attachment"
                  className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/70 text-white inline-flex items-center justify-center hover:bg-black"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-stone-100 dark:border-stone-800/80">
              <div className="flex items-center gap-1">
                {/* Emoji Picker */}
                <Popover open={emojiOpen} onOpenChange={setEmojiOpen}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      title="Insert emoji"
                      aria-label="Insert emoji"
                      className={`w-8 h-8 rounded-full inline-flex items-center justify-center transition-colors ${
                        darkSurface
                          ? 'hover:bg-white/10 text-stone-300'
                          : 'hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500 dark:text-stone-400'
                      }`}
                    >
                      <Smile className="w-4 h-4" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-64 p-2.5" align="start">
                    <div className="grid grid-cols-8 gap-1">
                      {EMOJI_CHOICES.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => {
                            setBody((prev) => prev + em);
                            setEmojiOpen(false);
                            inputRef.current?.focus();
                          }}
                          className="h-8 rounded-md hover:bg-stone-100 dark:hover:bg-stone-800 text-lg flex items-center justify-center"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  </PopoverContent>
                </Popover>

                {/* Image Upload */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImagePick}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingMedia}
                  onClick={() => fileInputRef.current?.click()}
                  title="Attach image"
                  aria-label="Attach image"
                  className={`w-8 h-8 rounded-full inline-flex items-center justify-center transition-colors ${
                    darkSurface
                      ? 'hover:bg-white/10 text-stone-300'
                      : 'hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500 dark:text-stone-400'
                  }`}
                >
                  {uploadingMedia ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ImagePlus className="w-4 h-4" />
                  )}
                </button>

                {/* GIF Picker */}
                <Popover open={gifOpen} onOpenChange={setGifOpen}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      title="Attach GIF"
                      aria-label="Attach GIF"
                      className={`h-8 px-2 rounded-full inline-flex items-center gap-1 text-[11px] font-bold transition-colors ${
                        darkSurface
                          ? 'hover:bg-white/10 text-stone-300'
                          : 'hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-300'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>GIF</span>
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-72 p-3 space-y-2.5" align="start">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                      Quick Reaction GIFs
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {CURATED_GIFS.map((g) => (
                        <button
                          key={g.url}
                          type="button"
                          onClick={() => handlePickGif(g.url)}
                          className="rounded-lg overflow-hidden border border-stone-200 dark:border-stone-700 hover:border-[#9a3412] aspect-square bg-stone-100 dark:bg-stone-900"
                          title={g.label}
                        >
                          <img
                            src={g.url}
                            alt={g.label}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5 pt-1 border-t border-stone-100 dark:border-stone-800">
                      <input
                        type="url"
                        value={customGifUrl}
                        onChange={(e) => setCustomGifUrl(e.target.value)}
                        placeholder="Or paste GIF URL..."
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-transparent focus:outline-none focus:border-[#9a3412]"
                      />
                      <Button
                        type="button"
                        size="xs"
                        disabled={!customGifUrl.trim()}
                        onClick={() => handlePickGif(customGifUrl)}
                      >
                        Add
                      </Button>
                    </div>
                  </PopoverContent>
                </Popover>
              </div>

              <Button
                type="submit"
                size="xs"
                disabled={submitting || uploadingMedia || (!body.trim() && !mediaUrl)}
                className="gap-1.5 rounded-full px-3"
              >
                {submitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>Comment</span>
              </Button>
            </div>
          </div>

          {error && <p className="text-xs text-red-500">{error}</p>}
        </form>
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 dark:border-stone-800 px-3.5 py-2.5 text-xs">
          <span className={mutedText}>Sign in to comment with text, images, GIFs, and emoji.</span>
          <Link
            href="/auth?mode=login"
            className="font-semibold text-[#9a3412] dark:text-[#ea8c55] hover:underline shrink-0"
          >
            Sign in
          </Link>
        </div>
      )}

      {/* All Comments List */}
      {loading ? (
        <div className={`py-4 text-center text-xs ${mutedText}`}>
          <Loader2 className="w-4 h-4 animate-spin inline mr-1.5" />
          Loading comments...
        </div>
      ) : topLevel.length === 0 ? (
        <p className={`py-2 text-xs text-center ${mutedText}`}>
          No comments yet. Start the conversation above.
        </p>
      ) : (
        <div className="space-y-3 pt-1">
          {topLevel.map((comment) => renderCommentItem(comment))}
        </div>
      )}
    </div>
  );
}
