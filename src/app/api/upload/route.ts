import { NextRequest, NextResponse } from 'next/server';
import { assertCsrfProtection, getAuthUserFromRequest } from '@/lib/auth';
import {
  deleteManagedMediaByUrl,
  detectUploadMediaType,
  getR2ConfigStatus,
  isValidMediaFolder,
  MAX_VIDEO_UPLOAD_BYTES,
  uploadImageToR2Bucket,
} from '@/lib/r2';

export async function GET(request: NextRequest) {
  const user = await getAuthUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  const status = getR2ConfigStatus();
  return NextResponse.json({
    configured: status.configured,
    mode: status.mode,
    publicBaseUrl: status.publicBaseUrl,
    ...(user.isAdmin ? { missingVars: status.missingVars } : {}),
  });
}

export async function POST(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const user = await getAuthUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const rawFile = formData.get('file');
    const rawFolder = formData.get('folder');

    if (
      !rawFile ||
      typeof rawFile === 'string' ||
      typeof (rawFile as Blob).arrayBuffer !== 'function'
    ) {
      return NextResponse.json({ error: 'No file provided.' }, { status: 400 });
    }

    const fileObj = rawFile as File;
    if (fileObj.size <= 0) {
      return NextResponse.json({ error: 'Uploaded file is empty.' }, { status: 400 });
    }

    if (fileObj.size > MAX_VIDEO_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: 'Uploaded file exceeds the 25 MB maximum size limit.' },
        { status: 400 }
      );
    }

    const folderValue = typeof rawFolder === 'string' ? rawFolder.trim() : 'inline';
    const folder = isValidMediaFolder(folderValue) ? folderValue : 'inline';

    const buffer = await fileObj.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const detected = detectUploadMediaType(bytes, fileObj.type || '', fileObj.name || '');

    if (!detected) {
      return NextResponse.json(
        {
          error:
            'Unsupported file format. Allowed: PNG, JPG, WebP, GIF, MP4, WebM, MOV, MP3, WAV, OGG, M4A, PDF, TXT, CSV, ZIP, Office docs.',
        },
        { status: 400 }
      );
    }

    if (bytes.byteLength > detected.maxBytes) {
      const mb = Math.round(detected.maxBytes / (1024 * 1024));
      return NextResponse.json(
        { error: `File must be ${mb} MB or smaller for ${detected.kind} uploads.` },
        { status: 400 }
      );
    }

    const uploaded = await uploadImageToR2Bucket({
      folder,
      userId: user.id,
      bytes,
      contentType: detected.contentType,
      ext: detected.ext,
    });

    return NextResponse.json(
      {
        url: uploaded.url,
        key: uploaded.key,
        kind: detected.kind,
        contentType: detected.contentType,
        name: (fileObj.name || `upload.${detected.ext}`).slice(0, 140),
        size: bytes.byteLength,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('POST /api/upload failed:', error);
    return NextResponse.json(
      { error: 'Unable to upload file.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  if (!assertCsrfProtection(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const user = await getAuthUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      url?: string;
      urls?: string[];
    };
    const targets = Array.from(
      new Set([
        ...(typeof body.url === 'string' ? [body.url] : []),
        ...(Array.isArray(body.urls) ? body.urls.filter((u): u is string => typeof u === 'string') : []),
      ])
    ).slice(0, 30);

    let deleted = 0;
    for (const targetUrl of targets) {
      const ok = await deleteManagedMediaByUrl(
        targetUrl,
        user.isAdmin ? undefined : user.id
      ).catch(() => false);
      if (ok) deleted++;
    }

    return NextResponse.json({ deleted });
  } catch (error) {
    console.error('DELETE /api/upload failed:', error);
    return NextResponse.json({ error: 'Unable to delete file.' }, { status: 500 });
  }
}
