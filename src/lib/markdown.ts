import hljs from 'highlight.js/lib/common';
import { marked } from 'marked';
import { sanitizeHtml } from './sanitize';

marked.setOptions({
  gfm: true,
  breaks: true,
});

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/**
 * Applies syntax highlighting via highlight.js to any <pre><code> blocks
 * inside sanitized HTML (supports both freshly rendered Markdown and stored HTML).
 */
export function highlightHtmlCodeBlocks(rawHtml: string): string {
  const safe = sanitizeHtml(rawHtml || '');
  if (!safe) return '';

  return safe.replace(
    /<pre([^>]*)>\s*<code([^>]*)>([\s\S]*?)<\/code>\s*<\/pre>/gi,
    (_full, _preAttrs: string, codeAttrs: string, innerCode: string) => {
      // Skip if already highlighted
      if (/class=["'][^"']*hljs\b/i.test(codeAttrs)) {
        return _full;
      }

      const langMatch = codeAttrs.match(/language-([a-zA-Z0-9_-]+)/i);
      const requestedLang = langMatch?.[1]?.toLowerCase() || '';
      const plainCode = decodeEntities(innerCode.replace(/<[^>]+>/g, ''));

      let highlightedHtml = '';
      let detectedLang = requestedLang || 'code';

      try {
        if (requestedLang && hljs.getLanguage(requestedLang)) {
          const result = hljs.highlight(plainCode, {
            language: requestedLang,
            ignoreIllegals: true,
          });
          highlightedHtml = result.value;
          detectedLang = requestedLang;
        } else {
          const auto = hljs.highlightAuto(plainCode);
          highlightedHtml = auto.value;
          if (auto.language) detectedLang = auto.language;
        }
      } catch {
        highlightedHtml = innerCode;
      }

      return `<pre class="hljs-pre" data-lang="${detectedLang}"><code class="hljs language-${detectedLang}">${highlightedHtml}</code></pre>`;
    }
  );
}

export function looksLikeHtmlContent(text: string): boolean {
  const trimmed = (text || '').trim();
  if (!trimmed) return false;
  if (/^#{1,6}\s|^```|^>\s|^(?:[-*+]|\d+\.)\s/m.test(trimmed) && !/^<(?:p|div|h[1-6]|ul|ol|blockquote|pre)\b/i.test(trimmed)) {
    return false;
  }
  return /<\/?(?:p|div|h[1-6]|ul|ol|li|blockquote|pre|code|strong|em|b|i|a|br|hr|table|thead|tbody|tr|th|td|img)\b[^>]*>/i.test(
    trimmed
  );
}

export function looksLikeMarkdown(text: string): boolean {
  if (!text || text.trim().length < 2) return false;
  return (
    /^#{1,6}\s+\S/m.test(text) ||
    /\*\*[^*\n]+\*\*/.test(text) ||
    /__[^_\n]+__/.test(text) ||
    /(?:^|[\s(])\*[^*\s][^*\n]*\*(?=$|[\s.,!?;:)])/.test(text) ||
    /~~[^~\n]+~~/.test(text) ||
    /```[\s\S]*```/.test(text) ||
    /`[^`\n]+`/.test(text) ||
    /\[[^\]]+\]\([^)]+\)/.test(text) ||
    /^>\s+\S/m.test(text) ||
    /^(?:[-*+]|\d+\.)\s+\S/m.test(text) ||
    /^\|.+\|$/m.test(text) ||
    /^---+$|^\*\*\*+$/m.test(text)
  );
}

function escapePlainHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function plainTextToHtml(text: string): string {
  const normalized = (text || '').replace(/\r\n/g, '\n');
  if (!normalized.trim()) return '';
  return normalized
    .trim()
    .split(/\n{2,}/)
    .map((block) => `<p>${escapePlainHtml(block).replace(/\n/g, '<br />')}</p>`)
    .join('');
}

function normalizeMarkdownBlockBreaks(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let inCodeFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    out.push(line);

    if (/^\s*```/.test(line)) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence || i === lines.length - 1) continue;

    const nextLine = lines[i + 1];
    if (!nextLine.trim()) continue;

    const isListLine = /^\s*(?:[-*+]|\d+\.)\s+/.test(line);
    const isQuoteLine = /^\s*>/.test(line);
    const nextIsList = /^\s*(?:[-*+]|\d+\.)\s+/.test(nextLine);
    const nextIsQuote = /^\s*>/.test(nextLine);
    const nextIsIndented = /^\s+/.test(nextLine);

    if (
      (isListLine && !nextIsList && !nextIsIndented) ||
      (isQuoteLine && !nextIsQuote && !nextIsIndented)
    ) {
      out.push('');
    }
  }

  return out.join('\n');
}

export function markdownToHtml(markdown: string): string {
  const source = normalizeMarkdownBlockBreaks(markdown || '').trim();
  if (!source) return '';
  const rendered = marked.parse(source, { async: false });
  const rawHtml = typeof rendered === 'string' ? rendered : '';
  return highlightHtmlCodeBlocks(rawHtml);
}

/**
 * Parses stored raw post content (raw text, raw Markdown, or legacy HTML)
 * into sanitized display HTML on read/view without modifying stored raw data.
 */
export function renderPostContentToHtml(
  rawContent: string,
  contentType?: 'text' | 'markdown'
): string {
  const raw = rawContent || '';
  if (!raw.trim()) return '';

  if (contentType === 'markdown' && !looksLikeHtmlContent(raw)) {
    return markdownToHtml(raw);
  }
  if (looksLikeHtmlContent(raw)) {
    return highlightHtmlCodeBlocks(sanitizeHtml(raw));
  }
  if (looksLikeMarkdown(raw)) {
    return markdownToHtml(raw);
  }
  return plainTextToHtml(raw);
}

export function countWordsFromMarkdown(markdown: string): number {
  const cleaned = (markdown || '')
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[^\n]*\n?/g, ' '))
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~|-]+/g, ' ')
    .trim();

  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function estimateMarkdownReadingTime(markdown: string): number {
  const words = countWordsFromMarkdown(markdown);
  return Math.max(1, Math.min(120, Math.ceil(words / 210)));
}

/**
 * Converts existing stored essay HTML into clean Markdown so previously published
 * or seeded articles can be edited seamlessly in the Markdown editor.
 */
export function htmlToMarkdown(html: string): string {
  if (!html) return '';
  if (!/<[a-z][\s\S]*>/i.test(html)) {
    return html.trim();
  }

  let md = html.trim();

  // Preserve fenced code blocks first (stripping any hljs spans inside)
  md = md.replace(
    /<pre[^>]*>\s*<code([^>]*)>([\s\S]*?)<\/code>\s*<\/pre>/gi,
    (_m, attrs: string, code: string) => {
      const langMatch = attrs.match(/language-([a-zA-Z0-9_-]+)/i);
      const lang = langMatch?.[1] || '';
      const cleanCode = decodeEntities(code.replace(/<[^>]+>/g, '')).trim();
      return `\n\n\`\`\`${lang}\n${cleanCode}\n\`\`\`\n\n`;
    }
  );

  // Headings
  md = md.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n\n# $1\n\n');
  md = md.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n\n## $1\n\n');
  md = md.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n\n### $1\n\n');
  md = md.replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, '\n\n#### $1\n\n');

  // Blockquotes
  md = md.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner: string) => {
    const clean = inner.replace(/<\/?p[^>]*>/gi, '\n').trim();
    const quoted = clean
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => `> ${line}`)
      .join('\n');
    return `\n\n${quoted}\n\n`;
  });

  // Lists
  md = md.replace(/<ol[^>]*>([\s\S]*?)<\/ol>/gi, (_m, inner: string) => {
    let idx = 1;
    const items = inner.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_liM, item: string) => {
      const line = `${idx}. ${item.replace(/<\/?p[^>]*>/gi, '').trim()}\n`;
      idx += 1;
      return line;
    });
    return `\n\n${items.trim()}\n\n`;
  });

  md = md.replace(/<ul[^>]*>([\s\S]*?)<\/ul>/gi, (_m, inner: string) => {
    const items = inner.replace(
      /<li[^>]*>([\s\S]*?)<\/li>/gi,
      (_liM, item: string) => `- ${item.replace(/<\/?p[^>]*>/gi, '').trim()}\n`
    );
    return `\n\n${items.trim()}\n\n`;
  });

  // Images and Links
  md = md.replace(
    /<img[^>]*src=["']([^"']+)["'][^>]*alt=["']([^"']*)["'][^>]*\/?>/gi,
    '![$2]($1)'
  );
  md = md.replace(
    /<img[^>]*alt=["']([^"']*)["'][^>]*src=["']([^"']+)["'][^>]*\/?>/gi,
    '![$1]($2)'
  );
  md = md.replace(/<img[^>]*src=["']([^"']+)["'][^>]*\/?>/gi, '![]($1)');
  md = md.replace(/<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)');

  // Inline formatting
  md = md.replace(/<strong[^>]*>([\s\S]*?)<\/strong>/gi, '**$1**');
  md = md.replace(/<b[^>]*>([\s\S]*?)<\/b>/gi, '**$1**');
  md = md.replace(/<em[^>]*>([\s\S]*?)<\/em>/gi, '*$1*');
  md = md.replace(/<i[^>]*>([\s\S]*?)<\/i>/gi, '*$1*');
  md = md.replace(/<del[^>]*>([\s\S]*?)<\/del>/gi, '~~$1~~');
  md = md.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`');

  // Dividers, breaks, paragraphs
  md = md.replace(/<hr[^>]*\/?>/gi, '\n\n---\n\n');
  md = md.replace(/<br\s*\/?>/gi, '\n');
  md = md.replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, '$1\n\n');

  // Strip remaining tags & normalize whitespace
  md = md.replace(/<[^>]+>/g, '');
  md = decodeEntities(md);
  md = md.replace(/\n{3,}/g, '\n\n').trim();

  return md;
}
