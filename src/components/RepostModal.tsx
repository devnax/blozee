'use client';

import { Loader2, Repeat2, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import SafeImage from '@/components/SafeImage';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { VALIDATION_LIMITS } from '@/lib/constants';
import { stripHtmlToText } from '@/lib/sanitize';
import type { BlogPost } from '@/lib/types';

interface RepostModalProps {
  open: boolean;
  post: BlogPost | null;
  onClose: () => void;
  onSuccess: (result: {
    reposted: boolean;
    repostsCount: number;
    repostPostId?: number | null;
    repostPost?: BlogPost | null;
    rootPostId: number;
  }) => void;
}

export default function RepostModal({
  open,
  post,
  onClose,
  onSuccess,
}: RepostModalProps) {
  const { apiFetch } = useApp();
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setComment('');
      setError('');
    }
  }, [open, post?.id]);

  if (!post) return null;

  const target = post.repostedPost
    ? {
        id: post.repostedPost.id,
        authorName: post.repostedPost.authorName,
        authorPhoto: post.repostedPost.authorPhoto,
        title: post.repostedPost.title,
        excerpt: post.repostedPost.subtitle || post.repostedPost.excerpt,
        contentHtml: post.repostedPost.contentHtml || '',
        coverImage: post.repostedPost.coverImage,
        templateType: post.repostedPost.templateType,
        templateData: post.repostedPost.templateData,
        repostedByMe: post.repostedByMe,
      }
    : {
        id: post.id,
        authorName: post.authorName,
        authorPhoto: post.authorPhoto,
        title: post.title,
        excerpt: post.subtitle || post.excerpt,
        contentHtml: post.contentHtml || '',
        coverImage: post.coverImage,
        templateType: post.templateType,
        templateData: post.templateData,
        repostedByMe: post.repostedByMe,
      };

  const derivedPlainText = stripHtmlToText(target.contentHtml || '');
  const previewTitle =
    target.title?.trim() ||
    target.templateData?.job?.jobTitle ||
    target.templateData?.products?.[0]?.title ||
    target.templateData?.pollQuestion ||
    target.templateData?.quiz?.title ||
    '';
  const previewBody =
    target.excerpt?.trim() ||
    derivedPlainText ||
    target.templateData?.quoteText ||
    target.templateData?.courseOverview?.bodyText ||
    '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await apiFetch(`/api/posts/${target.id}/repost`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comment: comment.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        reposted?: boolean;
        repostsCount?: number;
        repostPostId?: number | null;
        repostPost?: BlogPost | null;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Unable to repost this post.');
        return;
      }
      onSuccess({
        reposted: Boolean(data.reposted),
        repostsCount: data.repostsCount ?? 0,
        repostPostId: data.repostPostId,
        repostPost: data.repostPost ?? null,
        rootPostId: target.id,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemove = async () => {
    setRemoving(true);
    setError('');
    try {
      const res = await apiFetch(`/api/posts/${target.id}/repost`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ remove: true }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        reposted?: boolean;
        repostsCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Unable to remove repost.');
        return;
      }
      onSuccess({
        reposted: false,
        repostsCount: data.repostsCount ?? 0,
        repostPostId: null,
        rootPostId: target.id,
      });
      onClose();
    } finally {
      setRemoving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="p-0 overflow-hidden sm:max-w-lg">
        <DialogHeader className="px-5 py-4 border-b border-stone-200/80 dark:border-stone-800">
          <DialogTitle className="flex items-center gap-2">
            <Repeat2 className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" />
            <span>Share to Your Feed</span>
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <Textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              maxLength={VALIDATION_LIMITS.REPOST_COMMENT_MAX}
              placeholder="Say something about this post (optional)..."
              className="rounded-xl bg-stone-50 dark:bg-[#101216] focus-visible:bg-white dark:focus-visible:bg-[#1e222d]"
            />
            <div className="mt-1 flex justify-end text-[11px] text-stone-400 tabular-nums">
              {comment.length}/{VALIDATION_LIMITS.REPOST_COMMENT_MAX}
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-[#101216] p-3.5 flex items-start gap-3">
            {target.coverImage && (
              <div className="w-16 h-16 rounded-lg overflow-hidden border border-stone-200/80 dark:border-stone-800 shrink-0">
                <SafeImage
                  src={target.coverImage}
                  alt={previewTitle || 'Post cover'}
                  fallbackLabel={previewTitle || target.authorName}
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-xs text-stone-500 dark:text-stone-400">
                <span className="font-semibold text-stone-800 dark:text-stone-200">
                  {target.authorName}
                </span>
              </p>
              {previewTitle && (
                <p className="text-sm font-semibold text-stone-950 dark:text-stone-50 line-clamp-2">
                  {previewTitle}
                </p>
              )}
              {previewBody && (
                <p className="text-xs sm:text-sm text-stone-700 dark:text-stone-300 line-clamp-3 leading-relaxed">
                  {previewBody}
                </p>
              )}
              {!previewTitle && !previewBody && (
                <p className="text-xs text-stone-500 dark:text-stone-400 italic">
                  {target.templateType ? `${target.templateType} post` : 'Post attachment'}
                </p>
              )}
            </div>
          </div>

          {error && (
            <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {target.repostedByMe ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={removing || submitting}
                onClick={() => void handleRemove()}
                className="border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                {removing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>Remove Repost</span>
              </Button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submitting || removing}>
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {target.repostedByMe ? 'Update Repost' : 'Repost to Feed'}
                </span>
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
