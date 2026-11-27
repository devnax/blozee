'use client';

import {
  Bold,
  Code,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useApp } from './AppProviders';
import { estimateReadingTime, sanitizeHtml, stripHtmlToText, uploadImageToR2 } from '@/lib/sanitize';

interface RichTextEditorProps {
  initialHtml: string;
  onChange: (html: string) => void;
}

export default function RichTextEditor({
  initialHtml,
  onChange,
}: RichTextEditorProps) {
  const { apiFetch } = useApp();
  const editorRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const initializedRef = useRef(false);

  const [wordCount, setWordCount] = useState(0);
  const [readMinutes, setReadMinutes] = useState(1);
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [showImageUrlModal, setShowImageUrlModal] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadError, setUploadError] = useState('');

  useEffect(() => {
    if (editorRef.current && !initializedRef.current) {
      const safe = sanitizeHtml(initialHtml || '<p></p>');
      editorRef.current.innerHTML = safe;
      const text = stripHtmlToText(safe);
      setWordCount(text ? text.split(/\s+/).filter(Boolean).length : 0);
      setReadMinutes(estimateReadingTime(safe));
      initializedRef.current = true;
    }
  }, [initialHtml]);

  const syncContent = () => {
    if (!editorRef.current) return;
    const html = sanitizeHtml(editorRef.current.innerHTML);
    const text = stripHtmlToText(html);
    setWordCount(text ? text.split(/\s+/).filter(Boolean).length : 0);
    setReadMinutes(estimateReadingTime(html));
    onChange(html);
  };

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    const sel = window.getSelection();
    if (sel && savedRangeRef.current) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    } else {
      editorRef.current?.focus();
    }
  };

  const exec = (command: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, value);
    syncContent();
  };

  const insertHtmlAtCursor = (html: string) => {
    restoreSelection();
    editorRef.current?.focus();
    document.execCommand('insertHTML', false, html);
    syncContent();
  };

  const handleInsertLink = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = linkUrl.trim();
    if (!cleaned || !/^https?:\/\//i.test(cleaned)) {
      setUploadError('Please enter a valid https:// or http:// URL.');
      return;
    }
    restoreSelection();
    editorRef.current?.focus();
    document.execCommand('createLink', false, cleaned);
    setShowLinkModal(false);
    setLinkUrl('');
    setUploadError('');
    syncContent();
  };

  const handleImageUpload = async (file: File) => {
    setUploadError('');
    setUploadingImage(true);
    try {
      const uploadedUrl = await uploadImageToR2(file, 'inline', apiFetch, {
        maxWidth: 1400,
      });
      const safeAlt = file.name.replace(/[<>&"']/g, '');
      insertHtmlAtCursor(
        `<figure><img src="${uploadedUrl.replace(/"/g, '&quot;')}" alt="${safeAlt}" /></figure><p><br/></p>`
      );
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleInsertImageUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = imageUrl.trim();
    if (!cleaned || !/^https?:\/\//i.test(cleaned)) {
      setUploadError('Please enter a valid https:// or http:// image URL.');
      return;
    }
    insertHtmlAtCursor(
      `<figure><img src="${cleaned.replace(/"/g, '&quot;')}" alt="Embedded media" /></figure><p><br/></p>`
    );
    setShowImageUrlModal(false);
    setImageUrl('');
    setUploadError('');
  };

  const toolbarButtons = [
    { icon: Undo2, label: 'Undo', action: () => exec('undo') },
    { icon: Redo2, label: 'Redo', action: () => exec('redo') },
    { icon: Heading2, label: 'Heading 2', action: () => exec('formatBlock', '<h2>') },
    { icon: Heading3, label: 'Heading 3', action: () => exec('formatBlock', '<h3>') },
    { icon: Pilcrow, label: 'Paragraph', action: () => exec('formatBlock', '<p>') },
    { icon: Bold, label: 'Bold', action: () => exec('bold') },
    { icon: Italic, label: 'Italic', action: () => exec('italic') },
    { icon: Underline, label: 'Underline', action: () => exec('underline') },
    { icon: Strikethrough, label: 'Strikethrough', action: () => exec('strikeThrough') },
    { icon: List, label: 'Bullet List', action: () => exec('insertUnorderedList') },
    { icon: ListOrdered, label: 'Numbered List', action: () => exec('insertOrderedList') },
    { icon: Quote, label: 'Pull Quote', action: () => exec('formatBlock', '<blockquote>') },
    { icon: Code, label: 'Code Block', action: () => exec('formatBlock', '<pre>') },
    { icon: Minus, label: 'Horizontal Divider', action: () => exec('insertHorizontalRule') },
  ];

  return (
    <div className="border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-[#14161b] overflow-hidden">
      {/* Toolbar */}
      <div className="sticky top-16 z-20 border-b border-stone-200 dark:border-stone-800 bg-stone-50/95 dark:bg-[#101216]/95 backdrop-blur px-3 py-2 flex flex-wrap items-center gap-1">
        {toolbarButtons.map((btn) => {
          const Icon = btn.icon;
          return (
            <button
              key={btn.label}
              type="button"
              title={btn.label}
              aria-label={btn.label}
              onMouseDown={(e) => {
                e.preventDefault();
                btn.action();
              }}
              className="w-8 h-8 inline-flex items-center justify-center rounded-md text-stone-700 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800 transition-colors"
            >
              <Icon className="w-4 h-4" />
            </button>
          );
        })}

        <span className="h-5 w-px bg-stone-200 dark:bg-stone-800 mx-1" />

        <button
          type="button"
          title="Insert Link"
          aria-label="Insert Link"
          onMouseDown={(e) => {
            e.preventDefault();
            saveSelection();
            setShowLinkModal((v) => !v);
            setShowImageUrlModal(false);
          }}
          className="w-8 h-8 inline-flex items-center justify-center rounded-md text-stone-700 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-800 transition-colors"
        >
          <Link2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          disabled={uploadingImage}
          title="Upload Inline Image"
          aria-label="Upload Inline Image"
          onMouseDown={(e) => {
            e.preventDefault();
            saveSelection();
            fileInputRef.current?.click();
          }}
          className="px-2.5 h-8 inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-200/70 dark:hover:bg-stone-800 disabled:opacity-50 transition-colors whitespace-nowrap"
        >
          <ImagePlus className="w-4 h-4" />
          <span>{uploadingImage ? 'Uploading...' : 'Upload Image'}</span>
        </button>

        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            saveSelection();
            setShowImageUrlModal((v) => !v);
            setShowLinkModal(false);
          }}
          className="px-2.5 h-8 inline-flex items-center rounded-md text-xs font-medium text-stone-600 dark:text-stone-400 hover:bg-stone-200/70 dark:hover:bg-stone-800 transition-colors whitespace-nowrap"
        >
          Image URL
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleImageUpload(file);
            e.target.value = '';
          }}
        />

        <div className="ml-auto flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400 tabular-nums px-2">
          <span>{wordCount} words</span>
          <span aria-hidden="true">·</span>
          <span>{readMinutes} min read</span>
        </div>
      </div>

      {showLinkModal && (
        <form
          onSubmit={handleInsertLink}
          className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#101216] px-4 py-2.5 flex flex-wrap items-center gap-2"
        >
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://example.com"
            className="flex-1 min-w-[200px] px-3 py-1.5 text-sm rounded-md border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#14161b] text-stone-900 dark:text-stone-100"
            required
          />
          <button
            type="submit"
            className="px-3 py-1.5 text-xs font-semibold rounded-md bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900"
          >
            Apply Link
          </button>
          <button
            type="button"
            onClick={() => setShowLinkModal(false)}
            className="px-2.5 py-1.5 text-xs text-stone-500 hover:text-stone-900 dark:hover:text-stone-100"
          >
            Cancel
          </button>
        </form>
      )}

      {showImageUrlModal && (
        <form
          onSubmit={handleInsertImageUrl}
          className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#101216] px-4 py-2.5 flex flex-wrap items-center gap-2"
        >
          <input
            type="url"
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            placeholder="https://example.com/photo.jpg"
            className="flex-1 min-w-[200px] px-3 py-1.5 text-sm rounded-md border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#14161b] text-stone-900 dark:text-stone-100"
            required
          />
          <button
            type="submit"
            className="px-3 py-1.5 text-xs font-semibold rounded-md bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900"
          >
            Insert Image
          </button>
          <button
            type="button"
            onClick={() => setShowImageUrlModal(false)}
            className="px-2.5 py-1.5 text-xs text-stone-500 hover:text-stone-900 dark:hover:text-stone-100"
          >
            Cancel
          </button>
        </form>
      )}

      {uploadError && (
        <div className="px-4 py-2 text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900">
          {uploadError}
        </div>
      )}

      {/* Editable Canvas */}
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={syncContent}
        onBlur={syncContent}
        data-placeholder="Begin writing your essay..."
        className="editor-surface editorial-prose min-h-[420px] px-6 sm:px-10 py-8 focus:outline-none"
      />
    </div>
  );
}
