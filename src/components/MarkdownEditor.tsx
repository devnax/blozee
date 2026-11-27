'use client';

import {
  Bold,
  Code,
  Columns2,
  Eye,
  FileCode2,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  PenLine,
  Quote,
  Upload,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  countWordsFromMarkdown,
  estimateMarkdownReadingTime,
  markdownToHtml,
} from '@/lib/markdown';
import { uploadImageToR2 } from '@/lib/sanitize';
import { useApp } from './AppProviders';
import SafeImage from './SafeImage';

type EditorMode = 'edit' | 'preview' | 'split';

interface MarkdownEditorProps {
  value: string;
  onChange: (markdown: string) => void;
  subtitle?: string;
  bannerUrl?: string;
  authorName?: string;
}

export default function MarkdownEditor({
  value,
  onChange,
  subtitle,
  bannerUrl,
  authorName,
}: MarkdownEditorProps) {
  const { apiFetch } = useApp();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const imageUploadRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<EditorMode>('edit');
  const [showLinkBox, setShowLinkBox] = useState(false);
  const [linkText, setLinkText] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [showImageUrlBox, setShowImageUrlBox] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [imageAltInput, setImageAltInput] = useState('');
  const [imageError, setImageError] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);

  const wordCount = useMemo(() => countWordsFromMarkdown(value), [value]);
  const readingMinutes = useMemo(
    () => estimateMarkdownReadingTime(value),
    [value]
  );
  const previewHtml = useMemo(() => markdownToHtml(value), [value]);

  const applySnippet = (
    before: string,
    after = '',
    fallbackText = ''
  ) => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${before}${fallbackText}${after}`);
      return;
    }

    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || fallbackText;
    const nextValue =
      value.slice(0, start) + before + selected + after + value.slice(end);
    onChange(nextValue);

    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + before.length;
      const cursorEnd = cursorStart + selected.length;
      el.setSelectionRange(cursorStart, cursorEnd);
    });
  };

  const applyLinePrefix = (prefix: string, placeholder: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${value ? '\n' : ''}${prefix}${placeholder}`);
      return;
    }

    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const selected = value.slice(start, end);

    if (selected.includes('\n')) {
      const lines = selected
        .split('\n')
        .map((line) => (line.trim() ? `${prefix}${line}` : line))
        .join('\n');
      const next = value.slice(0, start) + lines + value.slice(end);
      onChange(next);
      return;
    }

    const needsLeadingNewline =
      lineStart === start && start > 0 && value[start - 1] !== '\n'
        ? '\n'
        : '';
    const insertText = selected || placeholder;
    const next =
      value.slice(0, start) +
      needsLeadingNewline +
      prefix +
      insertText +
      value.slice(end);
    onChange(next);

    requestAnimationFrame(() => {
      el.focus();
      const posStart = start + needsLeadingNewline.length + prefix.length;
      el.setSelectionRange(posStart, posStart + insertText.length);
    });
  };

  const handleInsertImageFile = async (file: File) => {
    setImageError('');
    setUploadingImage(true);
    try {
      const uploadedUrl = await uploadImageToR2(file, 'inline', apiFetch, {
        maxWidth: 1400,
      });
      const caption = file.name.replace(/\.[^.]+$/, '') || 'image';
      applySnippet(`\n![${caption}](${uploadedUrl})\n`, '', '');
    } catch (err) {
      setImageError(
        err instanceof Error ? err.message : 'Could not insert image.'
      );
    } finally {
      setUploadingImage(false);
    }
  };

  const handleInsertImageUrl = () => {
    const trimmed = imageUrlInput.trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      setImageError('Please enter a valid http(s) image URL.');
      return;
    }
    const alt = imageAltInput.trim() || 'Essay illustration';
    applySnippet(`\n![${alt}](${trimmed})\n`, '', '');
    setImageUrlInput('');
    setImageAltInput('');
    setShowImageUrlBox(false);
    setImageError('');
  };

  const handleInsertLink = () => {
    const trimmed = linkUrl.trim();
    if (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith('/')) {
      setImageError('Please enter a valid http(s) URL.');
      return;
    }
    const label = linkText.trim() || trimmed;
    applySnippet(`[${label}](${trimmed})`, '', '');
    setLinkText('');
    setLinkUrl('');
    setShowLinkBox(false);
    setImageError('');
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      applySnippet('**', '**', 'bold text');
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      applySnippet('*', '*', 'italic text');
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      applySnippet('  ', '', '');
    }
  };

  const showEditor = mode === 'edit' || mode === 'split';
  const showPreview = mode === 'preview' || mode === 'split';

  return (
    <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] overflow-hidden">
      {/* Top Bar: Edit / Preview / Split Switcher + Word Count */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#101216]">
        <div
          role="tablist"
          aria-label="Markdown editor mode"
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-stone-200/60 dark:bg-stone-900 border border-stone-200 dark:border-stone-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'edit'}
            onClick={() => setMode('edit')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mode === 'edit'
                ? 'bg-white dark:bg-[#1e222d] text-stone-950 dark:text-stone-50 shadow-xs'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
            }`}
          >
            <PenLine className="w-3.5 h-3.5" />
            <span>Edit</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === 'preview'}
            onClick={() => setMode('preview')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mode === 'preview'
                ? 'bg-white dark:bg-[#1e222d] text-stone-950 dark:text-stone-50 shadow-xs'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === 'split'}
            onClick={() => setMode('split')}
            className={`hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mode === 'split'
                ? 'bg-white dark:bg-[#1e222d] text-stone-950 dark:text-stone-50 shadow-xs'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span>Split</span>
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs text-stone-500 dark:text-stone-400 tabular-nums">
          <span>README.md</span>
          <span aria-hidden="true">·</span>
          <span>
            {wordCount} {wordCount === 1 ? 'word' : 'words'}
          </span>
          <span aria-hidden="true">·</span>
          <span>{readingMinutes} min read</span>
        </div>
      </div>

      {/* Markdown Formatting Toolbar (shown when editing) */}
      {showEditor && (
        <div className="flex flex-wrap items-center gap-1 px-3 py-2 border-b border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922]">
          <button
            type="button"
            title="Heading 2"
            onClick={() => applyLinePrefix('## ', 'Section Heading')}
            className="p-2 rounded-md text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            <Heading2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Heading 3"
            onClick={() => applyLinePrefix('### ', 'Subsection')}
            className="p-2 rounded-md text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            <Heading3 className="w-4 h-4" />
          </button>
          <span className="h-4 w-px bg-stone-200 dark:bg-stone-700 mx-1" />

          <button
            type="button"
            title="Bold (Ctrl/Cmd + B)"
            onClick={() => applySnippet('**', '**', 'bold text')}
            className="p-2 rounded-md text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            <Bold className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Italic (Ctrl/Cmd + I)"
            onClick={() => applySnippet('*', '*', 'italic text')}
            className="p-2 rounded-md text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            <Italic className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Blockquote"
            onClick={() => applyLinePrefix('> ', 'Quotation')}
            className="p-2 rounded-md text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            <Quote className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Inline Code"
            onClick={() => applySnippet('`', '`', 'code')}
            className="p-2 rounded-md text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            <Code className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Code Block"
            onClick={() =>
              applySnippet('\n```\n', '\n```\n', 'const greeting = "hello";')
            }
            className="p-2 rounded-md text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            <FileCode2 className="w-4 h-4" />
          </button>
          <span className="h-4 w-px bg-stone-200 dark:bg-stone-700 mx-1" />

          <button
            type="button"
            title="Bullet List"
            onClick={() => applyLinePrefix('- ', 'List item')}
            className="p-2 rounded-md text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            <List className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Numbered List"
            onClick={() => applyLinePrefix('1. ', 'First item')}
            className="p-2 rounded-md text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            <ListOrdered className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Horizontal Divider"
            onClick={() => applySnippet('\n\n---\n\n', '', '')}
            className="p-2 rounded-md text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            <Minus className="w-4 h-4" />
          </button>
          <span className="h-4 w-px bg-stone-200 dark:bg-stone-700 mx-1" />

          <button
            type="button"
            title="Insert Link"
            onClick={() => {
              setShowLinkBox((v) => !v);
              setShowImageUrlBox(false);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Link</span>
          </button>

          <button
            type="button"
            disabled={uploadingImage}
            title="Upload Inline Image"
            onClick={() => imageUploadRef.current?.click()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {uploadingImage ? 'Uploading...' : 'Image'}
            </span>
          </button>

          <button
            type="button"
            title="Insert Image from URL"
            onClick={() => {
              setShowImageUrlBox((v) => !v);
              setShowLinkBox(false);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Image URL</span>
          </button>

          <input
            ref={imageUploadRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleInsertImageFile(file);
              e.target.value = '';
            }}
          />
        </div>
      )}

      {showEditor && showLinkBox && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 bg-stone-50 dark:bg-[#101216] border-b border-stone-200 dark:border-stone-800">
          <input
            type="text"
            value={linkText}
            onChange={(e) => setLinkText(e.target.value)}
            placeholder="Link text (optional)"
            className="w-40 px-3 py-1.5 text-sm rounded-md border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#161922] text-stone-900 dark:text-stone-100"
          />
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://example.com/article"
            className="flex-1 min-w-[180px] px-3 py-1.5 text-sm rounded-md border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#161922] text-stone-900 dark:text-stone-100"
          />
          <button
            type="button"
            onClick={handleInsertLink}
            className="px-3 py-1.5 text-xs font-semibold rounded-md bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
          >
            Insert Link
          </button>
          <button
            type="button"
            onClick={() => setShowLinkBox(false)}
            className="px-2 py-1.5 text-xs text-stone-500 hover:text-stone-900 dark:hover:text-stone-200"
          >
            Cancel
          </button>
        </div>
      )}

      {showEditor && showImageUrlBox && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 bg-stone-50 dark:bg-[#101216] border-b border-stone-200 dark:border-stone-800">
          <input
            type="text"
            value={imageAltInput}
            onChange={(e) => setImageAltInput(e.target.value)}
            placeholder="Alt caption (optional)"
            className="w-40 px-3 py-1.5 text-sm rounded-md border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#161922] text-stone-900 dark:text-stone-100"
          />
          <input
            type="url"
            value={imageUrlInput}
            onChange={(e) => setImageUrlInput(e.target.value)}
            placeholder="https://example.com/photo.jpg"
            className="flex-1 min-w-[180px] px-3 py-1.5 text-sm rounded-md border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#161922] text-stone-900 dark:text-stone-100"
          />
          <button
            type="button"
            onClick={handleInsertImageUrl}
            className="px-3 py-1.5 text-xs font-semibold rounded-md bg-[#9a3412] hover:bg-[#7c2d12] dark:bg-[#ea8c55] dark:hover:bg-[#f09b69] text-white dark:text-stone-950 transition-colors"
          >
            Insert Image
          </button>
          <button
            type="button"
            onClick={() => setShowImageUrlBox(false)}
            className="px-2 py-1.5 text-xs text-stone-500 hover:text-stone-900 dark:hover:text-stone-200"
          >
            Cancel
          </button>
        </div>
      )}

      {imageError && (
        <div className="px-4 py-2 text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900">
          {imageError}
        </div>
      )}

      {/* Editor & Live Preview Grid */}
      <div
        className={
          mode === 'split'
            ? 'grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-stone-200 dark:divide-stone-800'
            : ''
        }
      >
        {showEditor && (
          <div className="bg-white dark:bg-[#161922]">
            <textarea
              ref={textareaRef}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={handleTextareaKeyDown}
              aria-label="Markdown essay content"
              placeholder={`Write your essay in Markdown...\n\n## Section Heading\n\nShare your perspective with **bold**, *italic*, > quotes, lists, or \`code\`.`}
              className="w-full min-h-[440px] p-5 sm:p-6 font-mono text-sm leading-relaxed bg-transparent text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 resize-y focus:outline-none"
            />
          </div>
        )}

        {showPreview && (
          <div className="min-h-[440px] p-6 sm:p-8 bg-[#fbf9f5] dark:bg-[#101216] overflow-y-auto">
            {/* Editorial Preview Header */}
            {(subtitle?.trim() || bannerUrl) && (
              <header className="pb-6 mb-6 border-b border-stone-200 dark:border-stone-800">
                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400 mb-3">
                  {authorName && (
                    <>
                      <span>{authorName}</span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span className="tabular-nums">{readingMinutes} min read</span>
                </div>

                {subtitle?.trim() && (
                  <p className="mt-2 text-base sm:text-lg text-stone-600 dark:text-stone-300 leading-relaxed">
                    {subtitle.trim()}
                  </p>
                )}

                {bannerUrl && (
                  <div className="mt-5 aspect-[16/9] rounded-xl overflow-hidden border border-stone-200 dark:border-stone-800">
                    <SafeImage
                      src={bannerUrl}
                      alt="Essay banner preview"
                      fallbackLabel="Essay banner"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
              </header>
            )}

            {/* Rendered Markdown Content */}
            {previewHtml ? (
              <div
                className="editorial-prose max-w-2xl"
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            ) : (
              <div className="h-64 flex flex-col items-center justify-center text-center text-stone-400">
                <p className="text-sm font-medium text-stone-500 dark:text-stone-400">
                  Nothing to preview yet
                </p>
                <p className="text-xs mt-1 max-w-xs">
                  Switch to Edit mode and write Markdown to see your rendered essay here.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
