import { NextRequest, NextResponse } from 'next/server';

function isDisallowedHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  ) {
    return true;
  }
  if (/^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) {
    return true;
  }
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) {
    return true;
  }
  return false;
}

function extractMeta(html: string, key: string): string {
  const patterns = [
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']`,
      'i'
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`,
      'i'
    ),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return decodeEntities(m[1].trim());
  }
  return '';
}

function decodeEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

export async function GET(request: NextRequest) {
  const rawUrl = request.nextUrl.searchParams.get('url')?.trim() || '';
  if (!rawUrl) {
    return NextResponse.json({ error: 'Missing url.' }, { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return NextResponse.json({ error: 'Invalid url.' }, { status: 400 });
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return NextResponse.json({ error: 'Unsupported protocol.' }, { status: 400 });
  }

  if (isDisallowedHost(parsed.hostname)) {
    return NextResponse.json({ error: 'Host not allowed.' }, { status: 400 });
  }

  const domain = parsed.hostname.replace(/^www\./, '');
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(parsed.toString(), {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent': 'BlozeeLinkPreview/1.0 (+https://blozee.com)',
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
    });
    clearTimeout(timer);

    if (!res.ok) {
      return NextResponse.json({
        preview: {
          url: parsed.toString(),
          domain,
          title: domain,
          description: '',
          image: '',
        },
      });
    }

    const html = (await res.text()).slice(0, 180000);
    const ogTitle =
      extractMeta(html, 'og:title') || extractMeta(html, 'twitter:title');
    const titleTagMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const title = ogTitle || (titleTagMatch?.[1] ? decodeEntities(titleTagMatch[1].trim()) : domain);

    const description =
      extractMeta(html, 'og:description') ||
      extractMeta(html, 'twitter:description') ||
      extractMeta(html, 'description');

    let image =
      extractMeta(html, 'og:image') || extractMeta(html, 'twitter:image');
    if (image && !image.startsWith('http')) {
      try {
        image = new URL(image, parsed.origin).toString();
      } catch {
        image = '';
      }
    }

    return NextResponse.json({
      preview: {
        url: parsed.toString(),
        domain,
        title: title.slice(0, 160),
        description: description.slice(0, 240),
        image,
      },
    });
  } catch {
    return NextResponse.json({
      preview: {
        url: parsed.toString(),
        domain,
        title: domain,
        description: '',
        image: '',
      },
    });
  }
}
