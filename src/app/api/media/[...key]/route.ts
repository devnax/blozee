import { NextRequest, NextResponse } from 'next/server';
import {
  EXT_TO_CONTENT_TYPE,
  getImageFromR2Bucket,
  isValidR2MediaKey,
} from '@/lib/r2';

const ALLOWED_MEDIA_TYPES = new Set<string>(Object.values(EXT_TO_CONTENT_TYPE));

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ key: string[] }> }
) {
  const { key: rawSegments } = await context.params;
  const safeKey = isValidR2MediaKey(Array.isArray(rawSegments) ? rawSegments : []);
  if (!safeKey) {
    return NextResponse.json({ error: 'Invalid media path.' }, { status: 400 });
  }

  try {
    const object = await getImageFromR2Bucket(safeKey);
    if (!object) {
      return NextResponse.json({ error: 'Media not found.' }, { status: 404 });
    }

    const safeContentType = ALLOWED_MEDIA_TYPES.has(object.contentType)
      ? object.contentType
      : 'application/octet-stream';

    const isInlineMedia =
      safeContentType.startsWith('image/') ||
      safeContentType.startsWith('video/') ||
      safeContentType.startsWith('audio/');

    const headers = new Headers({
      'Content-Type': safeContentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    });

    if (!isInlineMedia) {
      const filename = safeKey.split('/')[1] || 'document';
      headers.set('Content-Disposition', `attachment; filename="${filename}"`);
    }

    if (object.etag) {
      headers.set('ETag', object.etag);
    }

    return new NextResponse(object.body, {
      status: 200,
      headers,
    });
  } catch (error) {
    console.error('GET /api/media failed:', error);
    return NextResponse.json(
      { error: 'Unable to load media from storage.' },
      { status: 500 }
    );
  }
}
