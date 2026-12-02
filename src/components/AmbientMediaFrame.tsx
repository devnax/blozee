'use client';

import { useCallback, useEffect, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import EditorialVideoPlayer from '@/components/EditorialVideoPlayer';
import SafeImage from '@/components/SafeImage';

function sampleDominantRgb(
  source: HTMLImageElement | HTMLVideoElement
): string | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, 16, 16);
    const { data } = ctx.getImageData(0, 0, 16, 16);
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 32) continue;
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      count += 1;
    }
    if (count === 0) return null;
    return `rgb(${Math.round(r / count)}, ${Math.round(g / count)}, ${Math.round(b / count)})`;
  } catch {
    return null;
  }
}

interface AmbientMediaFrameProps {
  kind: 'image' | 'video';
  src: string;
  alt?: string;
  fallbackLabel?: string;
  caption?: string;
  postId?: number;
  postSlug?: string;
  enableReels?: boolean;
  fullWidthOnMobile?: boolean;
  className?: string;
}

export default function AmbientMediaFrame({
  kind,
  src,
  alt = 'Post media',
  fallbackLabel,
  caption,
  postId,
  postSlug,
  enableReels = Boolean(postSlug || postId),
  fullWidthOnMobile = false,
  className = '',
}: AmbientMediaFrameProps) {
  const { resolveMediaUrl } = useApp();
  const resolvedSrc =
    src.startsWith('blob:') || src.startsWith('data:') ? src : resolveMediaUrl(src);
  const [ambientColor, setAmbientColor] = useState<string>('rgb(24, 24, 27)');

  useEffect(() => {
    setAmbientColor('rgb(24, 24, 27)');
    if (kind !== 'image' || !resolvedSrc) return;

    let cancelled = false;
    const probe = new Image();
    probe.crossOrigin = 'anonymous';
    probe.onload = () => {
      if (cancelled) return;
      const sampled = sampleDominantRgb(probe);
      if (sampled) setAmbientColor(sampled);
    };
    probe.src = resolvedSrc;
    return () => {
      cancelled = true;
    };
  }, [kind, resolvedSrc]);

  const handleVideoLoadedData = useCallback((el: HTMLVideoElement) => {
    const sampled = sampleDominantRgb(el);
    if (sampled) setAmbientColor(sampled);
  }, []);

  return (
    <div
      className={`relative overflow-hidden flex items-center justify-center w-full rounded-none border-y border-stone-200/80 dark:border-stone-800 ${className}`}
      style={{ backgroundColor: ambientColor }}
    >
      {/* Blurred ambient color backdrop */}
      {kind === 'image' && resolvedSrc ? (
        <img
          src={resolvedSrc}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-125 blur-2xl opacity-75 saturate-150"
        />
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 scale-125 blur-2xl opacity-85"
          style={{
            background: `radial-gradient(circle at 50% 45%, ${ambientColor}, rgba(12, 12, 16, 0.92))`,
          }}
        />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-black/15"
      />

      {/* Centered primary media */}
      {kind === 'video' ? (
        <EditorialVideoPlayer
          src={resolvedSrc}
          postId={postId}
          postSlug={postSlug}
          enableReels={enableReels}
          onVideoLoadedData={handleVideoLoadedData}
          className="relative z-10 w-full"
          videoClassName="w-full h-auto max-h-[512px] sm:max-h-[580px] object-contain"
        />
      ) : (
        <SafeImage
          src={resolvedSrc}
          alt={alt}
          fallbackLabel={fallbackLabel}
          className="relative z-10 block w-full h-auto max-h-[512px] sm:max-h-[580px] object-contain mx-auto"
        />
      )}

      {caption && (
        <span className="absolute inset-x-0 bottom-0 z-20 px-3 py-1.5 bg-gradient-to-t from-black/80 to-transparent text-xs text-white truncate">
          {caption}
        </span>
      )}
    </div>
  );
}
