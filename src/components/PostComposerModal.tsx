'use client';

import {
  BarChart2,
  Bold,
  ChevronDown,
  Code,
  Eye,
  FileText,
  Heading2,
  ImagePlus,
  Images,
  Italic,
  Link2,
  List,
  Loader2,
  PenLine,
  Plus,
  Quote,
  SlidersHorizontal,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import PostTemplateRenderer from '@/components/PostTemplateRenderer';
import SafeImage from '@/components/SafeImage';
import {
  type PostTemplateType,
  VALIDATION_LIMITS,
} from '@/lib/constants';
import { countWordsFromMarkdown, markdownToHtml } from '@/lib/markdown';
import { uploadImageToR2 } from '@/lib/sanitize';
import type {
  BlogPost,
  CarouselSlide,
  GalleryPhoto,
  PostTemplateData,
} from '@/lib/types';

interface PostComposerModalProps {
  open: boolean;
  initialTemplate?: PostTemplateType;
  onClose: () => void;
  onCreated: (post: BlogPost) => void;
}

const TEMPLATE_META: Array<{
  id: PostTemplateType;
  label: string;
  tagline: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'text',
    label: 'Text Post',
    tagline: 'README note or essay with optional cover photo',
    icon: FileText,
  },
  {
    id: 'carousel',
    label: 'Carousel',
    tagline: 'Swipeable visual slides with captions',
    icon: SlidersHorizontal,
  },
  {
    id: 'gallery',
    label: 'Gallery',
    tagline: 'Curated multi-photo grid with lightbox zoom',
    icon: Images,
  },
  {
    id: 'poll',
    label: 'Poll',
    tagline: 'Ask readers a question with live voting bars',
    icon: BarChart2,
  },
  {
    id: 'quote',
    label: 'Quote',
    tagline: 'Framed editorial pull-quote with attribution',
    icon: Quote,
  },
];

function TemplateMiniPreview({ type }: { type: PostTemplateType }) {
  switch (type) {
    case 'text':
      return (
        <div className="space-y-1.5">
          <div className="h-2 w-3/4 rounded bg-stone-800 dark:bg-stone-200" />
          <div className="h-1.5 w-full rounded bg-stone-300 dark:bg-stone-700" />
          <div className="h-1.5 w-5/6 rounded bg-stone-300 dark:bg-stone-700" />
          <div className="h-7 w-full rounded-md bg-stone-200 dark:bg-stone-800 mt-1" />
        </div>
      );
    case 'carousel':
      return (
        <div className="space-y-1.5">
          <div className="relative h-11 rounded-md bg-gradient-to-br from-[#9a3412]/80 to-stone-900 flex items-end p-1.5">
            <span className="text-[9px] text-white font-semibold">Slide 1 / 3</span>
          </div>
          <div className="flex justify-center gap-1">
            <span className="w-3 h-1 rounded-sm bg-[#9a3412]" />
            <span className="w-1.5 h-1 rounded-sm bg-stone-300 dark:bg-stone-700" />
            <span className="w-1.5 h-1 rounded-sm bg-stone-300 dark:bg-stone-700" />
          </div>
        </div>
      );
    case 'gallery':
      return (
        <div className="grid grid-cols-2 gap-1">
          <div className="h-5 rounded bg-stone-300 dark:bg-stone-700" />
          <div className="h-5 rounded bg-stone-200 dark:bg-stone-800" />
          <div className="h-5 rounded bg-stone-200 dark:bg-stone-800" />
          <div className="h-5 rounded bg-[#9a3412]/25 flex items-center justify-center text-[9px] font-bold text-[#9a3412] dark:text-[#ea8c55]">
            +2
          </div>
        </div>
      );
    case 'poll':
      return (
        <div className="space-y-1">
          <div className="h-4 rounded bg-[#9a3412]/15 border border-[#9a3412]/40 px-1.5 flex items-center justify-between text-[9px] font-semibold text-stone-800 dark:text-stone-200">
            <span>Option A</span>
            <span>68%</span>
          </div>
          <div className="h-4 rounded bg-stone-100 dark:bg-stone-800 px-1.5 flex items-center justify-between text-[9px] text-stone-500">
            <span>Option B</span>
            <span>32%</span>
          </div>
        </div>
      );
    case 'quote':
      return (
        <div className="rounded-md border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#101216] p-2">
          <p className="font-display text-[11px] italic text-stone-800 dark:text-stone-200 leading-tight">
            “Simplicity is about subtracting the obvious.”
          </p>
          <p className="text-[9px] text-stone-400 mt-1">— Author</p>
        </div>
      );
    default:
      return null;
  }
}

export default function PostComposerModal({
  open,
  initialTemplate = 'text',
  onClose,
  onCreated,
}: PostComposerModalProps) {
  const { user, apiFetch } = useApp();
  const coverFileRef = useRef<HTMLInputElement>(null);
  const slideAddInputRef = useRef<HTMLInputElement>(null);
  const slideReplaceInputRef = useRef<HTMLInputElement>(null);
  const galleryFileRef = useRef<HTMLInputElement>(null);
  const readmeTextareaRef = useRef<HTMLTextAreaElement>(null);
  const templateDropdownRef = useRef<HTMLDivElement>(null);

  const [templateType, setTemplateType] = useState<PostTemplateType>(initialTemplate);
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [livePreviewMode, setLivePreviewMode] = useState(false);
  const [readmeMode, setReadmeMode] = useState<'write' | 'preview'>('write');

  const [bodyMarkdown, setBodyMarkdown] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [coverImage, setCoverImage] = useState('');

  // Inline README link box
  const [showLinkBox, setShowLinkBox] = useState(false);
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');

  // Carousel state (starts completely empty — no demo images)
  const [slides, setSlides] = useState<CarouselSlide[]>([]);
  const [activeSlideReplaceIdx, setActiveSlideReplaceIdx] = useState<number>(0);
  const [showSlideUrlInput, setShowSlideUrlInput] = useState(false);
  const [slideUrlDraft, setSlideUrlDraft] = useState('');

  // Gallery state (starts completely empty — no demo images)
  const [galleryImages, setGalleryImages] = useState<GalleryPhoto[]>([]);
  const [showGalleryUrlInput, setShowGalleryUrlInput] = useState(false);
  const [galleryUrlDraft, setGalleryUrlDraft] = useState('');

  // Poll state
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);

  // Quote state
  const [quoteText, setQuoteText] = useState('');
  const [quoteAuthor, setQuoteAuthor] = useState('');

  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const renderedMarkdownHtml = useMemo(
    () => markdownToHtml(bodyMarkdown),
    [bodyMarkdown]
  );
  const wordCount = useMemo(
    () => countWordsFromMarkdown(bodyMarkdown),
    [bodyMarkdown]
  );

  useEffect(() => {
    if (open) {
      const normalized =
        TEMPLATE_META.some((t) => t.id === initialTemplate) ? initialTemplate : 'text';
      setTemplateType(normalized);
      setTemplateMenuOpen(false);
      setLivePreviewMode(false);
      setReadmeMode('write');
      setError('');
    }
  }, [open, initialTemplate]);

  useEffect(() => {
    if (!templateMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        templateDropdownRef.current &&
        !templateDropdownRef.current.contains(e.target as Node)
      ) {
        setTemplateMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTemplateMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [templateMenuOpen]);

  if (!open) return null;

  const applySnippet = (before: string, after = '', fallbackText = '') => {
    const el = readmeTextareaRef.current;
    if (!el) {
      setBodyMarkdown((prev) => `${prev}${before}${fallbackText}${after}`);
      return;
    }
    const start = el.selectionStart ?? bodyMarkdown.length;
    const end = el.selectionEnd ?? bodyMarkdown.length;
    const selected = bodyMarkdown.slice(start, end) || fallbackText;
    const nextValue =
      bodyMarkdown.slice(0, start) + before + selected + after + bodyMarkdown.slice(end);
    setBodyMarkdown(nextValue);

    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + before.length;
      el.setSelectionRange(cursorStart, cursorStart + selected.length);
    });
  };

  const applyLinePrefix = (prefix: string, placeholder: string) => {
    const el = readmeTextareaRef.current;
    if (!el) {
      setBodyMarkdown(
        (prev) => `${prev}${prev ? '\n' : ''}${prefix}${placeholder}`
      );
      return;
    }
    const start = el.selectionStart ?? bodyMarkdown.length;
    const end = el.selectionEnd ?? bodyMarkdown.length;
    const selected = bodyMarkdown.slice(start, end);
    const needsNewline = start > 0 && bodyMarkdown[start - 1] !== '\n' ? '\n' : '';
    const insertText = selected || placeholder;
    const next =
      bodyMarkdown.slice(0, start) +
      needsNewline +
      prefix +
      insertText +
      bodyMarkdown.slice(end);
    setBodyMarkdown(next);

    requestAnimationFrame(() => {
      el.focus();
      const posStart = start + needsNewline.length + prefix.length;
      el.setSelectionRange(posStart, posStart + insertText.length);
    });
  };

  const handleInsertLink = () => {
    const trimmed = linkUrl.trim();
    if (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith('/')) {
      setError('Please enter a valid http(s) URL.');
      return;
    }
    const text = linkLabel.trim() || trimmed;
    applySnippet(`[${text}](${trimmed})`, '', '');
    setLinkLabel('');
    setLinkUrl('');
    setShowLinkBox(false);
    setError('');
  };

  const handleAddTag = (raw: string) => {
    const cleaned = raw.trim().replace(/^#/, '').toLowerCase();
    if (!cleaned || tags.length >= VALIDATION_LIMITS.TAG_MAX_COUNT) return;
    if (!tags.includes(cleaned)) {
      setTags((prev) => [...prev, cleaned.slice(0, VALIDATION_LIMITS.TAG_MAX_LENGTH)]);
    }
    setTagInput('');
  };

  const handleUploadCover = async (file: File) => {
    setError('');
    setUploadingMedia(true);
    try {
      const url = await uploadImageToR2(file, 'covers', apiFetch, { maxWidth: 1600 });
      setCoverImage(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload cover photo.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleUploadNewSlides = async (files: FileList) => {
    setError('');
    setUploadingMedia(true);
    try {
      const remaining = Math.max(0, 8 - slides.length);
      const selected = Array.from(files).slice(0, remaining);
      for (const file of selected) {
        const url = await uploadImageToR2(file, 'covers', apiFetch, { maxWidth: 1600 });
        setSlides((prev) => [...prev, { imageUrl: url, caption: '' }]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload slide photo.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleReplaceSlide = async (file: File, idx: number) => {
    setError('');
    setUploadingMedia(true);
    try {
      const url = await uploadImageToR2(file, 'covers', apiFetch, { maxWidth: 1600 });
      setSlides((prev) =>
        prev.map((s, i) => (i === idx ? { ...s, imageUrl: url } : s))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to replace slide image.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleAddSlideByUrl = () => {
    const trimmed = slideUrlDraft.trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      setError('Enter a valid http(s) image URL.');
      return;
    }
    if (slides.length >= 8) {
      setError('Maximum 8 carousel slides allowed.');
      return;
    }
    setSlides((prev) => [...prev, { imageUrl: trimmed, caption: '' }]);
    setSlideUrlDraft('');
    setShowSlideUrlInput(false);
    setError('');
  };

  const handleUploadGallery = async (files: FileList) => {
    setError('');
    setUploadingMedia(true);
    try {
      const remaining = Math.max(0, 9 - galleryImages.length);
      const selected = Array.from(files).slice(0, remaining);
      for (const file of selected) {
        const url = await uploadImageToR2(file, 'covers', apiFetch, { maxWidth: 1400 });
        setGalleryImages((prev) => [...prev, { imageUrl: url, caption: '' }]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload gallery image.');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleAddGalleryByUrl = () => {
    const trimmed = galleryUrlDraft.trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      setError('Enter a valid http(s) image URL.');
      return;
    }
    if (galleryImages.length >= 9) {
      setError('Maximum 9 gallery photos allowed.');
      return;
    }
    setGalleryImages((prev) => [...prev, { imageUrl: trimmed, caption: '' }]);
    setGalleryUrlDraft('');
    setShowGalleryUrlInput(false);
    setError('');
  };

  const buildTemplateData = (): PostTemplateData => {
    switch (templateType) {
      case 'carousel':
        return { slides: slides.filter((s) => s.imageUrl.trim()) };
      case 'gallery':
        return { images: galleryImages.filter((g) => g.imageUrl.trim()) };
      case 'poll':
        return {
          pollQuestion: pollQuestion.trim(),
          pollOptions: pollOptions.map((o) => o.trim()).filter(Boolean),
        };
      case 'quote':
        return {
          quoteText: quoteText.trim(),
          quoteAuthor: quoteAuthor.trim(),
        };
      default:
        return {};
    }
  };

  const handlePublish = async (status: 'published' | 'draft') => {
    setError('');
    const templateData = buildTemplateData();
    const htmlContent = markdownToHtml(bodyMarkdown);
    const plainContent = htmlContent.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

    if (templateType === 'text' && plainContent.length < 2) {
      setError('Write some content in your README box before posting.');
      return;
    }
    if (templateType === 'carousel' && (templateData.slides?.length ?? 0) < 1) {
      setError('Add at least 1 slide photo to your carousel.');
      return;
    }
    if (templateType === 'gallery' && (templateData.images?.length ?? 0) < 1) {
      setError('Add at least 1 photo to your gallery.');
      return;
    }
    if (
      templateType === 'poll' &&
      (!templateData.pollQuestion || (templateData.pollOptions?.length ?? 0) < 2)
    ) {
      setError('Poll needs a question and at least 2 options.');
      return;
    }
    if (templateType === 'quote' && !templateData.quoteText) {
      setError('Enter the quote text before posting.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subtitle: '',
          contentType: 'markdown',
          content: bodyMarkdown,
          contentHtml: htmlContent,
          coverImage: coverImage.trim(),
          tags,
          status,
          type:
            templateType === 'product'
              ? 'product'
              : templateType === 'jobs'
                ? 'job'
                : templateType === 'article'
                  ? 'article'
                  : templateType === 'course'
                    ? 'course'
                    : 'feed',
          templateType,
          templateData,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        post?: BlogPost;
        error?: string;
      };
      if (!res.ok || !data.post) {
        setError(data.error || 'Unable to create post.');
        return;
      }

      // Reset form cleanly
      setBodyMarkdown('');
      setTags([]);
      setCoverImage('');
      setSlides([]);
      setGalleryImages([]);
      setPollQuestion('');
      setPollOptions(['', '']);
      setQuoteText('');
      setQuoteAuthor('');
      onCreated(data.post);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const previewTemplateData = buildTemplateData();
  const activeMeta =
    TEMPLATE_META.find((t) => t.id === templateType) ?? TEMPLATE_META[0];
  const ActiveTemplateIcon = activeMeta.icon;

  return (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="composer-modal-title"
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-4"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, y: 14, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.98 }}
          transition={{ duration: 0.16 }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] shadow-2xl overflow-visible"
        >
          {/* Modal Header */}
          <div className="px-5 py-3.5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-3 shrink-0 rounded-t-2xl bg-white dark:bg-[#161922]">
            <div className="flex items-center gap-2.5 min-w-0">
              {user?.photoUrl ? (
                <img
                  src={user.photoUrl}
                  alt={user.displayName}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover border border-stone-200 dark:border-stone-700"
                />
              ) : (
                <span className="w-8 h-8 rounded-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-xs font-bold inline-flex items-center justify-center">
                  {user?.displayName?.[0]?.toUpperCase() || 'B'}
                </span>
              )}
              <div>
                <h2
                  id="composer-modal-title"
                  className="text-sm font-semibold text-stone-950 dark:text-stone-50"
                >
                  Create Post · {activeMeta.label}
                </h2>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  {activeMeta.tagline}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLivePreviewMode((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                  livePreviewMode
                    ? 'border-[#9a3412] dark:border-[#ea8c55] bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                    : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{livePreviewMode ? 'Edit' : 'Preview Post'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close composer"
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Scrollable Form / Live Preview Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {livePreviewMode ? (
              <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] overflow-hidden">
                <div className="p-4 space-y-2.5">
                  {renderedMarkdownHtml ? (
                    <div
                      className="editorial-prose text-sm max-w-none"
                      dangerouslySetInnerHTML={{ __html: renderedMarkdownHtml }}
                    />
                  ) : (
                    <p className="text-sm text-stone-400">
                      Nothing written in README box yet.
                    </p>
                  )}
                </div>
                {templateType !== 'text' ? (
                  <PostTemplateRenderer
                    postId={0}
                    templateType={templateType}
                    templateData={previewTemplateData}
                    interactive={false}
                  />
                ) : (
                  coverImage && (
                    <div className="aspect-[16/9] border-t border-stone-200 dark:border-stone-800">
                      <SafeImage
                        src={coverImage}
                        alt="Cover preview"
                        fallbackLabel="Cover"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )
                )}
              </div>
            ) : (
              <>
                {/* Main README Editable Box */}
                <div className="rounded-xl border border-stone-200 dark:border-stone-700/90 bg-stone-50/60 dark:bg-[#101216] overflow-hidden">
                  {/* README Box Header */}
                  <div className="px-3 py-2 border-b border-stone-200 dark:border-stone-800 bg-white/80 dark:bg-[#161922] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setReadmeMode('write')}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                          readmeMode === 'write'
                            ? 'bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                            : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                        }`}
                      >
                        <PenLine className="w-3.5 h-3.5" />
                        <span>README.md</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setReadmeMode('preview')}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                          readmeMode === 'preview'
                            ? 'bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                            : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                        }`}
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Preview</span>
                      </button>
                    </div>

                    <span className="text-[11px] text-stone-400 tabular-nums">
                      {wordCount} {wordCount === 1 ? 'word' : 'words'}
                    </span>
                  </div>

                  {/* Markdown Toolbar (Write mode) */}
                  {readmeMode === 'write' && (
                    <div className="px-2.5 py-1.5 border-b border-stone-200/80 dark:border-stone-800 bg-stone-50/80 dark:bg-[#101216] flex flex-wrap items-center gap-0.5">
                      <button
                        type="button"
                        title="Heading"
                        onClick={() => applyLinePrefix('## ', 'Heading')}
                        className="p-1.5 rounded text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800"
                      >
                        <Heading2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Bold (Ctrl/Cmd + B)"
                        onClick={() => applySnippet('**', '**', 'bold')}
                        className="p-1.5 rounded text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800"
                      >
                        <Bold className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Italic (Ctrl/Cmd + I)"
                        onClick={() => applySnippet('*', '*', 'italic')}
                        className="p-1.5 rounded text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800"
                      >
                        <Italic className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Blockquote"
                        onClick={() => applyLinePrefix('> ', 'Quote')}
                        className="p-1.5 rounded text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800"
                      >
                        <Quote className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Bullet List"
                        onClick={() => applyLinePrefix('- ', 'List item')}
                        className="p-1.5 rounded text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800"
                      >
                        <List className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Inline Code"
                        onClick={() => applySnippet('`', '`', 'code')}
                        className="p-1.5 rounded text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800"
                      >
                        <Code className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Insert Link"
                        onClick={() => setShowLinkBox((v) => !v)}
                        className="p-1.5 rounded text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {readmeMode === 'write' && showLinkBox && (
                    <div className="px-3 py-2 border-b border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={linkLabel}
                        onChange={(e) => setLinkLabel(e.target.value)}
                        placeholder="Link text"
                        className="w-32 px-2.5 py-1 text-xs rounded border border-stone-200 dark:border-stone-700 bg-transparent text-stone-900 dark:text-stone-100"
                      />
                      <input
                        type="url"
                        value={linkUrl}
                        onChange={(e) => setLinkUrl(e.target.value)}
                        placeholder="https://example.com"
                        className="flex-1 min-w-[150px] px-2.5 py-1 text-xs rounded border border-stone-200 dark:border-stone-700 bg-transparent text-stone-900 dark:text-stone-100"
                      />
                      <button
                        type="button"
                        onClick={handleInsertLink}
                        className="px-2.5 py-1 text-xs font-semibold rounded bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950"
                      >
                        Insert
                      </button>
                    </div>
                  )}

                  {readmeMode === 'write' ? (
                    <textarea
                      ref={readmeTextareaRef}
                      rows={templateType === 'text' ? 7 : 4}
                      value={bodyMarkdown}
                      onChange={(e) => setBodyMarkdown(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
                          e.preventDefault();
                          applySnippet('**', '**', 'bold');
                        } else if (
                          (e.metaKey || e.ctrlKey) &&
                          e.key.toLowerCase() === 'i'
                        ) {
                          e.preventDefault();
                          applySnippet('*', '*', 'italic');
                        } else if (e.key === 'Tab') {
                          e.preventDefault();
                          applySnippet('  ', '', '');
                        }
                      }}
                      placeholder={`# Write your post in Markdown...\n\nShare notes, stories, **bold highlights**, lists, > quotes, or links.`}
                      className="w-full font-mono text-sm leading-relaxed bg-white dark:bg-[#161922] px-4 py-3 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none resize-y"
                    />
                  ) : (
                    <div className="min-h-[160px] bg-white dark:bg-[#161922] px-4 py-3">
                      {renderedMarkdownHtml ? (
                        <div
                          className="editorial-prose text-sm max-w-none"
                          dangerouslySetInnerHTML={{ __html: renderedMarkdownHtml }}
                        />
                      ) : (
                        <p className="text-xs text-stone-400 py-8 text-center">
                          Switch to README.md and type Markdown to preview formatted text.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Template-Specific Fields */}
                {templateType === 'carousel' && (
                  <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-[#101216] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-stone-700 dark:text-stone-200">
                        Carousel Slides ({slides.length}/8)
                      </span>
                      <div className="flex items-center gap-2">
                        {slides.length < 8 && (
                          <>
                            <button
                              type="button"
                              disabled={uploadingMedia}
                              onClick={() => slideAddInputRef.current?.click()}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#9a3412] dark:text-[#ea8c55] hover:underline disabled:opacity-50"
                            >
                              <Upload className="w-3.5 h-3.5" /> Add Slide
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowSlideUrlInput((v) => !v)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 dark:text-stone-300 hover:underline"
                            >
                              <Plus className="w-3.5 h-3.5" /> URL
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <input
                      ref={slideAddInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.length) {
                          void handleUploadNewSlides(e.target.files);
                        }
                        e.target.value = '';
                      }}
                    />
                    <input
                      ref={slideReplaceInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleReplaceSlide(file, activeSlideReplaceIdx);
                        e.target.value = '';
                      }}
                    />

                    {showSlideUrlInput && (
                      <div className="flex items-center gap-2">
                        <input
                          type="url"
                          value={slideUrlDraft}
                          onChange={(e) => setSlideUrlDraft(e.target.value)}
                          placeholder="https://example.com/slide.jpg"
                          className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922] text-stone-900 dark:text-stone-100"
                        />
                        <button
                          type="button"
                          onClick={handleAddSlideByUrl}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950"
                        >
                          Add
                        </button>
                      </div>
                    )}

                    {slides.length === 0 ? (
                      <div className="rounded-xl border-2 border-dashed border-stone-300 dark:border-stone-700 bg-white/70 dark:bg-[#161922]/60 p-6 text-center space-y-3">
                        <p className="text-xs text-stone-500 dark:text-stone-400">
                          No slides yet. Upload photos from your device or add by URL.
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <button
                            type="button"
                            disabled={uploadingMedia}
                            onClick={() => slideAddInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 disabled:opacity-50"
                          >
                            <ImagePlus className="w-3.5 h-3.5" />
                            <span>
                              {uploadingMedia ? 'Uploading...' : 'Add Slide Photos'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowSlideUrlInput(true)}
                            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Paste URL</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {slides.map((slide, idx) => (
                          <div
                            key={`${slide.imageUrl}-${idx}`}
                            className="p-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] flex items-center gap-3"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setActiveSlideReplaceIdx(idx);
                                slideReplaceInputRef.current?.click();
                              }}
                              title="Change slide image"
                              className="w-16 h-12 rounded-lg overflow-hidden border border-stone-200 dark:border-stone-700 shrink-0 relative group"
                            >
                              <SafeImage
                                src={slide.imageUrl}
                                alt={`Slide ${idx + 1}`}
                                fallbackLabel={`Slide ${idx + 1}`}
                                className="w-full h-full object-cover"
                              />
                              <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-[10px] font-semibold">
                                Change
                              </span>
                            </button>
                            <input
                              type="text"
                              value={slide.caption || ''}
                              onChange={(e) =>
                                setSlides((prev) =>
                                  prev.map((s, i) =>
                                    i === idx ? { ...s, caption: e.target.value } : s
                                  )
                                )
                              }
                              placeholder={`Slide ${idx + 1} caption (optional)`}
                              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded border border-stone-200 dark:border-stone-700 bg-transparent text-stone-900 dark:text-stone-100"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setSlides((prev) => prev.filter((_, i) => i !== idx))
                              }
                              aria-label="Remove slide"
                              className="p-1.5 text-stone-400 hover:text-red-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {templateType === 'gallery' && (
                  <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-[#101216] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-stone-700 dark:text-stone-200">
                        Gallery Photos ({galleryImages.length}/9)
                      </span>
                      <div className="flex items-center gap-2">
                        {galleryImages.length < 9 && (
                          <>
                            <button
                              type="button"
                              disabled={uploadingMedia}
                              onClick={() => galleryFileRef.current?.click()}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#9a3412] dark:text-[#ea8c55] hover:underline disabled:opacity-50"
                            >
                              <ImagePlus className="w-3.5 h-3.5" /> Add Photos
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowGalleryUrlInput((v) => !v)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 dark:text-stone-300 hover:underline"
                            >
                              <Plus className="w-3.5 h-3.5" /> URL
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <input
                      ref={galleryFileRef}
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.length) {
                          void handleUploadGallery(e.target.files);
                        }
                        e.target.value = '';
                      }}
                    />

                    {showGalleryUrlInput && (
                      <div className="flex items-center gap-2">
                        <input
                          type="url"
                          value={galleryUrlDraft}
                          onChange={(e) => setGalleryUrlDraft(e.target.value)}
                          placeholder="https://example.com/photo.jpg"
                          className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922] text-stone-900 dark:text-stone-100"
                        />
                        <button
                          type="button"
                          onClick={handleAddGalleryByUrl}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950"
                        >
                          Add
                        </button>
                      </div>
                    )}

                    {galleryImages.length === 0 ? (
                      <div className="rounded-xl border-2 border-dashed border-stone-300 dark:border-stone-700 bg-white/70 dark:bg-[#161922]/60 p-6 text-center space-y-3">
                        <p className="text-xs text-stone-500 dark:text-stone-400">
                          No photos added yet. Upload images from your device or paste URLs.
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <button
                            type="button"
                            disabled={uploadingMedia}
                            onClick={() => galleryFileRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 disabled:opacity-50"
                          >
                            <ImagePlus className="w-3.5 h-3.5" />
                            <span>
                              {uploadingMedia ? 'Uploading...' : 'Add Gallery Photos'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowGalleryUrlInput(true)}
                            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Paste URL</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {galleryImages.map((img, idx) => (
                          <div
                            key={`${img.imageUrl}-${idx}`}
                            className="relative rounded-lg overflow-hidden border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922]"
                          >
                            <div className="aspect-[4/3]">
                              <SafeImage
                                src={img.imageUrl}
                                alt={`Gallery ${idx + 1}`}
                                fallbackLabel={`Photo ${idx + 1}`}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <input
                              type="text"
                              value={img.caption || ''}
                              onChange={(e) =>
                                setGalleryImages((prev) =>
                                  prev.map((g, i) =>
                                    i === idx ? { ...g, caption: e.target.value } : g
                                  )
                                )
                              }
                              placeholder="Caption (optional)..."
                              className="w-full px-2 py-1 text-[11px] bg-transparent border-t border-stone-200 dark:border-stone-800 text-stone-900 dark:text-stone-100"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setGalleryImages((prev) =>
                                  prev.filter((_, i) => i !== idx)
                                )
                              }
                              aria-label="Remove photo"
                              className="absolute top-1.5 right-1.5 w-6 h-6 rounded-md bg-black/65 text-white inline-flex items-center justify-center hover:bg-red-600"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {templateType === 'poll' && (
                  <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-[#101216] p-4 space-y-2.5">
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-200">
                      Poll Question &amp; Options
                    </label>
                    <input
                      type="text"
                      value={pollQuestion}
                      onChange={(e) => setPollQuestion(e.target.value)}
                      maxLength={180}
                      placeholder="Ask your readers a question..."
                      className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922] text-stone-900 dark:text-stone-100"
                    />
                    <div className="space-y-2">
                      {pollOptions.map((opt, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={opt}
                            onChange={(e) =>
                              setPollOptions((prev) =>
                                prev.map((o, i) => (i === idx ? e.target.value : o))
                              )
                            }
                            maxLength={80}
                            placeholder={`Option ${idx + 1}`}
                            className="flex-1 px-3 py-1.5 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922] text-stone-900 dark:text-stone-100"
                          />
                          {pollOptions.length > 2 && (
                            <button
                              type="button"
                              onClick={() =>
                                setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="p-1.5 text-stone-400 hover:text-red-500"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    {pollOptions.length < 5 && (
                      <button
                        type="button"
                        onClick={() => setPollOptions((prev) => [...prev, ''])}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#9a3412] dark:text-[#ea8c55] hover:underline"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Option
                      </button>
                    )}
                  </div>
                )}

                {templateType === 'quote' && (
                  <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-[#101216] p-4 space-y-2.5">
                    <textarea
                      rows={3}
                      value={quoteText}
                      onChange={(e) => setQuoteText(e.target.value)}
                      maxLength={500}
                      placeholder="Paste or write the highlighted quote..."
                      className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922] text-stone-900 dark:text-stone-100"
                    />
                    <input
                      type="text"
                      value={quoteAuthor}
                      onChange={(e) => setQuoteAuthor(e.target.value)}
                      maxLength={120}
                      placeholder="Attribution (e.g. Dieter Rams, Ten Principles)"
                      className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922] text-stone-900 dark:text-stone-100"
                    />
                  </div>
                )}

                {/* Cover Image Preview (for Text, Poll, Quote) */}
                {templateType !== 'carousel' && templateType !== 'gallery' && coverImage && (
                  <div className="relative rounded-xl overflow-hidden border border-stone-200 dark:border-stone-800 aspect-[16/9] max-h-48">
                    <SafeImage
                      src={coverImage}
                      alt="Cover photo"
                      fallbackLabel="Cover"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setCoverImage('')}
                      aria-label="Remove cover image"
                      className="absolute top-2 right-2 w-7 h-7 rounded-lg bg-black/65 text-white inline-flex items-center justify-center hover:bg-red-600"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {/* Tags & Metadata */}
                <div className="pt-2 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50/60 dark:bg-[#101216] px-2.5 py-1.5">
                    <Tag className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                    {tags.map((t) => (
                      <span
                        key={t}
                        className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold rounded-md bg-white dark:bg-[#161922] border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200"
                      >
                        #{t}
                        <button
                          type="button"
                          onClick={() => setTags((prev) => prev.filter((item) => item !== t))}
                          aria-label={`Remove tag ${t}`}
                          className="text-stone-400 hover:text-red-500"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                    {tags.length < VALIDATION_LIMITS.TAG_MAX_COUNT && (
                      <input
                        type="text"
                        value={tagInput}
                        onChange={(e) => setTagInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ',') {
                            e.preventDefault();
                            handleAddTag(tagInput);
                          }
                        }}
                        onBlur={() => {
                          if (tagInput.trim()) handleAddTag(tagInput);
                        }}
                        placeholder="Add tags (press Enter)..."
                        className="flex-1 min-w-[140px] text-xs bg-transparent text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none py-1"
                      />
                    )}
                  </div>
                </div>
              </>
            )}

            {error && (
              <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}
          </div>

          {/* Bottom Bar: Single Template Dropdown Button + Photo + Category + Draft/Publish */}
          <div className="px-5 py-3.5 border-t border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-[#101216] rounded-b-2xl flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={coverFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleUploadCover(file);
                  e.target.value = '';
                }}
              />

              {/* Single Bottom Template Dropdown Button */}
              <div ref={templateDropdownRef} className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={templateMenuOpen}
                  onClick={() => setTemplateMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#9a3412]/35 dark:border-[#ea8c55]/40 bg-white dark:bg-[#1e222d] text-stone-900 dark:text-stone-100 hover:border-[#9a3412] dark:hover:border-[#ea8c55] transition-colors"
                >
                  <ActiveTemplateIcon className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                  <span>{activeMeta.label}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-stone-400 transition-transform ${
                      templateMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {templateMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Choose post template"
                    className="absolute bottom-full left-0 mb-2 w-[min(90vw,440px)] max-h-[65vh] overflow-y-auto rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922] shadow-2xl p-3 z-40"
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 mb-2.5 px-1">
                      Post Templates Preview
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {TEMPLATE_META.map((item) => {
                        const Icon = item.icon;
                        const selected = templateType === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setTemplateType(item.id);
                              setTemplateMenuOpen(false);
                            }}
                            className={`text-left rounded-xl border p-2.5 bg-stone-50/50 dark:bg-[#101216] transition-all space-y-2 ${
                              selected
                                ? 'border-[#9a3412] dark:border-[#ea8c55] ring-2 ring-[#9a3412]/20 bg-white dark:bg-[#1e222d]'
                                : 'border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700 hover:bg-white dark:hover:bg-[#1e222d]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-950 dark:text-stone-50">
                                <Icon className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                                {item.label}
                              </span>
                            </div>
                            <TemplateMiniPreview type={item.id} />
                            <p className="text-[10px] text-stone-500 dark:text-stone-400 line-clamp-2">
                              {item.tagline}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {templateType !== 'carousel' && templateType !== 'gallery' && (
                <button
                  type="button"
                  disabled={uploadingMedia}
                  onClick={() => coverFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1e222d] text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[#9a3412] dark:text-[#ea8c55]" />
                  <span>{uploadingMedia ? 'Uploading...' : 'Photo'}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                disabled={submitting || uploadingMedia}
                onClick={() => void handlePublish('draft')}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1e222d] text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50"
              >
                Save Draft
              </button>

              <button
                type="button"
                disabled={submitting || uploadingMedia}
                onClick={() => void handlePublish('published')}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-lg bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 disabled:opacity-50 transition-colors"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Publish</span>
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
