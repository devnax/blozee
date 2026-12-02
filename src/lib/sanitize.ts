import {
  POST_TEMPLATE_TYPES,
  POST_TYPES,
  POST_VISIBILITY_OPTIONS,
  VALIDATION_LIMITS,
  type PostTemplateType,
  type PostType,
  type PostVisibility,
} from './constants';
import type { PostChartType, PostMediaLayout, PostTemplateData } from './types';

/**
 * Strips potentially dangerous tags and attributes from editor HTML
 * before persisting or rendering with safe framework bindings.
 */
export function sanitizeHtml(rawHtml: string): string {
  if (!rawHtml) return '';
  let cleaned = rawHtml
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<(iframe|object|embed|form|input|button|textarea|select)[\s\S]*?>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(iframe|object|embed|form|input|button)[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(?:"javascript:[^"]*"|'javascript:[^']*')/gi, '$1="#"');

  if (cleaned.length > VALIDATION_LIMITS.CONTENT_HTML_MAX) {
    cleaned = cleaned.slice(0, VALIDATION_LIMITS.CONTENT_HTML_MAX);
  }
  return cleaned;
}

export function stripHtmlToText(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function estimateReadingTime(html: string): number {
  const words = stripHtmlToText(html).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.min(120, Math.ceil(words / 210)));
}

export function buildExcerpt(subtitle: string, html: string): string {
  const source = subtitle.trim() || stripHtmlToText(html);
  return source.slice(0, VALIDATION_LIMITS.EXCERPT_MAX);
}

export type R2ImageFolder = 'avatars' | 'banners' | 'covers' | 'inline';

/**
 * Optimizes an uploaded image in the browser (resizing huge camera photos
 * to WebP/JPEG while keeping animated GIFs intact) and uploads it directly
 * to Cloudflare R2 via POST /api/upload.
 */
async function prepareImageBlobForUpload(
  file: File,
  maxWidth: number,
  quality = 0.86
): Promise<{ blob: Blob; filename: string }> {
  const mime = (file.type || '').toLowerCase();
  if (!mime.startsWith('image/') || mime === 'image/svg+xml') {
    throw new Error('Please choose a valid PNG, JPG, WebP, or GIF image.');
  }

  // Preserve animated GIFs directly (server validates magic bytes & 5 MB cap)
  if (mime === 'image/gif') {
    if (file.size > 5 * 1024 * 1024) {
      throw new Error('GIF image must be 5 MB or smaller.');
    }
    return { blob: file, filename: file.name || 'upload.gif' };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to decode uploaded image.'));
      image.src = objectUrl;
    });

    const targetWidth = Math.min(img.width || maxWidth, maxWidth);
    const targetHeight = Math.max(
      1,
      Math.round(((img.height || targetWidth) / (img.width || targetWidth)) * targetWidth)
    );

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable.');
    ctx.clearRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const webpBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', quality)
    );
    if (webpBlob && webpBlob.size > 0 && webpBlob.size <= 5 * 1024 * 1024) {
      return { blob: webpBlob, filename: 'upload.webp' };
    }

    const jpegBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
    );
    if (jpegBlob && jpegBlob.size > 0 && jpegBlob.size <= 5 * 1024 * 1024) {
      return { blob: jpegBlob, filename: 'upload.jpg' };
    }

    throw new Error('Image is too large to upload. Please choose an image under 5 MB.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function uploadImageToR2(
  file: File,
  folder: R2ImageFolder,
  fetcher: (input: string, init?: RequestInit) => Promise<Response> = fetch,
  options?: { maxWidth?: number; quality?: number }
): Promise<string> {
  const maxWidth =
    options?.maxWidth ?? (folder === 'avatars' ? 512 : 1600);
  const { blob, filename } = await prepareImageBlobForUpload(
    file,
    maxWidth,
    options?.quality ?? 0.86
  );

  const formData = new FormData();
  formData.append('folder', folder);
  formData.append('file', blob, filename);

  const res = await fetcher('/api/upload', {
    method: 'POST',
    body: formData,
  });

  const data = (await res.json().catch(() => ({}))) as {
    url?: string;
    error?: string;
  };
  if (!res.ok || !data.url) {
    throw new Error(data.error || 'Unable to upload image.');
  }

  return data.url;
}

export async function uploadMediaFileToServer(
  file: File,
  folder: 'media' | 'documents' | 'inline',
  fetcher: (input: string, init?: RequestInit) => Promise<Response> = fetch
): Promise<{
  url: string;
  kind: 'image' | 'video' | 'audio' | 'document';
  contentType: string;
  name: string;
  size: number;
}> {
  const formData = new FormData();
  formData.append('folder', folder);
  formData.append('file', file, file.name || 'upload');

  const res = await fetcher('/api/upload', {
    method: 'POST',
    body: formData,
  });

  const data = (await res.json().catch(() => ({}))) as {
    url?: string;
    kind?: 'image' | 'video' | 'audio' | 'document';
    contentType?: string;
    name?: string;
    size?: number;
    error?: string;
  };
  if (!res.ok || !data.url) {
    throw new Error(data.error || 'Unable to upload file.');
  }
  return {
    url: data.url,
    kind: data.kind || 'document',
    contentType: data.contentType || file.type || 'application/octet-stream',
    name: data.name || file.name || 'Attachment',
    size: data.size ?? file.size,
  };
}

/**
 * Validates and bounds stored image URLs (R2 CDN URLs, /api/media/* proxy paths,
 * static /images/* assets, external HTTPS links, or small built-in SVG avatar URIs).
 * Rejects large Base64 raster image data URLs.
 */
export function normalizeImageReference(raw: string | undefined | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('/api/media/') ||
    trimmed.startsWith('/images/') ||
    trimmed.startsWith('/assets/')
  ) {
    return trimmed.slice(0, VALIDATION_LIMITS.IMAGE_URL_MAX);
  }
  if (trimmed.startsWith('data:image/svg+xml;') && trimmed.length <= 4096) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, VALIDATION_LIMITS.IMAGE_URL_MAX);
    }
  } catch {
    return '';
  }
  return '';
}

export function formatPostDate(timestamp: { toDate?: () => Date } | null | undefined): string {
  if (!timestamp || typeof timestamp.toDate !== 'function') {
    return 'Just now';
  }
  return timestamp.toDate().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generateSafeDocId(prefix = 'post'): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${random}`;
}

export function slugifyTitle(title: string): string {
  const normalized = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 88)
    .replace(/-+$/g, '');

  if (!normalized || /^\d+$/.test(normalized)) {
    return normalized ? `post-${normalized}` : 'essay';
  }
  return normalized;
}

export function getPostPath(
  post: {
    id: number;
    slug?: string | null;
    type?: string | null;
    templateType?: string | null;
  },
  hash?: string
): string {
  const typeSegment = normalizePostType(
    post.type ?? undefined,
    (post.templateType as PostTemplateType | undefined) ?? undefined
  );
  const segment = post.slug && post.slug.trim() ? post.slug.trim() : String(post.id);
  const base = `/${typeSegment}/${segment}`;
  return hash ? `${base}#${hash}` : base;
}

export function getReelPath(post: {
  id: number;
  slug?: string | null;
}): string {
  const segment = post.slug && post.slug.trim() ? post.slug.trim() : String(post.id);
  return `/reels/${encodeURIComponent(segment)}`;
}

export const USERNAME_REGEX = /^[a-z0-9][a-z0-9_-]{2,29}$/;

export function normalizeUsername(raw: string | undefined | null): string {
  return (raw || '').trim().replace(/^@+/, '').toLowerCase();
}

export function isValidUsername(raw: string | undefined | null): boolean {
  const normalized = normalizeUsername(raw);
  if (!normalized || /^\d+$/.test(normalized)) return false;
  return USERNAME_REGEX.test(normalized);
}

export function slugifyUsernameSeed(seed: string): string {
  const cleaned = seed
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 24)
    .replace(/[-_]+$/g, '');

  if (!cleaned || /^\d+$/.test(cleaned)) {
    return cleaned ? `writer-${cleaned}` : 'writer';
  }
  if (cleaned.length < 3) {
    return `${cleaned}-writer`.slice(0, 24);
  }
  return cleaned;
}

export function getUserProfilePath(user: {
  id: number;
  username?: string | null;
}): string {
  const handle = normalizeUsername(user.username);
  if (handle && !/^\d+$/.test(handle)) {
    return `/u/${encodeURIComponent(handle)}`;
  }
  return `/u/${user.id}`;
}

export function formatRelativeTime(isoDate: string): string {
  const date = new Date(isoDate);
  const diffMs = Date.now() - date.getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) return 'Just now';

  const seconds = Math.floor(diffMs / 1000);
  if (seconds < 45) return 'Just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function normalizeSkills(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    const clean = String(item || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, VALIDATION_LIMITS.SKILLS_MAX_LENGTH);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
    if (result.length >= VALIDATION_LIMITS.SKILLS_MAX_COUNT) break;
  }
  return result;
}

export function templateTypeToPostType(templateType: unknown): PostType {
  const t = String(templateType || '').trim().toLowerCase();
  if (t === 'product') return 'product';
  if (t === 'article') return 'article';
  if (t === 'course') return 'course';
  if (t === 'jobs' || t === 'job') return 'job';
  return 'feed';
}

export function normalizePostType(
  rawType: unknown,
  fallbackTemplateType?: unknown
): PostType {
  const s = String(rawType || '').trim().toLowerCase();
  if ((POST_TYPES as readonly string[]).includes(s)) {
    return s as PostType;
  }
  if (s === 'jobs') return 'job';
  if (s === 'post' || s === 'text') return 'feed';
  if (fallbackTemplateType !== undefined) {
    return templateTypeToPostType(fallbackTemplateType);
  }
  return 'feed';
}

export function normalizeTemplateType(raw: unknown): PostTemplateType {
  const s = String(raw || '').trim().toLowerCase();
  return (POST_TEMPLATE_TYPES as readonly string[]).includes(s)
    ? (s as PostTemplateType)
    : 'post';
}

export function normalizeVisibility(raw: unknown): PostVisibility {
  const s = String(raw || '').trim().toLowerCase();
  return (POST_VISIBILITY_OPTIONS as readonly string[]).includes(s)
    ? (s as PostVisibility)
    : 'public';
}

export function normalizeAllowedUserIds(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const out: number[] = [];
  for (const item of raw) {
    const n = Number(item);
    if (!Number.isInteger(n) || n <= 0 || seen.has(n)) continue;
    seen.add(n);
    out.push(n);
    if (out.length >= 50) break;
  }
  return out;
}

function stripNonTagSegments(text: string): string {
  return (text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/&(?:#\d+|#x[0-9a-fA-F]+|[a-zA-Z]+);/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, ' ');
}

export function extractHashtagsFromText(text: string): string[] {
  const cleaned = stripNonTagSegments(text);
  const regex = /(?:^|\s)#([a-zA-Z][a-zA-Z0-9_-]{0,30})(?=$|[\s.,!?;:)\]"'])/g;
  const seen = new Set<string>();
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(cleaned)) !== null) {
    const tag = match[1].toLowerCase();
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= VALIDATION_LIMITS.TAG_MAX_COUNT) break;
  }
  return out;
}

export function extractMentionsFromText(text: string): string[] {
  const cleaned = stripNonTagSegments(text);
  const regex = /(?:^|\s)@([a-zA-Z0-9][a-zA-Z0-9_-]{1,29})(?=$|[\s.,!?;:)\]"'])/g;
  const seen = new Set<string>();
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(cleaned)) !== null) {
    const handle = match[1].toLowerCase();
    if (!handle || seen.has(handle)) continue;
    seen.add(handle);
    out.push(handle);
    if (out.length >= 20) break;
  }
  return out;
}

export function normalizeExternalHref(raw: string | undefined | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, VALIDATION_LIMITS.IMAGE_URL_MAX);
    }
  } catch {
    return '';
  }
  return '';
}

function sanitizePostAttachments(data: Record<string, unknown>): PostTemplateData {
  const out: PostTemplateData = {};

  if (Array.isArray(data.media) && data.media.length > 0) {
    const media = data.media
      .slice(0, 12)
      .map((item) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        const url = normalizeImageReference(String(obj.url || ''));
        const kind: 'image' | 'video' = obj.kind === 'video' ? 'video' : 'image';
        return {
          url,
          kind,
          name: String(obj.name || '').trim().slice(0, 120),
          caption: String(obj.caption || '').trim().slice(0, 200),
        };
      })
      .filter((m) => Boolean(m.url));
    if (media.length > 0) {
      out.media = media;
      const rawLayout = String(data.mediaLayout || 'grid');
      const allowedLayouts: PostMediaLayout[] = [
        'grid',
        'featured',
        'columns',
        'stack',
        'carousel',
      ];
      if (allowedLayouts.includes(rawLayout as PostMediaLayout)) {
        out.mediaLayout = rawLayout as PostMediaLayout;
      }
    }
  }

  if (data.audio && typeof data.audio === 'object') {
    const obj = data.audio as Record<string, unknown>;
    const url = normalizeImageReference(String(obj.url || ''));
    if (url) {
      out.audio = {
        url,
        title: String(obj.title || '').trim().slice(0, 120),
        name: String(obj.name || '').trim().slice(0, 120),
      };
    }
  }

  if (Array.isArray(data.audios) && data.audios.length > 0) {
    const audios = data.audios
      .slice(0, 8)
      .map((item) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        const url = normalizeImageReference(String(obj.url || ''));
        return {
          url,
          title: String(obj.title || '').trim().slice(0, 120),
          name: String(obj.name || '').trim().slice(0, 120),
        };
      })
      .filter((a) => Boolean(a.url));
    if (audios.length > 0) out.audios = audios;
  }

  if (Array.isArray(data.documents) && data.documents.length > 0) {
    const documents = data.documents
      .slice(0, 8)
      .map((item) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        const url = normalizeImageReference(String(obj.url || ''));
        const sizeBytes = Number(obj.sizeBytes);
        return {
          url,
          name: String(obj.name || 'Document').trim().slice(0, 140) || 'Document',
          mimeType: String(obj.mimeType || '').trim().slice(0, 120),
          sizeBytes: Number.isFinite(sizeBytes) && sizeBytes > 0 ? sizeBytes : undefined,
        };
      })
      .filter((d) => Boolean(d.url));
    if (documents.length > 0) out.documents = documents;
  }

  const pollQuestion = String(data.pollQuestion || '').trim().slice(0, 220);
  if (Array.isArray(data.pollOptions)) {
    const pollOptions = data.pollOptions
      .map((o) => String(o || '').trim().slice(0, 90))
      .filter(Boolean)
      .slice(0, 5);
    if (pollOptions.length >= 2) {
      if (pollQuestion) out.pollQuestion = pollQuestion;
      out.pollOptions = pollOptions;
    }
  }

  if (data.chart && typeof data.chart === 'object') {
    const obj = data.chart as Record<string, unknown>;
    const rawType = String(obj.chartType || 'bar').toLowerCase();
    const chartType: PostChartType =
      rawType === 'line' || rawType === 'pie' || rawType === 'doughnut' ? rawType : 'bar';
    const rawLabels = Array.isArray(obj.labels) ? obj.labels : [];
    const rawValues = Array.isArray(obj.values) ? obj.values : [];
    const len = Math.min(rawLabels.length, rawValues.length, 16);
    const labels: string[] = [];
    const values: number[] = [];
    for (let i = 0; i < len; i++) {
      const lbl = String(rawLabels[i] || '').trim().slice(0, 48);
      const val = Number(rawValues[i]);
      if (lbl && Number.isFinite(val)) {
        labels.push(lbl);
        values.push(val);
      }
    }
    if (labels.length >= 2) {
      out.chart = {
        chartType,
        title: String(obj.title || '').trim().slice(0, 120),
        labels,
        values,
      };
    }
  }

  if (data.quiz && typeof data.quiz === 'object') {
    const obj = data.quiz as Record<string, unknown>;
    const mode: 'single' | 'multiple' = obj.mode === 'multiple' ? 'multiple' : 'single';
    const rawQs = Array.isArray(obj.questions) ? obj.questions : [];
    const questions = rawQs
      .slice(0, 15)
      .map((q) => {
        const qObj = (q && typeof q === 'object' ? q : {}) as Record<string, unknown>;
        const qMode: 'single' | 'multiple' =
          qObj.mode === 'multiple'
            ? 'multiple'
            : qObj.mode === 'single'
              ? 'single'
              : mode;
        const question = String(qObj.question || '').trim().slice(0, 240);
        const options = Array.isArray(qObj.options)
          ? qObj.options.map((o) => String(o || '').trim().slice(0, 120)).filter(Boolean).slice(0, 6)
          : [];
        const rawCorrect = Array.isArray(qObj.correctIndices) ? qObj.correctIndices : [];
        const correctIndices = Array.from(
          new Set(
            rawCorrect
              .map((idx) => Number(idx))
              .filter((idx) => Number.isInteger(idx) && idx >= 0 && idx < options.length)
          )
        );
        return {
          question,
          options,
          mode: qMode,
          correctIndices:
            qMode === 'single' && correctIndices.length > 0
              ? [correctIndices[0]]
              : correctIndices.length > 0
                ? correctIndices
                : [0],
        };
      })
      .filter((q) => q.question && q.options.length >= 2);
    if (questions.length > 0) {
      out.quiz = {
        title: String(obj.title || '').trim().slice(0, 120),
        mode,
        questions,
      };
    }
  }

  if (Array.isArray(data.qaItems) && data.qaItems.length > 0) {
    const qaItems = data.qaItems
      .slice(0, 15)
      .map((item) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          question: String(obj.question || '').trim().slice(0, 220),
          answer: String(obj.answer || '').trim().slice(0, 1200),
        };
      })
      .filter((q) => q.question && q.answer);
    if (qaItems.length > 0) out.qaItems = qaItems;
  }

  if (Array.isArray(data.comparison) && data.comparison.length > 0) {
    const comparison = data.comparison
      .slice(0, 3)
      .map((item) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          imageUrl: normalizeImageReference(String(obj.imageUrl || '')),
          label: String(obj.label || '').trim().slice(0, 60),
        };
      })
      .filter((c) => Boolean(c.imageUrl));
    if (comparison.length >= 2) out.comparison = comparison;
  }

  return out;
}

export function sanitizeTemplateData(
  templateType: PostTemplateType,
  raw: unknown
): PostTemplateData {
  if (!raw || typeof raw !== 'object') return {};
  const data = raw as Record<string, unknown>;

  if (templateType === 'post' || templateType === 'text') {
    return sanitizePostAttachments(data);
  }

  if (templateType === 'product') {
    const rawProducts = Array.isArray(data.products) ? data.products : [];
    const products = rawProducts
      .slice(0, 12)
      .map((item) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          imageUrl: normalizeImageReference(String(obj.imageUrl || '')),
          title: String(obj.title || '').trim().slice(0, 120),
          price: String(obj.price || '').trim().slice(0, 40),
          originalPrice: String(obj.originalPrice || '').trim().slice(0, 40),
          description: String(obj.description || '').trim().slice(0, 400),
          productUrl: normalizeExternalHref(String(obj.productUrl || '')),
        };
      })
      .filter((p) => Boolean(p.title && p.price));
    return { products };
  }

  if (templateType === 'jobs') {
    const obj = (data.job && typeof data.job === 'object' ? data.job : data) as Record<
      string,
      unknown
    >;
    const jobTitle = String(obj.jobTitle || '').trim().slice(0, 140);
    const descriptionMarkdown = String(obj.descriptionMarkdown || '').trim().slice(0, 20000);
    if (!jobTitle && !descriptionMarkdown) return {};
    return {
      job: {
        jobTitle,
        subtitle: String(obj.subtitle || '').trim().slice(0, 180),
        company: String(obj.company || '').trim().slice(0, 100),
        location: String(obj.location || '').trim().slice(0, 100),
        jobType: String(obj.jobType || 'Full-time').trim().slice(0, 40),
        workMode: String(obj.workMode || 'Remote').trim().slice(0, 40),
        salaryRange: String(obj.salaryRange || '').trim().slice(0, 80),
        experienceLevel: String(obj.experienceLevel || '').trim().slice(0, 60),
        applyUrl: normalizeExternalHref(String(obj.applyUrl || '')),
        applyEmail: String(obj.applyEmail || '').trim().slice(0, 120),
        deadline: String(obj.deadline || '').trim().slice(0, 40),
        descriptionMarkdown,
      },
    };
  }

  if (templateType === 'course') {
    const rawOverview =
      data.courseOverview && typeof data.courseOverview === 'object'
        ? (data.courseOverview as Record<string, unknown>)
        : null;
    if (!rawOverview) return {};
    const innerType = normalizeTemplateType(rawOverview.templateType || 'post');
    const safeInnerType: PostTemplateType = innerType === 'course' ? 'post' : innerType;
    return {
      courseOverview: {
        bodyText: String(rawOverview.bodyText || '').trim().slice(0, 10000),
        templateType: safeInnerType,
        templateData: sanitizeTemplateData(safeInnerType, rawOverview.templateData),
      },
    };
  }

  if (templateType === 'carousel') {
    const rawSlides = Array.isArray(data.slides) ? data.slides : [];
    const slides = rawSlides
      .slice(0, 10)
      .map((s) => {
        const obj = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
        return {
          imageUrl: normalizeImageReference(String(obj.imageUrl || '')),
          title: String(obj.title || '').trim().slice(0, 100),
          caption: String(obj.caption || '').trim().slice(0, 240),
        };
      })
      .filter((s) => Boolean(s.imageUrl));
    return { slides };
  }

  if (templateType === 'gallery') {
    const rawImages = Array.isArray(data.images) ? data.images : [];
    const images = rawImages
      .slice(0, 12)
      .map((g) => {
        const obj = (g && typeof g === 'object' ? g : {}) as Record<string, unknown>;
        return {
          imageUrl: normalizeImageReference(String(obj.imageUrl || '')),
          caption: String(obj.caption || '').trim().slice(0, 160),
        };
      })
      .filter((g) => Boolean(g.imageUrl));
    return { images };
  }

  if (templateType === 'poll') {
    const pollQuestion = String(data.pollQuestion || '').trim().slice(0, 220);
    const rawOpts = Array.isArray(data.pollOptions) ? data.pollOptions : [];
    const pollOptions = rawOpts
      .map((o) => String(o || '').trim().slice(0, 90))
      .filter(Boolean)
      .slice(0, 5);
    return { pollQuestion, pollOptions };
  }

  if (templateType === 'quote') {
    return {
      quoteText: String(data.quoteText || '').trim().slice(0, 500),
      quoteAuthor: String(data.quoteAuthor || '').trim().slice(0, 120),
    };
  }

  return {};
}
