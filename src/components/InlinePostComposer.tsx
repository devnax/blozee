'use client';

import {
  BarChart2,
  Briefcase,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  FileText,
  FileUp,
  Globe,
  GraduationCap,
  HelpCircle,
  ImagePlus,
  LayoutGrid,
  ListCollapse,
  Loader2,
  Lock,
  MessageSquareText,
  Pencil,
  PieChart,
  Plus,
  Send,
  ShoppingBag,
  Tag,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import AmbientMediaFrame from '@/components/AmbientMediaFrame';
import EditorialVideoPlayer from '@/components/EditorialVideoPlayer';
import ImageEditorModal from '@/components/ImageEditorModal';
import LexicalPostEditor, {
  type LexicalPostEditorHandle,
} from '@/components/LexicalPostEditor';
import { ComparisonBlock, ProductCarouselBlock } from '@/components/PostTemplateRenderer';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ScheduleDateTimePicker } from '@/components/ui/date-time-picker';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { PostTemplateType, PostVisibility } from '@/lib/constants';
import { markdownToHtml } from '@/lib/markdown';
import {
  extractHashtagsFromText,
  extractMentionsFromText,
  uploadImageToR2,
  uploadMediaFileToServer,
} from '@/lib/sanitize';
import type {
  BlogPost,
  FollowConnectionUser,
  JobPostData,
  PostAudioItem,
  PostChartData,
  PostChartType,
  PostComparisonItem,
  PostDocumentItem,
  PostMediaItem,
  PostMediaLayout,
  PostQaItem,
  PostQuizData,
  PostTemplateData,
  ProductItem,
} from '@/lib/types';

export interface ComposerTopicPayload {
  title: string;
  contentHtml: string;
  templateType: PostTemplateType;
  templateData: PostTemplateData;
}

export interface EmbeddedComposerValue {
  bodyText: string;
  templateType: PostTemplateType;
  templateData: PostTemplateData;
}

interface InlinePostComposerProps {
  mode?: 'feed' | 'embedded' | 'topic';
  hideCourseTemplate?: boolean;
  defaultExpanded?: boolean;
  initialTemplate?: 'post' | 'product' | 'article' | 'course' | 'jobs';
  lockedTemplate?: 'post' | 'product' | 'jobs';
  expandTrigger?: number;
  editPost?: BlogPost | null;
  onCreated?: (post: BlogPost) => void;
  onUpdated?: (post: BlogPost) => void;
  onCancelEdit?: () => void;
  onEmbeddedChange?: (val: EmbeddedComposerValue) => void;
  onSubmitTopic?: (topic: ComposerTopicPayload) => void;
  onCancelTopic?: () => void;
}

function htmlToEditableText(html: string): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function htmlToMarkdown(html: string): string {
  if (!html) return '';
  let md = html;
  // Code blocks <pre><code class="language-ts">...</code></pre>
  md = md.replace(
    /<pre[^>]*>\s*<code(?:[^>]*class="[^"]*language-([a-zA-Z0-9_-]+)[^"]*"[^>]*)?>([\s\S]*?)<\/code>\s*<\/pre>/gi,
    (_m, lang, code) => `\n\`\`\`${lang || ''}\n${code}\n\`\`\`\n`
  );
  md = md.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, '\n```\n$1\n```\n');
  // Headings
  md = md.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n');
  md = md.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n## $1\n');
  md = md.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n### $1\n');
  md = md.replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, '\n#### $1\n');
  // Blockquotes
  md = md.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner) =>
    inner
      .replace(/<\/?p[^>]*>/gi, '\n')
      .trim()
      .split('\n')
      .map((line: string) => `> ${line.trim()}`)
      .join('\n') + '\n'
  );
  // Lists
  md = md.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '- $1\n');
  md = md.replace(/<\/?(?:ul|ol)[^>]*>/gi, '\n');
  // Inline formatting
  md = md.replace(/<(?:strong|b)[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, '**$1**');
  md = md.replace(/<(?:em|i)[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, '*$1*');
  md = md.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`');
  md = md.replace(
    /<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi,
    '[$2]($1)'
  );
  md = md.replace(/<hr\s*\/?>/gi, '\n---\n');
  md = md.replace(/<br\s*\/?>/gi, '\n');
  md = md.replace(/<\/p>/gi, '\n\n');
  md = md.replace(/<[^>]+>/g, '');
  return md
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function looksLikeMarkdown(text: string): boolean {
  if (!text || text.trim().length < 3) return false;
  return (
    /^#{1,6}\s+\S/m.test(text) ||
    /\*\*[^*\n]+\*\*/.test(text) ||
    /__[^_\n]+__/.test(text) ||
    /```[\s\S]*```/.test(text) ||
    /`[^`\n]+`/.test(text) ||
    /\[[^\]]+\]\([^)]+\)/.test(text) ||
    /^>\s+\S/m.test(text) ||
    /^(?:[-*+]|\d+\.)\s+\S/m.test(text) ||
    /^\|.+\|$/m.test(text)
  );
}

function renderComposerHighlightedText(text: string) {
  if (!text) return null;
  const parts = text.split(/(#[a-zA-Z0-9_]{2,32})/g);
  return (
    <>
      {parts.map((part, idx) =>
        /^#[a-zA-Z0-9_]{2,32}$/.test(part) ? (
          <span
            key={idx}
            className="text-stone-950 dark:text-white"
            style={{
              textShadow: '0.45px 0 0 currentColor, -0.45px 0 0 currentColor',
            }}
          >
            {part}
          </span>
        ) : (
          <span key={idx}>{part}</span>
        )
      )}
      {text.endsWith('\n') ? '\n' : null}
    </>
  );
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function plainTextToParagraphHtml(text: string): string {
  const cleaned = text.trim();
  if (!cleaned) return '';
  return cleaned
    .split(/\n{2,}/)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, '<br />')}</p>`)
    .join('');
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function InlinePostComposer({
  mode = 'feed',
  hideCourseTemplate = false,
  defaultExpanded = false,
  initialTemplate = 'post',
  lockedTemplate,
  expandTrigger = 0,
  editPost = null,
  onCreated,
  onUpdated,
  onCancelEdit,
  onEmbeddedChange,
  onSubmitTopic,
  onCancelTopic,
}: InlinePostComposerProps) {
  const router = useRouter();
  const { user, apiFetch, resolveMediaUrl } = useApp();

  const [expanded, setExpanded] = useState(
    defaultExpanded || mode === 'embedded' || mode === 'topic'
  );
  const [template, setTemplate] = useState<
    'post' | 'product' | 'article' | 'course' | 'jobs'
  >(lockedTemplate || initialTemplate);

  // Visibility & Schedule
  const [visibility, setVisibility] = useState<PostVisibility>('public');
  const [visibilityMenuOpen, setVisibilityMenuOpen] = useState(false);
  const [allowedUserIds, setAllowedUserIds] = useState<number[]>([]);

  const [scheduledAt, setScheduledAt] = useState('');

  // Connections for @mentions & Specific User visibility
  const [connections, setConnections] = useState<FollowConnectionUser[]>([]);
  const [connectionsLoaded, setConnectionsLoaded] = useState(false);

  // Common post/product Lexical input + mention autocomplete
  const [bodyText, setBodyText] = useState('');
  const [bodyHtml, setBodyHtml] = useState('');
  const [bodyMarkdown, setBodyMarkdown] = useState('');
  const [editorHydration, setEditorHydration] = useState<{
    key: number;
    content: string;
    isHtml: boolean;
  }>({ key: 0, content: '', isHtml: false });
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [topicTitle, setTopicTitle] = useState('');
  const lexicalEditorRef = useRef<LexicalPostEditorHandle>(null);

  const [linkPreview, setLinkPreview] = useState<{
    url: string;
    domain: string;
    title: string;
    description: string;
    image: string;
  } | null>(null);
  const [dismissedPreviewUrl, setDismissedPreviewUrl] = useState<string | null>(null);

  // Post template 9 attachment states (each builder toggles independently)
  const [mediaItems, setMediaItems] = useState<PostMediaItem[]>([]);
  const [mediaLayout, setMediaLayout] = useState<PostMediaLayout>('grid');
  const [mediaCarouselIdx, setMediaCarouselIdx] = useState(0);
  const [layoutPickerOpen, setLayoutPickerOpen] = useState(false);
  const [editingMediaIdx, setEditingMediaIdx] = useState<number | null>(null);
  const localMediaUrlMapRef = useRef<Map<string, string>>(new Map());
  const [audioItems, setAudioItems] = useState<PostAudioItem[]>([]);
  const [documents, setDocuments] = useState<PostDocumentItem[]>([]);

  const [pollEnabled, setPollEnabled] = useState(false);
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);

  const [chart, setChart] = useState<PostChartData>({
    chartType: 'bar',
    title: '',
    labels: ['Q1', 'Q2', 'Q3'],
    values: [40, 75, 55],
  });
  const [chartEnabled, setChartEnabled] = useState(false);

  const [quiz, setQuiz] = useState<PostQuizData>({
    title: '',
    mode: 'single',
    questions: [{ question: '', options: ['', ''], correctIndices: [0] }],
  });
  const [quizEnabled, setQuizEnabled] = useState(false);

  const [qaEnabled, setQaEnabled] = useState(false);
  const [qaItems, setQaItems] = useState<PostQaItem[]>([]);
  const [comparisonEnabled, setComparisonEnabled] = useState(false);
  const [comparisonItems, setComparisonItems] = useState<PostComparisonItem[]>([]);
  const [editingComparisonIdx, setEditingComparisonIdx] = useState<number | null>(null);
  const compareTargetSlotRef = useRef<number | null>(null);

  // Product template states + Add Product Dialog
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [productDialogOpen, setProductDialogOpen] = useState(false);
  const [editingProductIdx, setEditingProductIdx] = useState<number | null>(null);
  const [editingProductImage, setEditingProductImage] = useState(false);
  const [prodDraft, setProdDraft] = useState<ProductItem>({
    imageUrl: '',
    title: '',
    price: '',
    originalPrice: '',
    description: '',
    productUrl: '',
  });

  // Inline Article states (used when mode === 'embedded' | 'topic')
  const [articleMarkdown, setArticleMarkdown] = useState('');
  const [articlePreview, setArticlePreview] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [tagInputOpen, setTagInputOpen] = useState(false);
  const [tagInput, setTagInput] = useState('');

  // Jobs template states
  const [jobDraft, setJobDraft] = useState<JobPostData>({
    jobTitle: '',
    subtitle: '',
    company: '',
    location: '',
    jobType: 'Full-time',
    workMode: 'Remote',
    salaryRange: '',
    experienceLevel: '',
    applyUrl: '',
    applyEmail: '',
    deadline: '',
    descriptionMarkdown: '',
  });
  const [jobPreviewMd, setJobPreviewMd] = useState(false);

  // Uploading & submitting states
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [draftPostId, setDraftPostId] = useState<number | null>(null);
  const draftPostIdRef = useRef<number | null>(null);
  const draftSavingRef = useRef(false);
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const [discardingDraft, setDiscardingDraft] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Hidden file input refs & schedule refs
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const compareInputRef = useRef<HTMLInputElement>(null);
  const productImageInputRef = useRef<HTMLInputElement>(null);


  // Load user's followers & following once when expanded
  useEffect(() => {
    if (!expanded || !user || connectionsLoaded) return;
    setConnectionsLoaded(true);
    void apiFetch(`/api/users/${user.id}/connections`)
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            followers?: FollowConnectionUser[];
            following?: FollowConnectionUser[];
          } | null
        ) => {
          if (!data) return;
          const map = new Map<number, FollowConnectionUser>();
          for (const person of [...(data.followers || []), ...(data.following || [])]) {
            if (person.id !== user.id) map.set(person.id, person);
          }
          setConnections(Array.from(map.values()));
        }
      )
      .catch(() => {});
  }, [apiFetch, connectionsLoaded, expanded, user]);

  // Build current templateData snapshot
  const buildTemplatePayload = useCallback((): {
    templateType: PostTemplateType;
    templateData: PostTemplateData;
    contentHtml: string;
    title: string;
    subtitle: string;
  } => {
    if (template === 'product') {
      return {
        templateType: 'product',
        templateData: { products },
        contentHtml: bodyHtml || plainTextToParagraphHtml(bodyText),
        title: topicTitle.trim(),
        subtitle: '',
      };
    }

    if (template === 'jobs') {
      const descriptionSource =
        bodyMarkdown.trim() || bodyText.trim() || jobDraft.descriptionMarkdown;
      const contentHtml =
        bodyHtml ||
        (descriptionSource
          ? markdownToHtml(descriptionSource)
          : plainTextToParagraphHtml(jobDraft.subtitle || jobDraft.jobTitle));
      return {
        templateType: 'jobs',
        templateData: {
          job: {
            ...jobDraft,
            descriptionMarkdown: descriptionSource,
          },
        },
        contentHtml,
        title: jobDraft.jobTitle.trim(),
        subtitle: jobDraft.subtitle?.trim() || jobDraft.company?.trim() || '',
      };
    }

    if (template === 'article') {
      const mdHtml = markdownToHtml(articleMarkdown);
      return {
        templateType: 'article',
        templateData: {},
        contentHtml: mdHtml,
        title: topicTitle.trim() || articleMarkdown.split('\n')[0]?.replace(/^#+\s*/, '').trim() || 'Article',
        subtitle: '',
      };
    }

    // Default 'post' template (and 'course' fallback in topic mode)
    const td: PostTemplateData = {};
    if (mediaItems.length > 0) {
      td.media = mediaItems;
      td.mediaLayout = mediaLayout;
    }
    if (audioItems.length > 0) td.audios = audioItems;
    if (documents.length > 0) td.documents = documents;
    const validPollOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (pollEnabled && validPollOpts.length >= 2) {
      td.pollOptions = validPollOpts;
    }
    if (chartEnabled && chart.labels.length >= 2) {
      td.chart = chart;
    }
    if (quizEnabled) {
      const validQs = quiz.questions.filter(
        (q) => q.question.trim() && q.options.filter((o) => o.trim()).length >= 2
      );
      if (validQs.length > 0) {
        td.quiz = {
          ...quiz,
          questions: validQs.map((q) => ({
            ...q,
            options: q.options.map((o) => o.trim()).filter(Boolean),
          })),
        };
      }
    }
    const validQa = qaItems.filter((q) => q.question.trim() && q.answer.trim());
    if (qaEnabled && validQa.length > 0) td.qaItems = validQa;
    if (comparisonItems.length >= 2) td.comparison = comparisonItems;

    return {
      templateType: 'post',
      templateData: td,
      contentHtml: bodyHtml || plainTextToParagraphHtml(bodyText),
      title: topicTitle.trim(),
      subtitle: '',
    };
  }, [
    articleMarkdown,
    audioItems,
    bodyHtml,
    bodyMarkdown,
    bodyText,
    chart,
    chartEnabled,
    comparisonItems,
    documents,
    jobDraft,
    mediaItems,
    mediaLayout,
    pollEnabled,
    pollOptions,
    products,
    qaEnabled,
    qaItems,
    quiz,
    quizEnabled,
    template,
    topicTitle,
  ]);

  // Sync changes upward when embedded inside Course Builder
  useEffect(() => {
    if (mode !== 'embedded' || !onEmbeddedChange) return;
    const built = buildTemplatePayload();
    onEmbeddedChange({
      bodyText: template === 'article' ? articleMarkdown : bodyText,
      templateType: built.templateType,
      templateData: built.templateData,
    });
  }, [articleMarkdown, bodyText, buildTemplatePayload, mode, onEmbeddedChange, template]);

  const mentionSuggestions = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return connections
      .filter(
        (c) =>
          (c.username && c.username.toLowerCase().includes(q)) ||
          c.displayName.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [connections, mentionQuery]);

  const detectedHashtags = useMemo(() => extractHashtagsFromText(bodyText), [bodyText]);

  const detectedUrl = useMemo(() => {
    const match = bodyText.match(/https?:\/\/[^\s<>"')]+/i);
    return match ? match[0].replace(/[.,!?;:]+$/, '') : null;
  }, [bodyText]);

  useEffect(() => {
    if (!expanded || !detectedUrl || detectedUrl === dismissedPreviewUrl) {
      if (!detectedUrl) setLinkPreview(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/link-preview?url=${encodeURIComponent(detectedUrl)}`
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json().catch(() => ({}))) as {
          preview?: {
            url: string;
            domain: string;
            title: string;
            description: string;
            image: string;
          };
        };
        if (!cancelled && data.preview) {
          setLinkPreview(data.preview);
        }
      } catch {
        // Ignore link preview fetch errors
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [detectedUrl, dismissedPreviewUrl, expanded]);

  const insertMention = (person: FollowConnectionUser) => {
    const handle = person.username || person.displayName.toLowerCase().replace(/[^a-z0-9]+/g, '');
    lexicalEditorRef.current?.insertMention(handle);
    setMentionQuery(null);
    setTimeout(() => lexicalEditorRef.current?.focus(), 10);
  };

  const handleAddTag = () => {
    const cleaned = tagInput.trim().replace(/^#+/, '').toLowerCase().slice(0, 32);
    if (!cleaned) return;
    if (!tags.includes(cleaned) && tags.length < 5) {
      setTags((prev) => [...prev, cleaned]);
    }
    setTagInput('');
  };

  const ensureAuthForExpand = (): boolean => {
    setError('');
    setNotice('');
    if (!user) {
      router.push('/auth?mode=login');
      return false;
    }
    if (!user.emailVerified && mode === 'feed') {
      setNotice('Verify your email in Settings to publish posts.');
      return false;
    }
    return true;
  };

  const handleSelectTemplate = (
    next: 'post' | 'product' | 'article' | 'course' | 'jobs'
  ) => {
    if (lockedTemplate && next !== lockedTemplate) return;
    if (mode === 'feed') {
      if (next === 'article') {
        if (!ensureAuthForExpand()) return;
        setTemplate('post');
        setExpanded(true);
        setTimeout(() => lexicalEditorRef.current?.focus(), 40);
        return;
      }
      if (next === 'course') {
        router.push('/course/publish');
        return;
      }
      if (!ensureAuthForExpand()) return;
      setTemplate(next);
      setExpanded(true);
      return;
    }

    if (mode === 'embedded' && next === 'course') return;
    setTemplate(next);
    setExpanded(true);
  };

  // File upload handlers
  const handleMediaFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError('');
    setUploading(true);
    try {
      const nextItems: PostMediaItem[] = [];
      for (const file of Array.from(files).slice(0, 6)) {
        if (file.type.startsWith('image/')) {
          const url = await uploadImageToR2(file, 'inline', apiFetch);
          localMediaUrlMapRef.current.set(url, URL.createObjectURL(file));
          nextItems.push({ url, kind: 'image', name: file.name });
        } else if (file.type.startsWith('video/')) {
          const uploaded = await uploadMediaFileToServer(file, 'media', apiFetch);
          localMediaUrlMapRef.current.set(uploaded.url, URL.createObjectURL(file));
          nextItems.push({ url: uploaded.url, kind: 'video', name: uploaded.name });
        }
      }
      if (nextItems.length > 0) {
        setMediaItems((prev) => [...prev, ...nextItems].slice(0, 12));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload media.');
    } finally {
      setUploading(false);
      if (mediaInputRef.current) mediaInputRef.current.value = '';
    }
  };

  const handleAudioFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError('');
    setUploading(true);
    try {
      const nextAudios: PostAudioItem[] = [];
      for (const file of Array.from(files).slice(0, 6)) {
        const uploaded = await uploadMediaFileToServer(file, 'media', apiFetch);
        nextAudios.push({
          url: uploaded.url,
          title: file.name.replace(/\.[^.]+$/, ''),
          name: uploaded.name,
        });
      }
      if (nextAudios.length > 0) {
        setAudioItems((prev) => [...prev, ...nextAudios].slice(0, 8));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload audio.');
    } finally {
      setUploading(false);
      if (audioInputRef.current) audioInputRef.current.value = '';
    }
  };

  const handleDocumentFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError('');
    setUploading(true);
    try {
      const nextDocs: PostDocumentItem[] = [];
      for (const file of Array.from(files).slice(0, 4)) {
        const uploaded = await uploadMediaFileToServer(file, 'documents', apiFetch);
        nextDocs.push({
          url: uploaded.url,
          name: uploaded.name,
          mimeType: uploaded.contentType,
          sizeBytes: uploaded.size,
        });
      }
      setDocuments((prev) => [...prev, ...nextDocs].slice(0, 8));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload document.');
    } finally {
      setUploading(false);
      if (docInputRef.current) docInputRef.current.value = '';
    }
  };

  const handleComparisonFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError('');
    setUploading(true);
    const targetSlot = compareTargetSlotRef.current;
    compareTargetSlotRef.current = null;
    try {
      const uploadedList: Array<{ url: string }> = [];
      const maxFiles = targetSlot !== null && files.length === 1 ? 1 : 3;
      for (const file of Array.from(files).slice(0, maxFiles)) {
        const localUrl = URL.createObjectURL(file);
        const url = await uploadImageToR2(file, 'inline', apiFetch);
        localMediaUrlMapRef.current.set(url, localUrl);
        uploadedList.push({ url });
      }
      if (uploadedList.length > 0) {
        setComparisonItems((prev) => {
          const next = [...prev];
          if (targetSlot !== null && uploadedList.length === 1) {
            const defaultLabel =
              targetSlot === 0 ? 'Before' : targetSlot === 1 ? 'After' : 'Option 3';
            if (targetSlot < next.length) {
              next[targetSlot] = {
                imageUrl: uploadedList[0].url,
                label: next[targetSlot].label || defaultLabel,
              };
            } else {
              next.push({
                imageUrl: uploadedList[0].url,
                label: defaultLabel,
              });
            }
          } else {
            for (const item of uploadedList) {
              if (next.length >= 3) break;
              next.push({
                imageUrl: item.url,
                label:
                  next.length === 0 ? 'Before' : next.length === 1 ? 'After' : 'Option 3',
              });
            }
          }
          return next.slice(0, 3);
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload comparison image.');
    } finally {
      setUploading(false);
      if (compareInputRef.current) compareInputRef.current.value = '';
    }
  };

  const handleProductImageUpload = async (file: File | null) => {
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const localUrl = URL.createObjectURL(file);
      const url = await uploadImageToR2(file, 'inline', apiFetch);
      localMediaUrlMapRef.current.set(url, localUrl);
      setProdDraft((prev) => ({ ...prev, imageUrl: url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload product image.');
    } finally {
      setUploading(false);
      if (productImageInputRef.current) productImageInputRef.current.value = '';
    }
  };

  const resolveEditableImageSrc = (rawUrl: string) => {
    const local = localMediaUrlMapRef.current.get(rawUrl);
    if (local) return local;
    const match = rawUrl.match(/\/((?:avatars|banners|covers|inline)\/[^?#]+)/);
    if (match?.[1]) return `/api/media/${match[1]}`;
    return resolveMediaUrl(rawUrl);
  };

  const handleSaveProductDialog = () => {
    if (!prodDraft.title.trim() || !prodDraft.price.trim()) {
      setError('Product title and price are required.');
      return;
    }
    setError('');
    const item: ProductItem = {
      imageUrl: prodDraft.imageUrl.trim(),
      title: prodDraft.title.trim(),
      price: prodDraft.price.trim(),
      originalPrice: prodDraft.originalPrice?.trim() || '',
      description: prodDraft.description?.trim() || '',
      productUrl: prodDraft.productUrl?.trim() || '',
    };
    if (editingProductIdx !== null) {
      setProducts((prev) => prev.map((p, i) => (i === editingProductIdx ? item : p)));
    } else {
      setProducts((prev) => [...prev, item].slice(0, 12));
    }
    setEditingProductIdx(null);
    setProdDraft({
      imageUrl: '',
      title: '',
      price: '',
      originalPrice: '',
      description: '',
      productUrl: '',
    });
    setProductDialogOpen(false);
  };

  const resetForm = () => {
    setBodyText('');
    setBodyHtml('');
    setBodyMarkdown('');
    setLinkPreview(null);
    setDismissedPreviewUrl(null);
    setEditorHydration((prev) => ({ key: prev.key + 1, content: '', isHtml: false }));
    setTopicTitle('');
    setMediaItems([]);
    setMediaLayout('grid');
    setMediaCarouselIdx(0);
    setLayoutPickerOpen(false);
    setEditingMediaIdx(null);
    setAudioItems([]);
    setDocuments([]);
    setPollEnabled(false);
    setPollOptions(['', '']);
    setChartEnabled(false);
    setQuizEnabled(false);
    setQuiz({
      title: '',
      mode: 'single',
      questions: [{ question: '', options: ['', ''], mode: 'single', correctIndices: [0] }],
    });
    setQaEnabled(false);
    setQaItems([]);
    setComparisonEnabled(false);
    setComparisonItems([]);
    setProducts([]);
    setArticleMarkdown('');
    setTags([]);
    setJobDraft({
      jobTitle: '',
      subtitle: '',
      company: '',
      location: '',
      jobType: 'Full-time',
      workMode: 'Remote',
      salaryRange: '',
      experienceLevel: '',
      applyUrl: '',
      applyEmail: '',
      deadline: '',
      descriptionMarkdown: '',
    });
    setScheduledAt('');
    setVisibility('public');
    setAllowedUserIds([]);
    draftPostIdRef.current = null;
    setDraftPostId(null);
    setError('');
    setTemplate(lockedTemplate || (initialTemplate === 'course' ? 'post' : initialTemplate));
  };

  const prevEditPostIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (expandTrigger > 0) {
      if (!ensureAuthForExpand()) return;
      setExpanded(true);
      setTimeout(() => lexicalEditorRef.current?.focus(), 40);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandTrigger]);

  useEffect(() => {
    if (!editPost) {
      if (prevEditPostIdRef.current !== null) {
        prevEditPostIdRef.current = null;
        resetForm();
        setExpanded(defaultExpanded || mode === 'embedded' || mode === 'topic');
      }
      return;
    }

    prevEditPostIdRef.current = editPost.id;
    const td = editPost.templateData || {};
    const nextTemplate =
      editPost.templateType === 'product'
        ? 'product'
        : editPost.templateType === 'jobs'
          ? 'jobs'
          : 'post';
    setTemplate(nextTemplate);
    const rawContent = editPost.content || '';
    const rawLooksLikeHtml =
      /<[a-z][\s\S]*>/i.test(rawContent) && !looksLikeMarkdown(rawContent);
    const hydratedContent =
      nextTemplate === 'jobs' && td.job?.descriptionMarkdown
        ? td.job.descriptionMarkdown
        : editPost.contentType === 'markdown' && rawContent && !rawLooksLikeHtml
          ? rawContent
          : editPost.contentHtml || rawContent;
    const hydratedIsHtml =
      !(nextTemplate === 'jobs' && td.job?.descriptionMarkdown) &&
      !(editPost.contentType === 'markdown' && rawContent && !rawLooksLikeHtml) &&
      /<[a-z][\s\S]*>/i.test(hydratedContent);
    setBodyText(htmlToEditableText(editPost.contentHtml || rawContent));
    setBodyHtml(editPost.contentHtml || '');
    setBodyMarkdown(
      editPost.contentType === 'markdown' && rawContent && !rawLooksLikeHtml
        ? rawContent
        : ''
    );
    setEditorHydration((prev) => ({
      key: prev.key + 1,
      content: hydratedContent,
      isHtml: hydratedIsHtml,
    }));
    setTopicTitle(editPost.title || '');
    setTags(Array.isArray(editPost.tags) ? editPost.tags : []);
    setVisibility(editPost.visibility || 'public');
    setAllowedUserIds(
      Array.isArray(editPost.allowedUserIds) ? editPost.allowedUserIds : []
    );
    setScheduledAt(editPost.scheduledAt ? editPost.scheduledAt.slice(0, 16) : '');
    setMediaItems(Array.isArray(td.media) ? td.media : []);
    setMediaLayout(td.mediaLayout || 'grid');
    setMediaCarouselIdx(0);
    setAudioItems(Array.isArray(td.audios) ? td.audios : []);
    setDocuments(Array.isArray(td.documents) ? td.documents : []);

    const pollOpts = Array.isArray(td.pollOptions) ? td.pollOptions : [];
    setPollEnabled(pollOpts.length >= 2);
    setPollOptions(pollOpts.length >= 2 ? pollOpts : ['', '']);

    if (td.chart) {
      setChartEnabled(true);
      setChart(td.chart);
    } else {
      setChartEnabled(false);
    }

    if (td.quiz) {
      setQuizEnabled(true);
      setQuiz(td.quiz);
    } else {
      setQuizEnabled(false);
    }

    const qas = Array.isArray(td.qaItems) ? td.qaItems : [];
    setQaEnabled(qas.length > 0);
    setQaItems(qas);

    const comps = Array.isArray(td.comparison) ? td.comparison : [];
    setComparisonEnabled(comps.length >= 2);
    setComparisonItems(comps);

    setProducts(Array.isArray(td.products) ? td.products : []);
    if (td.job) {
      setJobDraft({
        jobTitle: td.job.jobTitle || '',
        subtitle: td.job.subtitle || '',
        company: td.job.company || '',
        location: td.job.location || '',
        jobType: td.job.jobType || 'Full-time',
        workMode: td.job.workMode || 'Remote',
        salaryRange: td.job.salaryRange || '',
        experienceLevel: td.job.experienceLevel || '',
        applyUrl: td.job.applyUrl || '',
        applyEmail: td.job.applyEmail || '',
        deadline: td.job.deadline || '',
        descriptionMarkdown: td.job.descriptionMarkdown || '',
      });
    }
    draftPostIdRef.current = null;
    setDraftPostId(null);
    setError('');
    setExpanded(true);
  }, [editPost, defaultExpanded, mode]);

  const deleteServerFiles = useCallback(
    async (urls: Array<string | undefined | null>) => {
      const cleanUrls = Array.from(
        new Set(urls.map((u) => (u || '').trim()).filter(Boolean))
      );
      if (cleanUrls.length === 0) return;
      try {
        await apiFetch('/api/upload', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ urls: cleanUrls }),
        });
      } catch {
        // Ignore network errors during cleanup
      }
    },
    [apiFetch]
  );

  const hasDraftContent = useMemo(() => {
    return (
      bodyText.trim().length > 0 ||
      mediaItems.length > 0 ||
      audioItems.length > 0 ||
      documents.length > 0 ||
      (pollEnabled && pollOptions.some((o) => o.trim().length > 0)) ||
      chartEnabled ||
      quizEnabled ||
      (qaEnabled && qaItems.some((q) => q.question.trim() || q.answer.trim())) ||
      comparisonItems.length > 0 ||
      products.length > 0 ||
      (template === 'jobs' && jobDraft.jobTitle.trim().length > 0)
    );
  }, [
    audioItems.length,
    bodyText,
    chartEnabled,
    comparisonItems.length,
    documents.length,
    jobDraft.jobTitle,
    mediaItems.length,
    pollEnabled,
    pollOptions,
    products.length,
    qaEnabled,
    qaItems,
    quizEnabled,
    template,
  ]);

  // Auto-save draft while user writes or uploads media in feed mode
  useEffect(() => {
    if (
      editPost ||
      mode !== 'feed' ||
      !expanded ||
      !user ||
      !user.emailVerified ||
      submitting ||
      discardingDraft ||
      !hasDraftContent
    ) {
      if (
        mode === 'feed' &&
        expanded &&
        !submitting &&
        !discardingDraft &&
        !hasDraftContent &&
        draftPostIdRef.current !== null
      ) {
        const emptyDraftId = draftPostIdRef.current;
        draftPostIdRef.current = null;
        setDraftPostId(null);
        void apiFetch(`/api/posts/${emptyDraftId}`, { method: 'DELETE' }).catch(() => {});
      }
      return;
    }

    const timer = setTimeout(async () => {
      if (draftSavingRef.current) return;
      const built = buildTemplatePayload();
      const hasTemplateData = Object.keys(built.templateData).length > 0;
      if (!built.title && !built.contentHtml && !hasTemplateData) return;

      draftSavingRef.current = true;
      try {
        const mergedTags = Array.from(new Set([...tags, ...detectedHashtags])).slice(0, 5);
        const mentions = extractMentionsFromText(bodyText);
        const payload = {
          title: built.title,
          subtitle: built.subtitle,
          contentType: 'text',
          content: built.contentHtml,
          contentHtml: built.contentHtml,
          category: template === 'jobs' ? 'Business' : '',
          tags: mergedTags,
          status: 'draft',
          visibility,
          allowedUserIds: visibility === 'specific' ? allowedUserIds : [],
          scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null,
          mentions,
          type:
            built.templateType === 'product'
              ? 'product'
              : built.templateType === 'jobs'
                ? 'job'
                : built.templateType === 'article'
                  ? 'article'
                  : built.templateType === 'course'
                    ? 'course'
                    : 'feed',
          templateType: built.templateType,
          templateData: built.templateData,
        };

        const existingId = draftPostIdRef.current;
        const res = await apiFetch(
          existingId ? `/api/posts/${existingId}` : '/api/posts',
          {
            method: existingId ? 'PATCH' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }
        );
        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as { post?: BlogPost };
          if (!existingId && data.post?.id) {
            draftPostIdRef.current = data.post.id;
            setDraftPostId(data.post.id);
          }
        }
      } catch {
        // Ignore background draft save failures
      } finally {
        draftSavingRef.current = false;
      }
    }, 900);

    return () => clearTimeout(timer);
  }, [
    allowedUserIds,
    apiFetch,
    bodyText,
    buildTemplatePayload,
    detectedHashtags,
    discardingDraft,
    editPost,
    expanded,
    hasDraftContent,
    mode,
    scheduledAt,
    submitting,
    tags,
    template,
    user,
    visibility,
  ]);

  // Warn before refreshing/leaving when composing or editing, and delete auto-draft if user confirms refresh
  useEffect(() => {
    const hasUnsavedSession =
      mode === 'feed' &&
      expanded &&
      !submitting &&
      !discardingDraft &&
      (draftPostIdRef.current !== null || hasDraftContent || Boolean(editPost));
    if (!hasUnsavedSession) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };

    const handlePageHide = () => {
      if (editPost) return;
      const draftId = draftPostIdRef.current;
      if (draftId !== null) {
        draftPostIdRef.current = null;
        void fetch(`/api/posts/${draftId}`, {
          method: 'DELETE',
          credentials: 'include',
          keepalive: true,
        }).catch(() => {});
      }
      const urlsToDelete = Array.from(
        new Set(
          [
            ...mediaItems.map((m) => m.url),
            ...audioItems.map((a) => a.url),
            ...documents.map((d) => d.url),
            ...comparisonItems.map((c) => c.imageUrl),
            ...products.map((p) => p.imageUrl),
            prodDraft.imageUrl,
          ]
            .map((u) => (u || '').trim())
            .filter(Boolean)
        )
      );
      if (urlsToDelete.length > 0) {
        void fetch('/api/upload', {
          method: 'DELETE',
          credentials: 'include',
          keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ urls: urlsToDelete }),
        }).catch(() => {});
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [
    audioItems,
    comparisonItems,
    discardingDraft,
    documents,
    editPost,
    expanded,
    hasDraftContent,
    mediaItems,
    mode,
    prodDraft.imageUrl,
    products,
    submitting,
  ]);

  const handleRequestClose = () => {
    if (editPost) {
      resetForm();
      setExpanded(false);
      setVisibilityMenuOpen(false);
      onCancelEdit?.();
      return;
    }
    if (draftPostIdRef.current !== null || hasDraftContent) {
      setCloseConfirmOpen(true);
      return;
    }
    setExpanded(false);
    setVisibilityMenuOpen(false);
    onCancelEdit?.();
  };

  const handleConfirmDiscard = async () => {
    setDiscardingDraft(true);
    try {
      const urlsToDelete = [
        ...mediaItems.map((m) => m.url),
        ...audioItems.map((a) => a.url),
        ...documents.map((d) => d.url),
        ...comparisonItems.map((c) => c.imageUrl),
        ...products.map((p) => p.imageUrl),
        prodDraft.imageUrl,
      ];

      const existingId = draftPostIdRef.current;
      if (existingId) {
        await apiFetch(`/api/posts/${existingId}`, { method: 'DELETE' }).catch(() => {});
      }
      await deleteServerFiles(urlsToDelete);
    } finally {
      setDiscardingDraft(false);
      setCloseConfirmOpen(false);
      resetForm();
      setExpanded(false);
      setVisibilityMenuOpen(false);
      onCancelEdit?.();
    }
  };

  const handlePublish = async () => {
    setError('');
    const built = buildTemplatePayload();

    if (mode === 'topic' && onSubmitTopic) {
      const title = topicTitle.trim() || built.title || 'New Topic';
      if (!built.contentHtml && Object.keys(built.templateData).length === 0) {
        setError('Add text or an attachment to this topic before saving.');
        return;
      }
      onSubmitTopic({
        title,
        contentHtml: built.contentHtml,
        templateType: built.templateType,
        templateData: built.templateData,
      });
      resetForm();
      return;
    }

    if (!ensureAuthForExpand()) return;

    if (visibility === 'specific' && allowedUserIds.length === 0) {
      setError('Select at least one specific user who can view this post.');
      return;
    }

    setSubmitting(true);
    try {
      const mergedTags = Array.from(new Set([...tags, ...detectedHashtags])).slice(0, 5);
      const mentions = extractMentionsFromText(bodyText);

      const existingTargetId = editPost ? editPost.id : draftPostIdRef.current;
      const res = await apiFetch(
        existingTargetId ? `/api/posts/${existingTargetId}` : '/api/posts',
        {
          method: existingTargetId ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
          title: built.title,
          subtitle: built.subtitle,
          contentType: 'text',
          content: built.contentHtml,
          contentHtml: built.contentHtml,
          category: template === 'jobs' ? 'Business' : '',
          tags: mergedTags,
          status: 'published',
          visibility,
          allowedUserIds: visibility === 'specific' ? allowedUserIds : [],
          scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null,
          mentions,
          type:
            built.templateType === 'product'
              ? 'product'
              : built.templateType === 'jobs'
                ? 'job'
                : built.templateType === 'article'
                  ? 'article'
                  : built.templateType === 'course'
                    ? 'course'
                    : 'feed',
          templateType: built.templateType,
          templateData: built.templateData,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        post?: BlogPost;
        error?: string;
      };
      if (!res.ok || !data.post) {
        setError(data.error || 'Unable to publish post.');
        return;
      }
      const wasScheduled = Boolean(scheduledAt && new Date(scheduledAt).getTime() > Date.now());
      resetForm();
      setExpanded(false);
      if (editPost) {
        onUpdated?.(data.post);
      } else {
        if (wasScheduled) {
          setNotice('Post scheduled! It will appear in the feed at your chosen time.');
        }
        onCreated?.(data.post);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const firstName = user?.displayName?.split(/\s+/)[0] || 'there';
  const initials =
    user?.displayName
      ?.split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'B';

  const activeLockedTemplate = lockedTemplate;
  const triggerTemplate = activeLockedTemplate || initialTemplate || 'post';

  const templateButtons = [
    { id: 'post' as const, label: 'Post', icon: MessageSquareText },
    { id: 'product' as const, label: 'Product', icon: ShoppingBag },
    ...(!hideCourseTemplate
      ? [{ id: 'course' as const, label: 'Course', icon: GraduationCap }]
      : []),
    { id: 'jobs' as const, label: 'Jobs', icon: Briefcase },
  ].filter((item) => !activeLockedTemplate || item.id === activeLockedTemplate);

  const visibilityLabel =
    visibility === 'only_me'
      ? 'Only me'
      : visibility === 'specific'
        ? `Specific (${allowedUserIds.length})`
        : 'Public';
  const VisibilityIcon =
    visibility === 'only_me' ? Lock : visibility === 'specific' ? UserCheck : Globe;

  return (
    <section
      aria-label="Share a post"
      className={`rounded-none sm:rounded-xl border-x-0 border-t-0 border-b sm:border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] shadow-2xs transition-all ${
        mode === 'topic' ? 'p-4' : 'p-4'
      }`}
    >
      {/* COLLAPSED FB/X TRIGGER BAR (Only in feed mode when not expanded) */}
      {!expanded && mode === 'feed' ? (
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            {user?.photoUrl ? (
              <img
                src={resolveMediaUrl(user.photoUrl)}
                alt={user.displayName}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0"
              />
            ) : (
              <span
                aria-hidden="true"
                className="w-10 h-10 rounded-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-xs font-semibold inline-flex items-center justify-center shrink-0"
              >
                {initials}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                if (!ensureAuthForExpand()) return;
                setTemplate(triggerTemplate);
                setExpanded(true);
                setTimeout(() => lexicalEditorRef.current?.focus(), 40);
              }}
              className="flex-1 text-left px-4 py-2.5 rounded-full border border-stone-200 dark:border-stone-700/80 bg-[#f0f2f5] dark:bg-[#0d0f14] hover:bg-stone-200/70 dark:hover:bg-[#1e222d] text-sm text-stone-500 dark:text-stone-400 transition-colors"
            >
              {triggerTemplate === 'jobs'
                ? user
                  ? `Publish a job opening, ${firstName}...`
                  : 'Publish a job opening for your team...'
                : triggerTemplate === 'product'
                  ? user
                    ? `Publish a product or service, ${firstName}...`
                    : 'Publish a product, digital good, or service...'
                  : user
                    ? `What's on your mind, ${firstName}?`
                    : 'Share a post, product, course, or job...'}
            </button>
          </div>

          {notice && (
            <p className="text-xs text-amber-700 dark:text-amber-300 px-1">
              {notice}{' '}
              {!user?.emailVerified && user && (
                <Link href="/settings" className="underline font-semibold">
                  Open Settings
                </Link>
              )}
            </p>
          )}
        </div>
      ) : (
        /* EXPANDED INLINE COMPOSER (No Dialog!) */
        <div className="space-y-3.5">
          {/* Top Header: Avatar, Name, Status Dropdown (Public / Only me / Specific user) + Right Calendar Schedule */}
          {mode === 'feed' && (
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {user?.photoUrl ? (
                  <img
                    src={resolveMediaUrl(user.photoUrl)}
                    alt={user.displayName}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                  />
                ) : (
                  <span className="w-10 h-10 rounded-full bg-[#9a3412] dark:bg-[#ea8c55] text-white dark:text-stone-950 text-xs font-semibold inline-flex items-center justify-center shrink-0">
                    {initials}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-stone-950 dark:text-stone-50 truncate">
                    {user?.displayName || 'Writer'}
                  </p>
                  <div className="mt-0.5">
                    <DropdownMenu open={visibilityMenuOpen} onOpenChange={setVisibilityMenuOpen}>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="secondary"
                          size="xs"
                          className="h-6 px-2 text-[11px] font-semibold gap-1"
                        >
                          <VisibilityIcon className="w-3 h-3 text-[#9a3412] dark:text-[#ea8c55]" />
                          <span>{visibilityLabel}</span>
                          <ChevronDown className="w-3 h-3 opacity-70" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="w-52">
                        {(
                          [
                            {
                              id: 'public',
                              label: 'Public',
                              desc: 'Anyone on blozee',
                              icon: Globe,
                            },
                            {
                              id: 'only_me',
                              label: 'Only me',
                              desc: 'Private to your profile',
                              icon: Lock,
                            },
                            {
                              id: 'specific',
                              label: 'Specific user',
                              desc: 'Choose who can view',
                              icon: UserCheck,
                            },
                          ] as const
                        ).map((opt) => {
                          const OptIcon = opt.icon;
                          const active = visibility === opt.id;
                          return (
                            <DropdownMenuItem
                              key={opt.id}
                              onSelect={() => setVisibility(opt.id)}
                              className={`items-start py-2 ${
                                active
                                  ? 'bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                                  : ''
                              }`}
                            >
                              <OptIcon className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                              <span className="min-w-0 flex-1">
                                <span className="block text-xs font-semibold">
                                  {opt.label}
                                </span>
                                <span className="block text-[10px] opacity-75">
                                  {opt.desc}
                                </span>
                              </span>
                              {active && <Check className="w-3.5 h-3.5 mt-0.5 shrink-0" />}
                            </DropdownMenuItem>
                          );
                        })}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </div>

              {/* Top Right: Schedule Control + Close toggle */}
              <div className="flex items-center gap-1.5 shrink-0">
                <ScheduleDateTimePicker
                  value={scheduledAt}
                  onChange={setScheduledAt}
                />
                <button
                  type="button"
                  onClick={handleRequestClose}
                  aria-label="Collapse composer"
                  className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Specific User Selector Panel */}
          {mode === 'feed' && visibility === 'specific' && (
            <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-[#101216] p-3 space-y-2">
              <p className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Select specific people who can see this post:
              </p>
              {connections.length === 0 ? (
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Follow or connect with other users first to share exclusively with them.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                  {connections.map((person) => {
                    const checked = allowedUserIds.includes(person.id);
                    return (
                      <button
                        key={person.id}
                        type="button"
                        onClick={() =>
                          setAllowedUserIds((prev) =>
                            prev.includes(person.id)
                              ? prev.filter((id) => id !== person.id)
                              : [...prev, person.id]
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                          checked
                            ? 'border-[#9a3412] dark:border-[#ea8c55] bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                            : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922] text-stone-700 dark:text-stone-300'
                        }`}
                      >
                        <span>{person.displayName}</span>
                        {person.username && (
                          <span className="opacity-65">@{person.username}</span>
                        )}
                        {checked && <Check className="w-3 h-3" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Topic Title Input (when inside Course Add Topic dialog) */}
          {mode === 'topic' && (
            <input
              type="text"
              value={topicTitle}
              onChange={(e) => setTopicTitle(e.target.value)}
              placeholder="Topic title (e.g., Setting up the Architecture)"
              className="w-full px-3.5 py-2 text-sm font-semibold rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#101216] text-stone-950 dark:text-stone-50 focus:outline-none focus:border-[#9a3412] dark:focus:border-[#ea8c55]"
            />
          )}

          {/* TOP JOB INFO PANEL (when Jobs template is selected) */}
          {template === 'jobs' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={jobDraft.jobTitle}
                onChange={(e) =>
                  setJobDraft((j) => ({ ...j, jobTitle: e.target.value }))
                }
                placeholder="Job title * (e.g., Senior Frontend Engineer)"
                className="sm:col-span-2 px-3 py-2 text-xs font-semibold rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922]"
              />
              <input
                type="text"
                value={jobDraft.subtitle || ''}
                onChange={(e) =>
                  setJobDraft((j) => ({ ...j, subtitle: e.target.value }))
                }
                placeholder="Subtitle / Short role pitch"
                className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922]"
              />
              <input
                type="text"
                value={jobDraft.company || ''}
                onChange={(e) =>
                  setJobDraft((j) => ({ ...j, company: e.target.value }))
                }
                placeholder="Company name"
                className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922]"
              />
              <input
                type="text"
                value={jobDraft.location || ''}
                onChange={(e) =>
                  setJobDraft((j) => ({ ...j, location: e.target.value }))
                }
                placeholder="Location (e.g., San Francisco, CA or Worldwide)"
                className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922]"
              />
              <input
                type="text"
                value={jobDraft.salaryRange || ''}
                onChange={(e) =>
                  setJobDraft((j) => ({ ...j, salaryRange: e.target.value }))
                }
                placeholder="Salary range (e.g., $120k - $150k)"
                className="px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922]"
              />
              <Select
                value={jobDraft.jobType || 'Full-time'}
                onValueChange={(val) =>
                  setJobDraft((j) => ({ ...j, jobType: val }))
                }
              >
                <SelectTrigger aria-label="Job type" className="w-full h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Full-time">Full-time</SelectItem>
                  <SelectItem value="Part-time">Part-time</SelectItem>
                  <SelectItem value="Contract">Contract</SelectItem>
                  <SelectItem value="Freelance">Freelance</SelectItem>
                  <SelectItem value="Internship">Internship</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={jobDraft.workMode || 'Remote'}
                onValueChange={(val) =>
                  setJobDraft((j) => ({ ...j, workMode: val }))
                }
              >
                <SelectTrigger aria-label="Work mode" className="w-full h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Remote">Remote</SelectItem>
                  <SelectItem value="Hybrid">Hybrid</SelectItem>
                  <SelectItem value="On-site">On-site</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={jobDraft.experienceLevel || ''}
                onValueChange={(val) =>
                  setJobDraft((j) => ({ ...j, experienceLevel: val }))
                }
              >
                <SelectTrigger aria-label="Experience level" className="sm:col-span-2 w-full h-8 text-xs">
                  <SelectValue placeholder="Experience level (e.g., Mid-Senior)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Entry-level">Entry-level</SelectItem>
                  <SelectItem value="Junior">Junior</SelectItem>
                  <SelectItem value="Mid-level">Mid-level</SelectItem>
                  <SelectItem value="Mid-Senior">Mid-Senior</SelectItem>
                  <SelectItem value="Senior">Senior</SelectItem>
                  <SelectItem value="Lead / Staff">Lead / Staff</SelectItem>
                  <SelectItem value="Principal">Principal</SelectItem>
                  <SelectItem value="Director / Executive">Director / Executive</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {/* TEMPLATE 1: POST (DEFAULT), PRODUCT, COURSE & JOBS INLINE LEXICAL EDITOR */}
          {(template === 'post' ||
            template === 'product' ||
            template === 'course' ||
            template === 'jobs') && (
            <div className="relative">
              <LexicalPostEditor
                ref={lexicalEditorRef}
                hydrationKey={editorHydration.key}
                initialContent={editorHydration.content}
                initialIsHtml={editorHydration.isHtml}
                placeholder={
                  template === 'product'
                    ? 'Write about your products...'
                    : template === 'jobs'
                      ? 'Write job description, responsibilities, and requirements...'
                      : `What's on your mind, ${firstName}?`
                }
                onChange={({ html, plainText, markdown }) => {
                  setBodyHtml(html);
                  setBodyText(plainText);
                  setBodyMarkdown(markdown);
                }}
                onMentionQueryChange={setMentionQuery}
              />

              {/* Link Preview Card */}
              {linkPreview && (
                <div className="mt-2.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-[#101216] overflow-hidden relative group">
                  <button
                    type="button"
                    aria-label="Dismiss link preview"
                    onClick={() => {
                      setDismissedPreviewUrl(linkPreview.url);
                      setLinkPreview(null);
                    }}
                    className="absolute top-2 right-2 z-10 w-6 h-6 rounded-full bg-black/60 hover:bg-black/80 text-white inline-flex items-center justify-center"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                  <a
                    href={linkPreview.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col sm:flex-row items-stretch"
                  >
                    {linkPreview.image && (
                      <div className="sm:w-36 h-32 sm:h-auto shrink-0 bg-stone-200 dark:bg-stone-900 overflow-hidden">
                        <img
                          src={linkPreview.image}
                          alt={linkPreview.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <div className="p-3 min-w-0 flex-1 space-y-1">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 truncate">
                        {linkPreview.domain}
                      </p>
                      <p className="text-sm font-semibold text-stone-950 dark:text-stone-50 line-clamp-1">
                        {linkPreview.title}
                      </p>
                      {linkPreview.description && (
                        <p className="text-xs text-stone-600 dark:text-stone-400 line-clamp-2">
                          {linkPreview.description}
                        </p>
                      )}
                    </div>
                  </a>
                </div>
              )}

              {/* @Mention Followers Autocomplete Dropdown */}
              {mentionSuggestions.length > 0 && (
                <div className="absolute left-2 top-full mt-1 w-64 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#1e222d] shadow-xl p-1 z-30">
                  <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                    Mention follower
                  </p>
                  {mentionSuggestions.map((person) => (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => insertMention(person)}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
                    >
                      {person.photoUrl ? (
                        <img
                          src={resolveMediaUrl(person.photoUrl)}
                          alt={person.displayName}
                          referrerPolicy="no-referrer"
                          className="w-6 h-6 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <span className="w-6 h-6 rounded-full bg-[#9a3412] text-white text-[10px] font-bold inline-flex items-center justify-center shrink-0">
                          {person.displayName[0]?.toUpperCase() || 'U'}
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                          {person.displayName}
                        </span>
                        {person.username && (
                          <span className="block text-[10px] text-stone-500 truncate">
                            @{person.username}
                          </span>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* POST TEMPLATE: BUILDERS + 9 ATTACHMENT TOOLBAR */}
          {template === 'post' && (
            <div className="!mt-0">
              <div className="space-y-3 [&:not(:empty)]:mb-3">

              {/* Preview: Photo & Video (Layout Dropdown Menu + Layout-Based Compact Preview, Click Image to Customize/Remove) */}
              {mediaItems.length > 0 && (
                <div className="space-y-2">

                  {mediaLayout === 'carousel' ? (
                    (() => {
                      const safeIdx = Math.min(mediaCarouselIdx, mediaItems.length - 1);
                      const active = mediaItems[safeIdx];
                      return (
                        <div className="relative w-full rounded-xl overflow-hidden border border-stone-200 dark:border-stone-800 bg-black">
                          {active.kind === 'video' ? (
                            <div className="relative w-full">
                              <EditorialVideoPlayer
                                src={localMediaUrlMapRef.current.get(active.url) || resolveMediaUrl(active.url)}
                                defaultMuted
                                className="w-full"
                                videoClassName="w-full aspect-[16/10] object-cover"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const removedUrl = active.url;
                                  setMediaItems((prev) => prev.filter((_, i) => i !== safeIdx));
                                  setMediaCarouselIdx(0);
                                  void deleteServerFiles([removedUrl]);
                                }}
                                aria-label="Remove video"
                                className="absolute top-2 right-2 px-2 py-0.5 rounded bg-black/75 text-white text-[11px] font-semibold hover:bg-red-600"
                              >
                                Remove
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setEditingMediaIdx(safeIdx)}
                              title="Click to edit or remove image"
                              className="block w-full aspect-[16/10] overflow-hidden cursor-pointer group"
                            >
                              <img
                                src={active.url}
                                alt={active.caption || active.name || `Slide ${safeIdx + 1}`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover group-hover:opacity-90 transition-opacity"
                              />
                            </button>
                          )}

                          {mediaItems.length > 1 && (
                            <>
                              <button
                                type="button"
                                aria-label="Previous slide"
                                onClick={() =>
                                  setMediaCarouselIdx(
                                    (prev) => (prev - 1 + mediaItems.length) % mediaItems.length
                                  )
                                }
                                className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/65 hover:bg-black/85 text-white inline-flex items-center justify-center"
                              >
                                <ChevronLeft className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                aria-label="Next slide"
                                onClick={() =>
                                  setMediaCarouselIdx((prev) => (prev + 1) % mediaItems.length)
                                }
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/65 hover:bg-black/85 text-white inline-flex items-center justify-center"
                              >
                                <ChevronRight className="w-4 h-4" />
                              </button>
                              <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-full bg-black/70 text-white text-[11px] font-semibold tabular-nums">
                                {safeIdx + 1} / {mediaItems.length}
                              </span>
                            </>
                          )}
                        </div>
                      );
                    })()
                  ) : (
                    <div
                      className={`w-full grid gap-2 ${
                        mediaLayout === 'stack' || mediaItems.length === 1
                          ? 'grid-cols-1'
                          : mediaLayout === 'columns'
                            ? 'grid-cols-3'
                            : mediaLayout === 'featured'
                              ? 'grid-cols-6'
                              : 'grid-cols-2'
                      }`}
                    >
                      {mediaItems.map((m, idx) => {
                        const remaining = mediaItems.length - 1;
                        let spanClass = 'w-full aspect-[4/3]';
                        if (mediaItems.length === 1 || mediaLayout === 'stack') {
                          spanClass = 'w-full aspect-[16/10]';
                        } else if (mediaLayout === 'columns') {
                          spanClass = 'w-full aspect-square';
                        } else if (mediaLayout === 'featured') {
                          if (idx === 0) {
                            spanClass = 'col-span-6 w-full aspect-[16/9]';
                          } else if (remaining === 1) {
                            spanClass = 'col-span-6 w-full aspect-[16/10]';
                          } else if (remaining === 3) {
                            spanClass = 'col-span-2 w-full aspect-[4/3]';
                          } else {
                            spanClass = 'col-span-3 w-full aspect-[4/3]';
                          }
                        } else if (mediaItems.length % 2 === 1 && idx === 0) {
                          spanClass = 'col-span-2 w-full aspect-[16/9]';
                        }

                        return m.kind === 'video' ? (
                          mediaItems.length === 1 ? (
                            <div
                              key={`${m.url}-${idx}`}
                              className="relative -mx-4 w-[calc(100%+2rem)]"
                            >
                              <AmbientMediaFrame
                                kind="video"
                                src={localMediaUrlMapRef.current.get(m.url) || resolveMediaUrl(m.url)}
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const removedUrl = m.url;
                                  setMediaItems((prev) => prev.filter((_, i) => i !== idx));
                                  void deleteServerFiles([removedUrl]);
                                }}
                                aria-label="Remove video"
                                className="absolute top-2.5 right-2.5 z-20 px-2.5 py-1 rounded-md bg-black/75 text-white text-[11px] font-semibold hover:bg-red-600"
                              >
                                Remove
                              </button>
                            </div>
                          ) : (
                            <div
                              key={`${m.url}-${idx}`}
                              className={`relative rounded-xl overflow-hidden border border-stone-200 dark:border-stone-800 bg-zinc-900 flex items-center justify-center ${spanClass}`}
                            >
                              <EditorialVideoPlayer
                                src={localMediaUrlMapRef.current.get(m.url) || resolveMediaUrl(m.url)}
                                defaultMuted
                                compact
                                className="w-full h-full"
                                videoClassName="w-full h-full object-contain"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const removedUrl = m.url;
                                  setMediaItems((prev) => prev.filter((_, i) => i !== idx));
                                  void deleteServerFiles([removedUrl]);
                                }}
                                aria-label="Remove video"
                                className="absolute top-2 right-2 px-2 py-0.5 rounded bg-black/75 text-white text-[11px] font-semibold hover:bg-red-600"
                              >
                                Remove
                              </button>
                            </div>
                          )
                        ) : mediaItems.length === 1 ? (
                          <div
                            key={`${m.url}-${idx}`}
                            className="relative -mx-4 w-[calc(100%+2rem)] group"
                          >
                            <div
                              onClick={() => setEditingMediaIdx(idx)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setEditingMediaIdx(idx);
                                }
                              }}
                              title="Click to edit image"
                              className="cursor-pointer"
                            >
                              <AmbientMediaFrame
                                kind="image"
                                src={m.url}
                                alt={m.caption || m.name || `Upload ${idx + 1}`}
                                caption={m.caption}
                              />
                            </div>
                            <div className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingMediaIdx(idx);
                                }}
                                aria-label="Edit image"
                                title="Edit image"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-black/75 hover:bg-black text-white text-[11px] font-semibold transition-colors"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const removedUrl = m.url;
                                  setMediaItems((prev) => prev.filter((_, i) => i !== idx));
                                  void deleteServerFiles([removedUrl]);
                                }}
                                aria-label="Remove image"
                                title="Remove image"
                                className="inline-flex items-center justify-center p-1.5 rounded-md bg-black/75 hover:bg-red-600 text-white transition-colors"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div
                            key={`${m.url}-${idx}`}
                            className={`relative rounded-xl overflow-hidden border border-stone-200 dark:border-stone-800 bg-zinc-900 flex items-center justify-center group ${spanClass}`}
                          >
                            <div
                              onClick={() => setEditingMediaIdx(idx)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setEditingMediaIdx(idx);
                                }
                              }}
                              title="Click to edit image"
                              className="w-full h-full flex items-center justify-center cursor-pointer"
                            >
                              <img
                                src={m.url}
                                alt=""
                                aria-hidden="true"
                                referrerPolicy="no-referrer"
                                className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-125 blur-xl opacity-75 saturate-150"
                              />
                              <div
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-0 bg-black/15"
                              />
                              <img
                                src={m.url}
                                alt={m.caption || m.name || `Upload ${idx + 1}`}
                                referrerPolicy="no-referrer"
                                className="relative z-10 w-full h-full object-contain group-hover:opacity-95 transition-opacity"
                              />
                            </div>
                            <div className="absolute top-2 right-2 z-20 flex items-center gap-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingMediaIdx(idx);
                                }}
                                aria-label="Edit image"
                                title="Edit image"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-black/75 hover:bg-black text-white text-[11px] font-semibold transition-colors"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const removedUrl = m.url;
                                  setMediaItems((prev) => prev.filter((_, i) => i !== idx));
                                  void deleteServerFiles([removedUrl]);
                                }}
                                aria-label="Remove image"
                                title="Remove image"
                                className="inline-flex items-center justify-center p-1 rounded bg-black/75 hover:bg-red-600 text-white transition-colors"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Preview: Audio (Player only + remove button on right, supports multiple) */}
              {audioItems.length > 0 && (
                <div className="space-y-2">
                  {audioItems.map((item, idx) => (
                    <div key={`${item.url}-${idx}`} className="flex items-center gap-2">
                      <audio src={item.url} controls className="flex-1 min-w-0 h-10" />
                      <button
                        type="button"
                        onClick={() => {
                          const removedUrl = item.url;
                          setAudioItems((prev) => prev.filter((_, i) => i !== idx));
                          void deleteServerFiles([removedUrl]);
                        }}
                        aria-label="Remove audio"
                        title="Remove audio"
                        className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-stone-100 dark:hover:bg-stone-800 shrink-0 transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Preview: Documents */}
              {documents.length > 0 && (
                <div className="space-y-1.5">
                  {documents.map((doc, idx) => (
                    <div
                      key={`${doc.url}-${idx}`}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#101216] text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55] shrink-0" />
                        <span className="font-medium text-stone-800 dark:text-stone-200 truncate">
                          {doc.name}
                        </span>
                        {doc.sizeBytes && (
                          <span className="text-stone-400 shrink-0">
                            ({formatBytes(doc.sizeBytes)})
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const removedUrl = doc.url;
                          setDocuments((prev) => prev.filter((_, i) => i !== idx));
                          void deleteServerFiles([removedUrl]);
                        }}
                        aria-label="Remove document"
                        className="text-stone-400 hover:text-red-600 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Builder: Poll */}
              {pollEnabled && (
                <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-[#101216] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                      Poll Builder
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPollOptions(['', '']);
                        setPollEnabled(false);
                      }}
                      className="text-xs text-stone-400 hover:text-red-600"
                    >
                      Remove poll
                    </button>
                  </div>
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
                        placeholder={`Option ${idx + 1}`}
                        className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922] text-stone-900 dark:text-stone-100"
                      />
                      {pollOptions.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-stone-400 hover:text-red-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                  {pollOptions.length < 5 && (
                    <button
                      type="button"
                      onClick={() => setPollOptions((prev) => [...prev, ''])}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#9a3412] dark:text-[#ea8c55]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add option
                    </button>
                  )}
                </div>
              )}

              {/* Builder: Chart */}
              {chartEnabled && (
                <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-[#101216] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                      Chart Builder
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Select
                        value={chart.chartType}
                        onValueChange={(val) =>
                          setChart((c) => ({
                            ...c,
                            chartType: val as PostChartType,
                          }))
                        }
                      >
                        <SelectTrigger aria-label="Chart type" size="sm" className="w-32">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="bar">Bar Chart</SelectItem>
                          <SelectItem value="line">Line Chart</SelectItem>
                          <SelectItem value="pie">Pie Chart</SelectItem>
                          <SelectItem value="doughnut">Doughnut Chart</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => setChartEnabled(false)}
                        aria-label="Remove chart"
                        title="Remove chart"
                        className="text-stone-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {chart.labels.map((lbl, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={lbl}
                          onChange={(e) =>
                            setChart((c) => ({
                              ...c,
                              labels: c.labels.map((l, i) =>
                                i === idx ? e.target.value : l
                              ),
                            }))
                          }
                          placeholder={`Label ${idx + 1}`}
                          className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922] text-stone-900 dark:text-stone-100"
                        />
                        <input
                          type="number"
                          value={chart.values[idx] ?? 0}
                          onChange={(e) =>
                            setChart((c) => ({
                              ...c,
                              values: c.values.map((v, i) =>
                                i === idx ? Number(e.target.value) : v
                              ),
                            }))
                          }
                          placeholder="Value"
                          className="w-24 px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922] text-stone-900 dark:text-stone-100 tabular-nums"
                        />
                        {chart.labels.length > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              setChart((c) => ({
                                ...c,
                                labels: c.labels.filter((_, i) => i !== idx),
                                values: c.values.filter((_, i) => i !== idx),
                              }))
                            }
                            className="text-stone-400 hover:text-red-600"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  {chart.labels.length < 12 && (
                    <button
                      type="button"
                      onClick={() =>
                        setChart((c) => ({
                          ...c,
                          labels: [...c.labels, `Item ${c.labels.length + 1}`],
                          values: [...c.values, 50],
                        }))
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#9a3412] dark:text-[#ea8c55]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add data row
                    </button>
                  )}
                </div>
              )}

              {/* Builder: Quiz (Per-question single / multiple choice) */}
              {quizEnabled && (
                <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-[#101216] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                      Quiz Builder
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuizEnabled(false)}
                      className="text-xs text-stone-400 hover:text-red-600"
                    >
                      Remove
                    </button>
                  </div>
                  {quiz.questions.map((qItem, qIdx) => {
                    const qMode = qItem.mode ?? quiz.mode ?? 'single';
                    return (
                      <div
                        key={qIdx}
                        className="rounded-lg border border-stone-200/80 dark:border-stone-800 bg-white dark:bg-[#161922] p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-bold text-[#9a3412] dark:text-[#ea8c55]">
                            Q{qIdx + 1}
                          </span>
                          <input
                            type="text"
                            value={qItem.question}
                            onChange={(e) =>
                              setQuiz((q) => ({
                                ...q,
                                questions: q.questions.map((item, i) =>
                                  i === qIdx ? { ...item, question: e.target.value } : item
                                ),
                              }))
                            }
                            placeholder="Enter question..."
                            className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#101216]"
                          />
                          <Select
                            value={qMode}
                            onValueChange={(val) => {
                              const nextMode: 'single' | 'multiple' =
                                val === 'multiple' ? 'multiple' : 'single';
                              setQuiz((q) => ({
                                ...q,
                                questions: q.questions.map((item, i) =>
                                  i === qIdx
                                    ? {
                                        ...item,
                                        mode: nextMode,
                                        correctIndices:
                                          nextMode === 'single'
                                            ? [item.correctIndices[0] ?? 0]
                                            : item.correctIndices,
                                      }
                                    : item
                                ),
                              }));
                            }}
                          >
                            <SelectTrigger
                              aria-label={`Question ${qIdx + 1} type`}
                              size="sm"
                              className="w-32 bg-stone-50 dark:bg-[#101216] text-[11px] font-semibold"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="single">Single Choice</SelectItem>
                              <SelectItem value="multiple">Multiple Choice</SelectItem>
                            </SelectContent>
                          </Select>
                          {quiz.questions.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setQuiz((q) => ({
                                  ...q,
                                  questions: q.questions.filter((_, i) => i !== qIdx),
                                }))
                              }
                              className="text-stone-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <div className="space-y-1.5 pl-4">
                          {qItem.options.map((opt, oIdx) => {
                            const isCorrect = qItem.correctIndices.includes(oIdx);
                            return (
                              <div key={oIdx} className="flex items-center gap-2">
                                <input
                                  type={qMode === 'single' ? 'radio' : 'checkbox'}
                                  name={`quiz-q-${qIdx}`}
                                  checked={isCorrect}
                                  title="Mark as correct answer"
                                  onChange={() =>
                                    setQuiz((q) => ({
                                      ...q,
                                      questions: q.questions.map((item, i) => {
                                        if (i !== qIdx) return item;
                                        const itemMode = item.mode ?? q.mode ?? 'single';
                                        if (itemMode === 'single') {
                                          return { ...item, correctIndices: [oIdx] };
                                        }
                                        const exists = item.correctIndices.includes(oIdx);
                                        const next = exists
                                          ? item.correctIndices.filter((c) => c !== oIdx)
                                          : [...item.correctIndices, oIdx];
                                        return {
                                          ...item,
                                          correctIndices: next.length > 0 ? next : [oIdx],
                                        };
                                      }),
                                    }))
                                  }
                                  className="accent-[#9a3412]"
                                />
                                <input
                                  type="text"
                                  value={opt}
                                  onChange={(e) =>
                                    setQuiz((q) => ({
                                      ...q,
                                      questions: q.questions.map((item, i) =>
                                        i === qIdx
                                          ? {
                                              ...item,
                                              options: item.options.map((o, j) =>
                                                j === oIdx ? e.target.value : o
                                              ),
                                            }
                                          : item
                                      ),
                                    }))
                                  }
                                  placeholder={`Option ${oIdx + 1}`}
                                  className="flex-1 px-2.5 py-1 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#101216]"
                                />
                                {qItem.options.length > 2 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setQuiz((q) => ({
                                        ...q,
                                        questions: q.questions.map((item, i) =>
                                          i === qIdx
                                            ? {
                                                ...item,
                                                options: item.options.filter(
                                                  (_, j) => j !== oIdx
                                                ),
                                                correctIndices: [0],
                                              }
                                            : item
                                        ),
                                      }))
                                    }
                                    className="text-stone-400 hover:text-red-600"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                          {qItem.options.length < 6 && (
                            <button
                              type="button"
                              onClick={() =>
                                setQuiz((q) => ({
                                  ...q,
                                  questions: q.questions.map((item, i) =>
                                    i === qIdx
                                      ? { ...item, options: [...item.options, ''] }
                                      : item
                                  ),
                                }))
                              }
                              className="text-[11px] font-semibold text-[#9a3412] dark:text-[#ea8c55]"
                            >
                              + Add option
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {quiz.questions.length < 10 && (
                    <button
                      type="button"
                      onClick={() =>
                        setQuiz((q) => ({
                          ...q,
                          questions: [
                            ...q.questions,
                            {
                              question: '',
                              options: ['', ''],
                              mode: 'single',
                              correctIndices: [0],
                            },
                          ],
                        }))
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#9a3412] dark:text-[#ea8c55]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add question
                    </button>
                  )}
                </div>
              )}

              {/* Builder: Q&A Accordion */}
              {qaEnabled && (
                <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-[#101216] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                      Q&amp;A Accordion
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setQaItems([]);
                        setQaEnabled(false);
                      }}
                      className="text-xs text-stone-400 hover:text-red-600"
                    >
                      Remove Q&amp;A
                    </button>
                  </div>
                  {qaItems.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#161922] p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={item.question}
                          onChange={(e) =>
                            setQaItems((prev) =>
                              prev.map((q, i) =>
                                i === idx ? { ...q, question: e.target.value } : q
                              )
                            )
                          }
                          placeholder={`Question ${idx + 1}`}
                          className="flex-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#101216]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setQaItems((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-stone-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        value={item.answer}
                        onChange={(e) =>
                          setQaItems((prev) =>
                            prev.map((q, i) =>
                              i === idx ? { ...q, answer: e.target.value } : q
                            )
                          )
                        }
                        placeholder="Answer..."
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#101216]"
                      />
                    </div>
                  ))}
                  {qaItems.length < 12 && (
                    <button
                      type="button"
                      onClick={() =>
                        setQaItems((prev) => [...prev, { question: '', answer: '' }])
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#9a3412] dark:text-[#ea8c55]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Q&amp;A item
                    </button>
                  )}
                </div>
              )}

              {/* Builder: Comparison (Circle image selectors + full live comparison preview + edit) */}
              {(comparisonEnabled || comparisonItems.length > 0) && (
                <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-[#101216] p-3.5 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                      Image Comparison ({comparisonItems.length}/3 images)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const removedUrls = comparisonItems.map((c) => c.imageUrl);
                        setComparisonItems([]);
                        setComparisonEnabled(false);
                        setEditingComparisonIdx(null);
                        void deleteServerFiles(removedUrls);
                      }}
                      className="text-xs text-stone-400 hover:text-red-600"
                    >
                      Clear
                    </button>
                  </div>

                  {/* Circle Image Selector Boxes */}
                  <div className="flex flex-wrap items-start justify-center sm:justify-start gap-4 sm:gap-6 pt-1">
                    {[0, 1, ...(comparisonItems.length >= 2 ? [2] : [])].map((slotIdx) => {
                      const item = comparisonItems[slotIdx];
                      const defaultLabel =
                        slotIdx === 0 ? 'Before' : slotIdx === 1 ? 'After' : '3rd Image';
                      return (
                        <div
                          key={`compare-slot-${slotIdx}`}
                          className="flex flex-col items-center gap-1.5 w-24"
                        >
                          <div className="relative">
                            {item ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setEditingComparisonIdx(slotIdx)}
                                  title="Edit comparison image"
                                  className="w-18 h-18 sm:w-20 sm:h-20 rounded-full overflow-hidden border-2 border-[#9a3412]/50 dark:border-[#ea8c55]/60 bg-white dark:bg-[#161922] shadow-sm hover:opacity-90 transition-opacity block"
                                >
                                  <img
                                    src={resolveMediaUrl(item.imageUrl)}
                                    alt={item.label || defaultLabel}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingComparisonIdx(slotIdx)}
                                  aria-label={`Edit ${item.label || defaultLabel}`}
                                  title="Edit image"
                                  className="absolute -bottom-0.5 -left-0.5 w-6 h-6 rounded-full bg-stone-900/85 hover:bg-[#9a3412] text-white border border-white/20 inline-flex items-center justify-center shadow"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const removedUrl = item.imageUrl;
                                    setComparisonItems((prev) =>
                                      prev.filter((_, i) => i !== slotIdx)
                                    );
                                    if (removedUrl) {
                                      void deleteServerFiles([removedUrl]);
                                    }
                                  }}
                                  aria-label={`Remove ${item.label || defaultLabel}`}
                                  title="Remove image"
                                  className="absolute -top-0.5 -right-0.5 w-6 h-6 rounded-full bg-stone-900/85 hover:bg-red-600 text-white border border-white/20 inline-flex items-center justify-center shadow"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={uploading}
                                onClick={() => {
                                  compareTargetSlotRef.current = slotIdx;
                                  compareInputRef.current?.click();
                                }}
                                aria-label={`Select ${defaultLabel}`}
                                className="w-18 h-18 sm:w-20 sm:h-20 rounded-full border-2 border-dashed border-stone-300 dark:border-stone-700 hover:border-[#9a3412] dark:hover:border-[#ea8c55] bg-white dark:bg-[#161922] text-stone-500 dark:text-stone-400 hover:text-[#9a3412] dark:hover:text-[#ea8c55] flex flex-col items-center justify-center gap-0.5 transition-colors disabled:opacity-50"
                              >
                                <Plus className="w-5 h-5" />
                                <span className="text-[10px] font-semibold">
                                  {slotIdx === 2 ? 'Optional' : 'Select'}
                                </span>
                              </button>
                            )}
                          </div>

                          {item ? (
                            <input
                              type="text"
                              value={item.label || ''}
                              onChange={(e) =>
                                setComparisonItems((prev) =>
                                  prev.map((entry, i) =>
                                    i === slotIdx ? { ...entry, label: e.target.value } : entry
                                  )
                                )
                              }
                              placeholder={defaultLabel}
                              className="w-full px-2 py-1 text-[11px] text-center font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#161922] focus:outline-none focus:border-[#9a3412] dark:focus:border-[#ea8c55]"
                            />
                          ) : (
                            <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                              {defaultLabel}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Live Full Comparison Preview Box (once 2+ images selected) */}
                  {comparisonItems.length >= 2 && (
                    <div className="pt-2 border-t border-stone-200/80 dark:border-stone-800 space-y-2">
                      <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400">
                        <span className="font-semibold text-stone-700 dark:text-stone-300">
                          Comparison Preview
                        </span>
                        <span>Click any circle above to edit</span>
                      </div>
                      <ComparisonBlock items={comparisonItems} />
                    </div>
                  )}
                </div>
              )}

              </div>

              {/* 8 Attachment Icon-Only Buttons (White bg, borderless, compact, neutral gray) */}
              <TooltipProvider delayDuration={150}>
                <div className="flex flex-wrap items-center gap-0.5 px-0 py-0.5 bg-white dark:bg-[#161922]">
                  {[
                    {
                      key: 'media',
                      label: 'Photo & Video',
                      ariaLabel: 'Photo & Video',
                      icon: ImagePlus,
                      needsUpload: true,
                      active: mediaItems.length > 0,
                      onClick: () => mediaInputRef.current?.click(),
                    },
                    {
                      key: 'document',
                      label: 'Document',
                      ariaLabel: 'Document',
                      icon: FileUp,
                      needsUpload: true,
                      active: documents.length > 0,
                      onClick: () => docInputRef.current?.click(),
                    },
                    {
                      key: 'poll',
                      label: 'Poll',
                      ariaLabel: 'Poll',
                      icon: BarChart2,
                      needsUpload: false,
                      active: pollEnabled || pollOptions.some((o) => o.trim().length > 0),
                      onClick: () => setPollEnabled((v) => !v),
                    },
                    {
                      key: 'chart',
                      label: 'Chart',
                      ariaLabel: 'Chart',
                      icon: PieChart,
                      needsUpload: false,
                      active: chartEnabled,
                      onClick: () => setChartEnabled((v) => !v),
                    },
                    {
                      key: 'quiz',
                      label: 'Quiz',
                      ariaLabel: 'Quiz',
                      icon: HelpCircle,
                      needsUpload: false,
                      active: quizEnabled,
                      onClick: () => setQuizEnabled((v) => !v),
                    },
                    {
                      key: 'qa',
                      label: 'Q&A',
                      ariaLabel: 'Q&A Accordion',
                      icon: ListCollapse,
                      needsUpload: false,
                      active: qaEnabled || qaItems.length > 0,
                      onClick: () => {
                        setQaEnabled((v) => {
                          const next = !v;
                          if (next && qaItems.length === 0) {
                            setQaItems([{ question: '', answer: '' }]);
                          }
                          return next;
                        });
                      },
                    },
                    {
                      key: 'comparison',
                      label: 'Comparison',
                      ariaLabel: 'Image Comparison',
                      icon: Columns2,
                      needsUpload: false,
                      active: comparisonEnabled || comparisonItems.length > 0,
                      onClick: () => setComparisonEnabled((v) => !v),
                    },
                  ].map((btn) => {
                    const Icon = btn.icon;
                    return (
                      <span key={btn.key} className="inline-flex items-center">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              disabled={btn.needsUpload ? uploading : false}
                              onClick={btn.onClick}
                              aria-label={btn.ariaLabel}
                              className={
                                btn.active
                                  ? 'text-[#9a3412] dark:text-[#ea8c55] hover:text-[#9a3412] dark:hover:text-[#ea8c55]'
                                  : 'text-stone-500 dark:text-stone-400'
                              }
                            >
                              <Icon className="w-[18px] h-[18px]" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>{btn.label}</TooltipContent>
                        </Tooltip>
                        {btn.key === 'media' && mediaItems.length > 0 && (
                          <DropdownMenu open={layoutPickerOpen} onOpenChange={setLayoutPickerOpen}>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Select grid layout"
                                title="Media layout"
                                className={
                                  layoutPickerOpen || mediaLayout !== 'grid'
                                    ? 'text-[#9a3412] dark:text-[#ea8c55] hover:text-[#9a3412] dark:hover:text-[#ea8c55]'
                                    : 'text-stone-500 dark:text-stone-400'
                                }
                              >
                                <LayoutGrid className="w-[18px] h-[18px]" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start" className="w-56">
                              {(
                                [
                                  { id: 'grid', label: 'Grid' },
                                  { id: 'featured', label: 'Featured' },
                                  { id: 'columns', label: '3 Columns' },
                                  { id: 'stack', label: 'Stack' },
                                  { id: 'carousel', label: 'Carousel' },
                                ] as const
                              ).map((opt) => {
                                const selected = mediaLayout === opt.id;
                                const cellTone = selected
                                  ? 'bg-[#9a3412] dark:bg-[#ea8c55]'
                                  : 'bg-stone-400/70 dark:bg-stone-500';
                                return (
                                  <DropdownMenuItem
                                    key={opt.id}
                                    onSelect={() => {
                                      setMediaLayout(opt.id);
                                      setMediaCarouselIdx(0);
                                    }}
                                    className={`justify-between gap-3 py-2 ${
                                      selected
                                        ? 'bg-stone-100 dark:bg-stone-800 text-[#9a3412] dark:text-[#ea8c55] font-semibold'
                                        : ''
                                    }`}
                                  >
                                    <span>{opt.label}</span>
                                    <span
                                      aria-hidden="true"
                                      className="w-9 h-6 rounded border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-[#101216] p-0.5 flex items-center justify-center shrink-0"
                                    >
                                      {opt.id === 'grid' && (
                                        <span className="w-full h-full grid grid-cols-2 grid-rows-2 gap-0.5">
                                          <span className={`rounded-[1px] ${cellTone}`} />
                                          <span className={`rounded-[1px] ${cellTone}`} />
                                          <span className={`rounded-[1px] ${cellTone}`} />
                                          <span className={`rounded-[1px] ${cellTone}`} />
                                        </span>
                                      )}
                                      {opt.id === 'featured' && (
                                        <span className="w-full h-full grid grid-cols-2 grid-rows-2 gap-0.5">
                                          <span className={`col-span-2 rounded-[1px] ${cellTone}`} />
                                          <span className={`rounded-[1px] ${cellTone}`} />
                                          <span className={`rounded-[1px] ${cellTone}`} />
                                        </span>
                                      )}
                                      {opt.id === 'columns' && (
                                        <span className="w-full h-full grid grid-cols-3 gap-0.5">
                                          <span className={`rounded-[1px] ${cellTone}`} />
                                          <span className={`rounded-[1px] ${cellTone}`} />
                                          <span className={`rounded-[1px] ${cellTone}`} />
                                        </span>
                                      )}
                                      {opt.id === 'stack' && (
                                        <span className="w-full h-full grid grid-rows-2 gap-0.5">
                                          <span className={`rounded-[1px] ${cellTone}`} />
                                          <span className={`rounded-[1px] ${cellTone}`} />
                                        </span>
                                      )}
                                      {opt.id === 'carousel' && (
                                        <span className="w-full h-full flex flex-col justify-between gap-0.5">
                                          <span className={`w-full flex-1 rounded-[1px] ${cellTone}`} />
                                          <span className="flex items-center justify-center gap-0.5">
                                            <span className={`w-1.5 h-0.5 rounded-full ${cellTone}`} />
                                            <span className="w-1 h-0.5 rounded-full bg-stone-300 dark:bg-stone-600" />
                                          </span>
                                        </span>
                                      )}
                                    </span>
                                  </DropdownMenuItem>
                                );
                              })}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </span>
                    );
                  })}
                  {uploading && (
                    <Loader2 className="w-[18px] h-[18px] animate-spin text-stone-500 dark:text-stone-400 ml-1" />
                  )}
                </div>
              </TooltipProvider>

              {/* Hidden file inputs */}
              <input
                ref={mediaInputRef}
                type="file"
                accept="image/*,video/mp4,video/webm,video/quicktime"
                multiple
                onChange={(e) => void handleMediaFiles(e.target.files)}
                className="hidden"
              />
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*"
                multiple
                onChange={(e) => void handleAudioFiles(e.target.files)}
                className="hidden"
              />
              <input
                ref={docInputRef}
                type="file"
                accept=".pdf,.txt,.csv,.zip,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
                multiple
                onChange={(e) => void handleDocumentFiles(e.target.files)}
                className="hidden"
              />
              <input
                ref={compareInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => void handleComparisonFiles(e.target.files)}
                className="hidden"
              />
            </div>
          )}

          {/* TEMPLATE 2: PRODUCT */}
          {template === 'product' && (
            <ProductCarouselBlock
              products={products}
              compact
              interactive
              onAddProduct={() => {
                setEditingProductIdx(null);
                setProdDraft({
                  imageUrl: '',
                  title: '',
                  price: '',
                  originalPrice: '',
                  description: '',
                  productUrl: '',
                });
                setProductDialogOpen(true);
              }}
              onEditProduct={(idx) => {
                const prod = products[idx];
                if (!prod) return;
                setEditingProductIdx(idx);
                setProdDraft(prod);
                setProductDialogOpen(true);
              }}
              onDeleteProduct={(idx) => {
                const removedUrl = products[idx]?.imageUrl;
                setProducts((prev) => prev.filter((_, i) => i !== idx));
                if (removedUrl) {
                  void deleteServerFiles([removedUrl]);
                }
              }}
            />
          )}

          {/* TEMPLATE 3: INLINE ARTICLE (Only when embedded in Course or Topic dialog) */}
          {template === 'article' && mode !== 'feed' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Article Markdown Editor
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setArticlePreview(false)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md ${
                      !articlePreview
                        ? 'bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                        : 'text-stone-500'
                    }`}
                  >
                    Write
                  </button>
                  <button
                    type="button"
                    onClick={() => setArticlePreview(true)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md ${
                      articlePreview
                        ? 'bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                        : 'text-stone-500'
                    }`}
                  >
                    Preview
                  </button>
                </div>
              </div>
              {articlePreview ? (
                <div
                  className="prose prose-sm dark:prose-invert max-w-none min-h-36 p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#101216]"
                  dangerouslySetInnerHTML={{
                    __html: markdownToHtml(articleMarkdown) || '<p>Nothing to preview yet.</p>',
                  }}
                />
              ) : (
                <textarea
                  rows={6}
                  value={articleMarkdown}
                  onChange={(e) => setArticleMarkdown(e.target.value)}
                  placeholder="Write your article in Markdown... (# Heading, **bold**, ```code```)"
                  className="w-full px-3 py-2.5 text-sm font-mono rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-[#101216] text-stone-900 dark:text-stone-100"
                />
              )}
              <div className="flex flex-wrap items-center gap-1.5">
                {tags.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 text-xs font-medium"
                  >
                    #{t}
                    <button
                      type="button"
                      onClick={() => setTags((prev) => prev.filter((x) => x !== t))}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
                {tagInputOpen ? (
                  <div className="inline-flex items-center gap-1">
                    <input
                      type="text"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddTag();
                        }
                      }}
                      placeholder="Tag name"
                      className="w-28 px-2 py-0.5 text-xs rounded-md border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#161922]"
                    />
                    <button
                      type="button"
                      onClick={handleAddTag}
                      className="text-xs font-semibold text-[#9a3412] dark:text-[#ea8c55]"
                    >
                      Add
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setTagInputOpen(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Tags</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {error && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>
          )}

          {/* BOTTOM BAR: 5 Template Icon-Only Buttons (with Hover Tooltips) + Action Button */}
          <div className="pt-2.5 border-t border-stone-100 dark:border-stone-800/80 flex flex-wrap items-center justify-between gap-2">
            <TooltipProvider delayDuration={150}>
              <div className="flex flex-wrap items-center gap-1">
                {templateButtons.map((item) => {
                  const Icon = item.icon;
                  const active = template === item.id;
                  return (
                    <Tooltip key={item.id}>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={item.label}
                          onClick={() => handleSelectTemplate(item.id)}
                          className={
                            active
                              ? 'text-[#9a3412] dark:text-[#ea8c55] hover:text-[#9a3412] dark:hover:text-[#ea8c55]'
                              : 'text-stone-600 dark:text-stone-300'
                          }
                        >
                          <Icon className="w-5 h-5 shrink-0" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>{item.label}</TooltipContent>
                    </Tooltip>
                  );
                })}
              </div>
            </TooltipProvider>

            {mode !== 'embedded' && (
              <div className="flex items-center gap-2 ml-auto">
                {mode === 'topic' && onCancelTopic && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onCancelTopic}
                    className="h-8 text-xs font-semibold"
                  >
                    Cancel
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  disabled={submitting || uploading}
                  onClick={() => void handlePublish()}
                  className="h-8 px-4 text-xs font-semibold"
                >
                  {submitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {editPost
                      ? 'Save Changes'
                      : mode === 'topic'
                        ? 'Save Topic'
                        : scheduledAt
                          ? 'Schedule'
                          : activeLockedTemplate === 'jobs'
                            ? 'Post Job'
                            : activeLockedTemplate === 'product'
                              ? 'Post Product'
                              : 'Post'}
                  </span>
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ADD / EDIT PRODUCT DIALOG (For Product Template) */}
      <Dialog
        open={productDialogOpen}
        onOpenChange={(nextOpen) => {
          setProductDialogOpen(nextOpen);
          if (!nextOpen) setEditingProductImage(false);
        }}
      >
        <DialogContent aria-label="Add product" className="sm:max-w-md space-y-1">
          <DialogHeader>
            <DialogTitle>
              {editingProductIdx !== null ? 'Edit Product' : 'Add Product'}
            </DialogTitle>
          </DialogHeader>

          <input
            ref={productImageInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleProductImageUpload(e.target.files?.[0] || null)}
            className="hidden"
          />

          <div className="space-y-2.5 pt-1">
            {prodDraft.imageUrl ? (
              <div className="relative aspect-[16/9] rounded-xl overflow-hidden border border-stone-200 dark:border-stone-700 group">
                <img
                  src={prodDraft.imageUrl}
                  alt="Product preview"
                  referrerPolicy="no-referrer"
                  onClick={() => setEditingProductImage(true)}
                  className="w-full h-full object-cover cursor-pointer"
                />
                <div className="absolute top-2 right-2 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingProductImage(true)}
                    aria-label="Edit product image"
                    title="Edit product image"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/70 hover:bg-[#9a3412] text-white text-[11px] font-medium transition-colors"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const removedUrl = prodDraft.imageUrl;
                      setProdDraft((p) => ({ ...p, imageUrl: '' }));
                      if (removedUrl) {
                        void deleteServerFiles([removedUrl]);
                      }
                    }}
                    aria-label="Remove product image"
                    title="Remove product image"
                    className="p-1 rounded-full bg-black/70 hover:bg-red-600 text-white transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={uploading}
                onClick={() => productImageInputRef.current?.click()}
                className="w-full py-6 rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-[#101216] hover:border-[#9a3412] text-xs font-semibold text-stone-600 dark:text-stone-300 flex flex-col items-center gap-1.5"
              >
                {uploading ? (
                  <Loader2 className="w-5 h-5 animate-spin text-[#9a3412]" />
                ) : (
                  <Upload className="w-5 h-5 text-[#9a3412] dark:text-[#ea8c55]" />
                )}
                <span>Upload Product Image</span>
              </button>
            )}

            <Input
              type="text"
              value={prodDraft.title}
              onChange={(e) => setProdDraft((p) => ({ ...p, title: e.target.value }))}
              placeholder="Product title *"
              className="h-8 text-xs bg-stone-50 dark:bg-[#101216]"
            />
            <div className="grid grid-cols-2 gap-2">
              <Input
                type="text"
                value={prodDraft.price}
                onChange={(e) => setProdDraft((p) => ({ ...p, price: e.target.value }))}
                placeholder="Price * (e.g., $49)"
                className="h-8 text-xs bg-stone-50 dark:bg-[#101216]"
              />
              <Input
                type="text"
                value={prodDraft.originalPrice || ''}
                onChange={(e) =>
                  setProdDraft((p) => ({ ...p, originalPrice: e.target.value }))
                }
                placeholder="Original price (optional)"
                className="h-8 text-xs bg-stone-50 dark:bg-[#101216]"
              />
            </div>
            <Textarea
              rows={2}
              value={prodDraft.description || ''}
              onChange={(e) =>
                setProdDraft((p) => ({ ...p, description: e.target.value }))
              }
              placeholder="Short product description..."
              className="min-h-14 text-xs bg-stone-50 dark:bg-[#101216]"
            />
            <Input
              type="url"
              value={prodDraft.productUrl || ''}
              onChange={(e) =>
                setProdDraft((p) => ({ ...p, productUrl: e.target.value }))
              }
              placeholder="Product link URL (https://...)"
              className="h-8 text-xs bg-stone-50 dark:bg-[#101216]"
            />
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setProductDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSaveProductDialog}
            >
              {editingProductIdx !== null ? 'Update Product' : 'Add Product'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* IMAGE EDITOR MODAL */}
      {editingMediaIdx !== null && mediaItems[editingMediaIdx]?.kind === 'image' && (
        <ImageEditorModal
          open={true}
          imageSrc={resolveEditableImageSrc(mediaItems[editingMediaIdx].url)}
          initialCaption={mediaItems[editingMediaIdx].caption || ''}
          onClose={() => setEditingMediaIdx(null)}
          onRemove={() => {
            const targetIdx = editingMediaIdx;
            const removedUrl = mediaItems[targetIdx]?.url;
            setMediaItems((prev) => prev.filter((_, i) => i !== targetIdx));
            setMediaCarouselIdx(0);
            setEditingMediaIdx(null);
            if (removedUrl) {
              void deleteServerFiles([removedUrl]);
            }
          }}
          onSave={async (blob, caption) => {
            const targetIdx = editingMediaIdx;
            const current = mediaItems[targetIdx];
            if (!current) return;
            const ext = blob.type === 'image/jpeg' ? 'jpg' : 'webp';
            const editedFile = new File(
              [blob],
              current.name?.replace(/\.[^.]+$/, `.${ext}`) || `edited.${ext}`,
              { type: blob.type || 'image/webp' }
            );
            const uploadedUrl = await uploadImageToR2(editedFile, 'inline', apiFetch);
            localMediaUrlMapRef.current.set(uploadedUrl, URL.createObjectURL(blob));
            setMediaItems((prev) =>
              prev.map((item, i) =>
                i === targetIdx ? { ...item, url: uploadedUrl, caption } : item
              )
            );
            setEditingMediaIdx(null);
          }}
        />
      )}

      {/* COMPARISON IMAGE EDITOR MODAL */}
      {editingComparisonIdx !== null && comparisonItems[editingComparisonIdx] && (
        <ImageEditorModal
          open={true}
          imageSrc={resolveEditableImageSrc(comparisonItems[editingComparisonIdx].imageUrl)}
          initialCaption={comparisonItems[editingComparisonIdx].label || ''}
          onClose={() => setEditingComparisonIdx(null)}
          onRemove={() => {
            const targetIdx = editingComparisonIdx;
            const removedUrl = comparisonItems[targetIdx]?.imageUrl;
            setComparisonItems((prev) => prev.filter((_, i) => i !== targetIdx));
            setEditingComparisonIdx(null);
            if (removedUrl) {
              void deleteServerFiles([removedUrl]);
            }
          }}
          onSave={async (blob, caption) => {
            const targetIdx = editingComparisonIdx;
            const current = comparisonItems[targetIdx];
            if (!current) return;
            const ext = blob.type === 'image/jpeg' ? 'jpg' : 'webp';
            const editedFile = new File([blob], `compare-${targetIdx + 1}-edited.${ext}`, {
              type: blob.type || 'image/webp',
            });
            const uploadedUrl = await uploadImageToR2(editedFile, 'inline', apiFetch);
            localMediaUrlMapRef.current.set(uploadedUrl, URL.createObjectURL(blob));
            setComparisonItems((prev) =>
              prev.map((item, i) =>
                i === targetIdx
                  ? { ...item, imageUrl: uploadedUrl, label: caption || item.label }
                  : item
              )
            );
            setEditingComparisonIdx(null);
          }}
        />
      )}

      {/* PRODUCT IMAGE EDITOR MODAL */}
      {editingProductImage && prodDraft.imageUrl && (
        <ImageEditorModal
          open={true}
          imageSrc={resolveEditableImageSrc(prodDraft.imageUrl)}
          hideCaption
          onClose={() => setEditingProductImage(false)}
          onRemove={() => {
            const removedUrl = prodDraft.imageUrl;
            setProdDraft((p) => ({ ...p, imageUrl: '' }));
            setEditingProductImage(false);
            if (removedUrl) {
              void deleteServerFiles([removedUrl]);
            }
          }}
          onSave={async (blob) => {
            const ext = blob.type === 'image/jpeg' ? 'jpg' : 'webp';
            const editedFile = new File([blob], `product-edited.${ext}`, {
              type: blob.type || 'image/webp',
            });
            const uploadedUrl = await uploadImageToR2(editedFile, 'inline', apiFetch);
            localMediaUrlMapRef.current.set(uploadedUrl, URL.createObjectURL(blob));
            setProdDraft((p) => ({ ...p, imageUrl: uploadedUrl }));
            setEditingProductImage(false);
          }}
        />
      )}

      {/* CONFIRM DISCARD DRAFT ALERT */}
      <AlertDialog open={closeConfirmOpen} onOpenChange={setCloseConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard this draft?</AlertDialogTitle>
            <AlertDialogDescription>
              Closing the composer will permanently delete this draft post and any uploaded files from the server.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={discardingDraft}>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              disabled={discardingDraft}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmDiscard();
              }}
              className="bg-red-600 text-white hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-700"
            >
              {discardingDraft ? 'Deleting...' : 'Discard & delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
