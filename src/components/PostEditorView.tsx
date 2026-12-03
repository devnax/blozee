'use client';

import { ChevronDown, ChevronUp, ImagePlus, Plus, Trash2, Upload } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { useApp } from './AppProviders';
import MarkdownEditor from './MarkdownEditor';
import SafeImage from './SafeImage';
import { VALIDATION_LIMITS } from '@/lib/constants';
import {
  htmlToMarkdown,
  looksLikeHtmlContent,
  markdownToHtml,
} from '@/lib/markdown';
import { uploadImageToR2 } from '@/lib/sanitize';
import type { BlogPost } from '@/lib/types';

interface PostEditorViewProps {
  existingPost?: BlogPost;
}

export default function PostEditorView({ existingPost }: PostEditorViewProps) {
  const router = useRouter();
  const { user, authLoading, apiFetch, refreshUser } = useApp();
  const coverInputRef = useRef<HTMLInputElement>(null);

  const [subtitle, setSubtitle] = useState(existingPost?.subtitle || '');
  const [coverImage, setCoverImage] = useState(existingPost?.coverImage || '');
  const [showBannerSection, setShowBannerSection] = useState(
    Boolean(existingPost?.coverImage)
  );
  const [markdown, setMarkdown] = useState(() => {
    const rawStored = existingPost?.content || '';
    if (rawStored.trim() && !looksLikeHtmlContent(rawStored)) {
      return rawStored;
    }
    if (!existingPost?.contentHtml) return '';
    const md = htmlToMarkdown(existingPost.contentHtml);
    if (existingPost.title && !md.trimStart().startsWith('#')) {
      return `# ${existingPost.title}\n\n${md}`;
    }
    return md;
  });

  const [tags, setTags] = useState<string[]>(existingPost?.tags || []);
  const [tagInput, setTagInput] = useState('');
  const [showTagAdder, setShowTagAdder] = useState(
    Boolean(existingPost?.tags && existingPost.tags.length > 0)
  );
  const [coverUrlInput, setCoverUrlInput] = useState('');
  const [showCoverUrlBox, setShowCoverUrlBox] = useState(false);

  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [error, setError] = useState('');
  const [verifyNotice, setVerifyNotice] = useState('');

  if (authLoading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-14">
        <div className="h-10 w-64 bg-stone-200 dark:bg-stone-800 rounded-lg animate-pulse mb-6" />
        <div className="h-96 bg-stone-200/70 dark:bg-stone-800/60 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-20 text-center">
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] p-10">
          <h1 className="text-3xl font-semibold text-stone-900 dark:text-stone-100 mb-3">
            Sign in to submit on blozee
          </h1>
          <p className="text-stone-600 dark:text-stone-400 mb-8">
            Create an account or sign in with Google or email to write essays in
            Markdown, manage drafts, and track reader analytics.
          </p>
          <Link
            href="/auth?mode=login"
            className="inline-flex items-center justify-center px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
          >
            Sign In or Create Account
          </Link>
        </div>
      </div>
    );
  }

  const handleCoverUpload = async (file: File) => {
    setError('');
    setUploadingCover(true);
    try {
      const uploadedUrl = await uploadImageToR2(file, 'covers', apiFetch, {
        maxWidth: 1600,
      });
      setCoverImage(uploadedUrl);
      setShowBannerSection(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload banner image.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleAddTag = () => {
    const clean = tagInput
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, VALIDATION_LIMITS.TAG_MAX_LENGTH);

    if (!clean) return;
    if (tags.includes(clean)) {
      setTagInput('');
      return;
    }
    if (tags.length >= VALIDATION_LIMITS.TAG_MAX_COUNT) {
      setError(`You can attach up to ${VALIDATION_LIMITS.TAG_MAX_COUNT} tags.`);
      return;
    }
    setTags([...tags, clean]);
    setTagInput('');
    setError('');
  };

  const handleQuickVerify = async () => {
    setError('');
    setVerifyNotice('');
    try {
      const res = await apiFetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'resend' }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        emailSent?: boolean;
        verificationToken?: string;
        alreadyVerified?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Unable to verify email.');
        return;
      }
      if (data.alreadyVerified) {
        await refreshUser();
        setVerifyNotice('Email verified! You can now publish.');
        return;
      }
      if (data.emailSent) {
        setVerifyNotice(
          `Verification email sent to ${user.email}. Check your inbox to confirm.`
        );
        return;
      }
      if (data.verificationToken) {
        const confirmRes = await apiFetch('/api/auth/verify-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: data.verificationToken }),
        });
        if (confirmRes.ok) {
          await refreshUser();
          setVerifyNotice('Email verified! You can now publish.');
        }
      }
    } catch {
      setError('Unable to verify email.');
    }
  };

  const handleSave = async (targetStatus: 'draft' | 'published') => {
    setError('');
    const renderedHtml = markdownToHtml(markdown);
    if (!renderedHtml || renderedHtml.replace(/<[^>]+>/g, '').trim().length < 5) {
      setError('Please write some README / Markdown content before saving.');
      return;
    }

    setSaving(true);
    try {
      const endpoint = existingPost
        ? `/api/posts/${existingPost.id}`
        : '/api/posts';
      const method = existingPost ? 'PATCH' : 'POST';

      const res = await apiFetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subtitle: subtitle.trim(),
          contentType: 'markdown',
          content: markdown,
          contentHtml: renderedHtml,
          coverImage: coverImage.trim(),
          tags,
          status: targetStatus,
          ...(existingPost ? {} : { type: 'article', templateType: 'article' }),
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        post?: { id: number; slug?: string };
        error?: string;
      };
      if (!res.ok || !data.post) {
        setError(data.error || 'Unable to save essay.');
        return;
      }

      router.push(
        targetStatus === 'published'
          ? `/article/${data.post.slug || data.post.id}`
          : '/profile'
      );
      router.refresh();
    } catch {
      setError('Network error while saving essay.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-stone-200 dark:border-stone-800 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-stone-950 dark:text-stone-50">
            {existingPost ? 'Edit Essay' : 'Submit Essay'}
          </h1>
          <p className="text-sm text-stone-500 dark:text-stone-400 mt-1">
            Write in Markdown with instant editorial preview
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={saving || !user.emailVerified}
            onClick={() => void handleSave('draft')}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#161922] text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            Save Draft
          </button>
          <button
            type="button"
            disabled={saving || !user.emailVerified}
            onClick={() => void handleSave('published')}
            className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {saving ? 'Saving...' : 'Publish Essay'}
          </button>
        </div>
      </div>

      {!user.emailVerified && (
        <div className="mb-6 p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-amber-900 dark:text-amber-200">
            Verify your email address ({user.email}) before publishing essays.
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void handleQuickVerify()}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-md bg-amber-900 text-white dark:bg-amber-400 dark:text-stone-950"
            >
              Verify Email Now
            </button>
            <Link
              href="/settings"
              className="text-xs font-medium underline text-amber-900 dark:text-amber-200"
            >
              Go to Settings
            </Link>
          </div>
        </div>
      )}

      {verifyNotice && (
        <div className="mb-6 p-3.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-sm text-emerald-900 dark:text-emerald-200">
          {verifyNotice}
        </div>
      )}

      {error && (
        <div className="mb-6 p-3.5 rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-sm text-red-800 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Optional Summary Deck */}
      <div className="mb-6 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] p-5">
        <label
          htmlFor="essay-subtitle"
          className="block text-xs font-medium text-stone-500 dark:text-stone-400 mb-1.5"
        >
          Summary Deck (optional)
        </label>
        <input
          id="essay-subtitle"
          type="text"
          value={subtitle}
          maxLength={VALIDATION_LIMITS.SUBTITLE_MAX}
          onChange={(e) => setSubtitle(e.target.value)}
          placeholder="Add a brief summary line (start your README below with # Heading)..."
          className="w-full text-base bg-transparent border-0 border-b border-stone-200 dark:border-stone-800 pb-2 focus:outline-none focus:border-[#9a3412] dark:focus:border-[#ea8c55] text-stone-800 dark:text-stone-200 placeholder:text-stone-400"
        />
      </div>

      {/* 3. Optional Banner Section (Not Required) */}
      <div className="mb-6 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] overflow-hidden">
        <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
              Banner Image
            </span>
            <span className="text-xs text-stone-500 dark:text-stone-400">
              (Optional — not required)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={uploadingCover}
              onClick={() => coverInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50 transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploadingCover ? 'Uploading...' : 'Upload Banner'}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowBannerSection(true);
                setShowCoverUrlBox((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              Paste URL
            </button>
            {coverImage && (
              <button
                type="button"
                onClick={() => {
                  setCoverImage('');
                  setShowCoverUrlBox(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-md"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowBannerSection((v) => !v)}
              aria-expanded={showBannerSection}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-stone-500 hover:text-stone-900 dark:hover:text-stone-100"
            >
              <span>{showBannerSection ? 'Hide' : 'Gallery'}</span>
              {showBannerSection ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        <input
          ref={coverInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleCoverUpload(file);
            e.target.value = '';
          }}
        />

        {showBannerSection && (
          <div className="px-4 pb-4 pt-2 border-t border-stone-200/80 dark:border-stone-800/80 space-y-3">
            {showCoverUrlBox && (
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  value={coverUrlInput}
                  onChange={(e) => setCoverUrlInput(e.target.value)}
                  placeholder="https://example.com/banner.jpg"
                  className="flex-1 px-3 py-2 text-sm rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#101216]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (/^https?:\/\//i.test(coverUrlInput.trim())) {
                      setCoverImage(coverUrlInput.trim());
                      setCoverUrlInput('');
                      setShowCoverUrlBox(false);
                    }
                  }}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950"
                >
                  Apply
                </button>
              </div>
            )}

            {coverImage && (
              <div className="relative aspect-[16/6] w-full rounded-lg overflow-hidden border border-stone-200 dark:border-stone-800">
                <SafeImage
                  src={coverImage}
                  alt="Banner preview"
                  fallbackLabel="No banner selected"
                  className="w-full h-full object-cover"
                />
              </div>
            )}

          </div>
        )}
      </div>

      {/* Topic Tags (+ Tags button) */}
      <div className="mb-6 p-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowTagAdder((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#101216] text-stone-800 dark:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
              <span>Tags</span>
            </button>
            <span className="text-xs text-stone-500 dark:text-stone-400">
              {tags.length}/{VALIDATION_LIMITS.TAG_MAX_COUNT} attached
            </span>
          </div>
        </div>

        {showTagAdder && (
          <div className="flex items-center gap-2">
            <input
              id="post-tag-input"
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddTag();
                }
              }}
              placeholder="e.g. markdown, architecture"
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#101216]"
            />
            <button
              type="button"
              onClick={handleAddTag}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Tag
            </button>
          </div>
        )}

        {tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-stone-700 dark:text-stone-300">
            {tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-stone-100 dark:bg-stone-800"
              >
                <span>#{tag}</span>
                <button
                  type="button"
                  aria-label={`Remove tag ${tag}`}
                  onClick={() => setTags(tags.filter((t) => t !== tag))}
                  className="text-stone-400 hover:text-red-600"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* README / Markdown Editor */}
      <MarkdownEditor
        value={markdown}
        onChange={setMarkdown}
        subtitle={subtitle}
        bannerUrl={coverImage}
        authorName={user.displayName}
      />
    </div>
  );
}
