import { promises as fs } from 'node:fs';
import path from 'node:path';

export type MediaFolder =
  | 'avatars'
  | 'banners'
  | 'covers'
  | 'inline'
  | 'assets'
  | 'media'
  | 'documents';

const ALLOWED_MEDIA_FOLDERS = new Set<MediaFolder>([
  'avatars',
  'banners',
  'covers',
  'inline',
  'assets',
  'media',
  'documents',
]);

export const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_VIDEO_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_AUDIO_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_DOCUMENT_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

const LOCAL_UPLOAD_ROOT = path.resolve(process.cwd(), '.uploads');

export const EXT_TO_CONTENT_TYPE: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  pdf: 'application/pdf',
  txt: 'text/plain',
  csv: 'text/csv',
  zip: 'application/zip',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

export interface DetectedUploadType {
  contentType: string;
  ext: string;
  kind: 'image' | 'video' | 'audio' | 'document';
  maxBytes: number;
}

export function detectUploadMediaType(
  bytes: Uint8Array,
  declaredMime: string,
  filename: string
): DetectedUploadType | null {
  const img = detectImageContentType(bytes);
  if (img) {
    return {
      contentType: img.contentType,
      ext: img.ext,
      kind: 'image',
      maxBytes: MAX_IMAGE_UPLOAD_BYTES,
    };
  }

  const lowerMime = (declaredMime || '').toLowerCase().trim();
  const extMatch = (filename || '').toLowerCase().match(/\.([a-z0-9]{2,5})$/);
  const ext = extMatch ? extMatch[1] : '';

  // Video allowlist
  if (lowerMime === 'video/mp4' || ext === 'mp4') {
    return { contentType: 'video/mp4', ext: 'mp4', kind: 'video', maxBytes: MAX_VIDEO_UPLOAD_BYTES };
  }
  if (lowerMime === 'video/webm' || (ext === 'webm' && lowerMime.startsWith('video/'))) {
    return { contentType: 'video/webm', ext: 'webm', kind: 'video', maxBytes: MAX_VIDEO_UPLOAD_BYTES };
  }
  if (lowerMime === 'video/quicktime' || ext === 'mov') {
    return { contentType: 'video/quicktime', ext: 'mov', kind: 'video', maxBytes: MAX_VIDEO_UPLOAD_BYTES };
  }

  // Audio allowlist
  if (lowerMime === 'audio/mpeg' || lowerMime === 'audio/mp3' || ext === 'mp3') {
    return { contentType: 'audio/mpeg', ext: 'mp3', kind: 'audio', maxBytes: MAX_AUDIO_UPLOAD_BYTES };
  }
  if (lowerMime === 'audio/wav' || lowerMime === 'audio/x-wav' || ext === 'wav') {
    return { contentType: 'audio/wav', ext: 'wav', kind: 'audio', maxBytes: MAX_AUDIO_UPLOAD_BYTES };
  }
  if (lowerMime === 'audio/ogg' || ext === 'ogg') {
    return { contentType: 'audio/ogg', ext: 'ogg', kind: 'audio', maxBytes: MAX_AUDIO_UPLOAD_BYTES };
  }
  if (lowerMime === 'audio/mp4' || lowerMime === 'audio/x-m4a' || ext === 'm4a') {
    return { contentType: 'audio/mp4', ext: 'm4a', kind: 'audio', maxBytes: MAX_AUDIO_UPLOAD_BYTES };
  }
  if (lowerMime === 'audio/webm' || ext === 'webm') {
    return { contentType: 'audio/webm', ext: 'webm', kind: 'audio', maxBytes: MAX_AUDIO_UPLOAD_BYTES };
  }

  // Document allowlist (PDF magic byte check if pdf)
  if (lowerMime === 'application/pdf' || ext === 'pdf') {
    if (
      bytes.length >= 4 &&
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46
    ) {
      return { contentType: 'application/pdf', ext: 'pdf', kind: 'document', maxBytes: MAX_DOCUMENT_UPLOAD_BYTES };
    }
    return null;
  }

  const docExts = new Set(['txt', 'csv', 'zip', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx']);
  if (ext && docExts.has(ext)) {
    return {
      contentType: EXT_TO_CONTENT_TYPE[ext] || 'application/octet-stream',
      ext,
      kind: 'document',
      maxBytes: MAX_DOCUMENT_UPLOAD_BYTES,
    };
  }

  return null;
}

function resolveConfinedLocalPath(safeKey: string): string | null {
  const resolved = path.resolve(LOCAL_UPLOAD_ROOT, safeKey);
  if (!resolved.startsWith(`${LOCAL_UPLOAD_ROOT}${path.sep}`)) {
    return null;
  }
  return resolved;
}

export interface R2ConfigSummary {
  configured: boolean;
  mode: 'binding' | 's3' | 'none';
  publicBaseUrl: string | null;
  missingVars: string[];
}

interface CloudflareR2BucketBinding {
  put: (
    key: string,
    value: ArrayBuffer | Uint8Array,
    options?: { httpMetadata?: { contentType?: string; cacheControl?: string } }
  ) => Promise<unknown>;
  get: (key: string) => Promise<{
    arrayBuffer: () => Promise<ArrayBuffer>;
    httpMetadata?: { contentType?: string };
    httpEtag?: string;
  } | null>;
  head?: (key: string) => Promise<unknown | null>;
  delete: (key: string) => Promise<void>;
}

interface S3R2Credentials {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
}

export function isValidMediaFolder(value: string | null | undefined): value is MediaFolder {
  return Boolean(value && ALLOWED_MEDIA_FOLDERS.has(value as MediaFolder));
}

export function detectImageContentType(
  bytes: Uint8Array
): { contentType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'; ext: string } | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { contentType: 'image/jpeg', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { contentType: 'image/png', ext: 'png' };
  }

  // GIF: GIF87a / GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return { contentType: 'image/gif', ext: 'gif' };
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { contentType: 'image/webp', ext: 'webp' };
  }

  return null;
}

function getWorkerR2Binding(): CloudflareR2BucketBinding | null {
  try {
    const cfSymbol = Symbol.for('__cloudflare-context__');
    const globalObj = globalThis as unknown as Record<
      symbol,
      { env?: Record<string, unknown> } | undefined
    >;
    const binding = globalObj[cfSymbol]?.env?.R2_BUCKET as
      | Partial<CloudflareR2BucketBinding>
      | undefined;
    if (
      binding &&
      typeof binding.put === 'function' &&
      typeof binding.get === 'function'
    ) {
      return binding as CloudflareR2BucketBinding;
    }
  } catch {
    // Not running inside a Cloudflare Worker context with R2_BUCKET binding
  }
  return null;
}

function getS3Credentials(): { creds: S3R2Credentials | null; missingVars: string[] } {
  const accountId = process.env.R2_ACCOUNT_ID?.trim() || '';
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || '';
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || '';
  const bucketName = process.env.R2_BUCKET_NAME?.trim() || '';

  const missingVars: string[] = [];
  if (!accountId) missingVars.push('R2_ACCOUNT_ID');
  if (!accessKeyId) missingVars.push('R2_ACCESS_KEY_ID');
  if (!secretAccessKey) missingVars.push('R2_SECRET_ACCESS_KEY');
  if (!bucketName) missingVars.push('R2_BUCKET_NAME');

  if (missingVars.length > 0) {
    return { creds: null, missingVars };
  }

  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(accountId)) {
    return { creds: null, missingVars: ['R2_ACCOUNT_ID (invalid format)'] };
  }
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucketName)) {
    return { creds: null, missingVars: ['R2_BUCKET_NAME (invalid bucket name)'] };
  }

  return {
    creds: { accountId, accessKeyId, secretAccessKey, bucketName },
    missingVars: [],
  };
}

export function resolveR2PublicBaseUrl(): string | null {
  const raw = process.env.R2_PUBLIC_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}

export function getR2ConfigStatus(): R2ConfigSummary {
  const binding = getWorkerR2Binding();
  const { creds, missingVars } = getS3Credentials();
  const publicBaseUrl = resolveR2PublicBaseUrl();

  if (binding) {
    return {
      configured: true,
      mode: 'binding',
      publicBaseUrl,
      missingVars: [],
    };
  }
  if (creds) {
    return {
      configured: true,
      mode: 's3',
      publicBaseUrl,
      missingVars: [],
    };
  }
  return {
    configured: false,
    mode: 'none',
    publicBaseUrl,
    missingVars,
  };
}

function toHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes =
    typeof data === 'string'
      ? new TextEncoder().encode(data)
      : new Uint8Array(data);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return toHex(digest);
}

async function hmacSha256(
  key: Uint8Array | string,
  message: string
): Promise<Uint8Array> {
  const rawKey =
    typeof key === 'string' ? new TextEncoder().encode(key) : new Uint8Array(key);
  const keyCopy = new Uint8Array(rawKey.byteLength);
  keyCopy.set(rawKey);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyCopy.buffer,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const msgBytes = new TextEncoder().encode(message);
  const msgCopy = new Uint8Array(msgBytes.byteLength);
  msgCopy.set(msgBytes);
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, msgCopy.buffer);
  return new Uint8Array(sig);
}

async function signAndFetchR2(input: {
  creds: S3R2Credentials;
  method: 'GET' | 'HEAD' | 'PUT' | 'DELETE';
  key: string;
  body?: Uint8Array;
  contentType?: string;
  cacheControl?: string;
}): Promise<Response> {
  const host = `${input.creds.accountId}.r2.cloudflarestorage.com`;
  const encodedKey = input.key
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const canonicalUri = `/${encodeURIComponent(input.creds.bucketName)}/${encodedKey}`;
  const url = `https://${host}${canonicalUri}`;

  const now = new Date();
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const amzDate = iso;
  const dateStamp = iso.slice(0, 8);
  const region = 'auto';
  const service = 's3';

  const payloadHash = await sha256Hex(input.body ?? new Uint8Array(0));
  const canonicalHeaders =
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    input.method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const canonicalRequestHash = await sha256Hex(canonicalRequest);
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    canonicalRequestHash,
  ].join('\n');

  const kDate = await hmacSha256(`AWS4${input.creds.secretAccessKey}`, dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, service);
  const kSigning = await hmacSha256(kService, 'aws4_request');
  const signatureBytes = await hmacSha256(kSigning, stringToSign);
  const signature = toHex(signatureBytes.buffer as ArrayBuffer);

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${input.creds.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const headers: Record<string, string> = {
    Authorization: authorization,
    'x-amz-date': amzDate,
    'x-amz-content-sha256': payloadHash,
  };
  if (input.contentType) {
    headers['Content-Type'] = input.contentType;
  }
  if (input.cacheControl) {
    headers['Cache-Control'] = input.cacheControl;
  }

  let fetchBody: ArrayBuffer | undefined;
  if (input.body) {
    const copy = new Uint8Array(input.body.byteLength);
    copy.set(input.body);
    fetchBody = copy.buffer;
  }

  return fetch(url, {
    method: input.method,
    headers,
    body: fetchBody,
    signal: AbortSignal.timeout(15000),
  });
}

export async function uploadImageToR2Bucket(input: {
  folder: MediaFolder;
  userId: number;
  bytes: Uint8Array;
  contentType: string;
  ext: string;
}): Promise<{ key: string; url: string; mode: 'binding' | 's3' | 'local' }> {
  const randomSuffix = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const key = `${input.folder}/${input.userId}-${Date.now()}-${randomSuffix}.${input.ext}`;
  const cacheControl = 'public, max-age=31536000, immutable';
  const publicBase = resolveR2PublicBaseUrl();
  const resolvedUrl = publicBase ? `${publicBase}/${key}` : `/api/media/${key}`;

  const binding = getWorkerR2Binding();
  if (binding) {
    const copy = new Uint8Array(input.bytes.byteLength);
    copy.set(input.bytes);
    await binding.put(key, copy.buffer, {
      httpMetadata: {
        contentType: input.contentType,
        cacheControl,
      },
    });
    return { key, url: resolvedUrl, mode: 'binding' };
  }

  const { creds } = getS3Credentials();
  if (creds) {
    const res = await signAndFetchR2({
      creds,
      method: 'PUT',
      key,
      body: input.bytes,
      contentType: input.contentType,
      cacheControl,
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Cloudflare R2 upload failed (${res.status}): ${detail.slice(0, 160)}`);
    }

    return { key, url: resolvedUrl, mode: 's3' };
  }

  // Safe local storage fallback when Cloudflare R2 secrets are not configured
  const localPath = resolveConfinedLocalPath(key);
  if (!localPath) {
    throw new Error('Invalid local storage key.');
  }
  await fs.mkdir(path.dirname(localPath), { recursive: true });
  await fs.writeFile(localPath, Buffer.from(input.bytes));
  return { key, url: `/api/media/${key}`, mode: 'local' };
}

export function isValidR2MediaKey(segments: string[]): string | null {
  if (segments.length !== 2) return null;
  const [folder, filename] = segments;
  if (!isValidMediaFolder(folder)) return null;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{4,120}$/.test(filename)) return null;
  if (filename.includes('..')) return null;
  return `${folder}/${filename}`;
}

function inferContentTypeFromKey(key: string): string {
  const extMatch = key.toLowerCase().match(/\.([a-z0-9]{2,5})$/);
  const ext = extMatch ? extMatch[1] : '';
  return EXT_TO_CONTENT_TYPE[ext] || 'application/octet-stream';
}

export async function getImageFromR2Bucket(key: string): Promise<{
  body: ArrayBuffer;
  contentType: string;
  etag?: string;
} | null> {
  const binding = getWorkerR2Binding();
  if (binding) {
    const obj = await binding.get(key);
    if (!obj) return null;
    const body = await obj.arrayBuffer();
    const detected = detectImageContentType(new Uint8Array(body));
    return {
      body,
      contentType: detected?.contentType || obj.httpMetadata?.contentType || inferContentTypeFromKey(key),
      etag: obj.httpEtag,
    };
  }

  const { creds } = getS3Credentials();
  if (creds) {
    const res = await signAndFetchR2({
      creds,
      method: 'GET',
      key,
    });

    if (res.status === 404) return null;
    if (!res.ok) {
      throw new Error(`R2 fetch failed (${res.status})`);
    }

    const body = await res.arrayBuffer();
    const detected = detectImageContentType(new Uint8Array(body));
    return {
      body,
      contentType: detected?.contentType || res.headers.get('content-type') || inferContentTypeFromKey(key),
      etag: res.headers.get('etag') || undefined,
    };
  }

  // Local storage fallback lookup
  const localPath = resolveConfinedLocalPath(key);
  if (!localPath) return null;
  try {
    const fileBuffer = await fs.readFile(localPath);
    const bytes = new Uint8Array(fileBuffer);
    const detected = detectImageContentType(bytes);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return {
      body: copy.buffer,
      contentType: detected?.contentType || inferContentTypeFromKey(key),
    };
  } catch {
    return null;
  }
}

export function resolveR2ObjectUrl(key: string): string {
  const publicBase = resolveR2PublicBaseUrl();
  return publicBase ? `${publicBase}/${key}` : `/api/media/${key}`;
}

export async function headObjectInR2Bucket(key: string): Promise<boolean> {
  const binding = getWorkerR2Binding();
  if (binding) {
    if (typeof binding.head === 'function') {
      const meta = await binding.head(key);
      return Boolean(meta);
    }
    const obj = await binding.get(key);
    return Boolean(obj);
  }

  const { creds } = getS3Credentials();
  if (!creds) return false;

  const res = await signAndFetchR2({
    creds,
    method: 'HEAD',
    key,
  });
  return res.ok;
}

export async function deleteObjectFromR2Bucket(key: string): Promise<void> {
  const binding = getWorkerR2Binding();
  if (binding) {
    await binding.delete(key);
    return;
  }

  const { creds } = getS3Credentials();
  if (!creds) return;

  await signAndFetchR2({
    creds,
    method: 'DELETE',
    key,
  });
}

export async function putDeterministicObjectToR2(input: {
  key: string;
  bytes: Uint8Array;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
  skipIfExists?: boolean;
}): Promise<{ key: string; url: string; uploaded: boolean }> {
  const cacheControl = 'public, max-age=31536000, immutable';
  const resolvedUrl = resolveR2ObjectUrl(input.key);

  if (input.skipIfExists) {
    const exists = await headObjectInR2Bucket(input.key).catch(() => false);
    if (exists) {
      return { key: input.key, url: resolvedUrl, uploaded: false };
    }
  }

  const binding = getWorkerR2Binding();
  if (binding) {
    const copy = new Uint8Array(input.bytes.byteLength);
    copy.set(input.bytes);
    await binding.put(input.key, copy.buffer, {
      httpMetadata: {
        contentType: input.contentType,
        cacheControl,
      },
    });
    return { key: input.key, url: resolvedUrl, uploaded: true };
  }

  const { creds, missingVars } = getS3Credentials();
  if (!creds) {
    throw new Error(
      `Cloudflare R2 storage is not configured. Missing: ${missingVars.join(', ')}.`
    );
  }

  const res = await signAndFetchR2({
    creds,
    method: 'PUT',
    key: input.key,
    body: input.bytes,
    contentType: input.contentType,
    cacheControl,
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Cloudflare R2 upload failed (${res.status}): ${detail.slice(0, 160)}`);
  }

  return { key: input.key, url: resolvedUrl, uploaded: true };
}

export interface R2VerificationResult {
  ok: boolean;
  config: R2ConfigSummary;
  writeOk: boolean;
  readOk: boolean;
  publicUrlOk: boolean | null;
  publicUrlStatus: number | null;
  error?: string;
}

// Minimal valid 1x1 transparent PNG
const R2_PROBE_PNG_BYTES = Uint8Array.from([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0,
  0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 96, 0, 0, 0, 2, 0, 1, 226, 33,
  188, 51, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

export async function verifyR2Connection(): Promise<R2VerificationResult> {
  const config = getR2ConfigStatus();
  if (!config.configured) {
    return {
      ok: false,
      config,
      writeOk: false,
      readOk: false,
      publicUrlOk: null,
      publicUrlStatus: null,
      error: `Missing R2 configuration: ${config.missingVars.join(', ')}`,
    };
  }

  const probeKey = `assets/r2-probe-${Date.now()}.png`;
  let writeOk = false;
  let readOk = false;
  let publicUrlOk: boolean | null = null;
  let publicUrlStatus: number | null = null;

  try {
    await putDeterministicObjectToR2({
      key: probeKey,
      bytes: R2_PROBE_PNG_BYTES,
      contentType: 'image/png',
    });
    writeOk = true;

    const fetched = await getImageFromR2Bucket(probeKey);
    readOk = Boolean(fetched && fetched.body.byteLength >= R2_PROBE_PNG_BYTES.length);

    if (config.publicBaseUrl) {
      try {
        const cdnRes = await fetch(`${config.publicBaseUrl}/${probeKey}`, {
          method: 'GET',
          signal: AbortSignal.timeout(8000),
        });
        publicUrlStatus = cdnRes.status;
        publicUrlOk = cdnRes.ok;
      } catch {
        publicUrlStatus = null;
        publicUrlOk = false;
      }
    }

    return {
      ok: writeOk && readOk,
      config,
      writeOk,
      readOk,
      publicUrlOk,
      publicUrlStatus,
    };
  } catch (error) {
    return {
      ok: false,
      config,
      writeOk,
      readOk,
      publicUrlOk,
      publicUrlStatus,
      error: error instanceof Error ? error.message : 'R2 verification failed',
    };
  } finally {
    if (writeOk) {
      await deleteObjectFromR2Bucket(probeKey).catch(() => {});
    }
  }
}
