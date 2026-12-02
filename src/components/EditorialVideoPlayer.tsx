'use client';

import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import ReelsPlayerModal from '@/components/ReelsPlayerModal';
import { getReelPath } from '@/lib/sanitize';

interface EditorialVideoPlayerProps {
  src: string;
  postId?: number;
  postSlug?: string;
  enableReels?: boolean;
  className?: string;
  videoClassName?: string;
  defaultMuted?: boolean;
  autoPlayOnVisible?: boolean;
  compact?: boolean;
  onVideoLoadedData?: (el: HTMLVideoElement) => void;
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 2] as const;

function formatVideoTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export default function EditorialVideoPlayer({
  src,
  postId,
  postSlug,
  enableReels = Boolean(postSlug || postId),
  className = '',
  videoClassName = 'w-full h-auto max-h-[512px] sm:max-h-[580px] object-contain',
  defaultMuted = false,
  autoPlayOnVisible = true,
  compact = false,
  onVideoLoadedData,
}: EditorialVideoPlayerProps) {
  const router = useRouter();
  const { resolveMediaUrl } = useApp();
  const resolvedSrc =
    src.startsWith('blob:') || src.startsWith('data:') ? src : resolveMediaUrl(src);

  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const userPausedRef = useRef(false);
  const userManuallyMutedRef = useRef(defaultMuted);
  const autoMutedRef = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(defaultMuted);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speedIdx, setSpeedIdx] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [reelsOpen, setReelsOpen] = useState(false);

  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setHasError(false);
    userPausedRef.current = false;
  }, [resolvedSrc]);

  useEffect(() => {
    const handleUnlockAudio = () => {
      const el = videoRef.current;
      if (!el || !autoMutedRef.current || userManuallyMutedRef.current) return;
      el.muted = false;
      autoMutedRef.current = false;
      setMuted(false);
    };
    window.addEventListener('pointerdown', handleUnlockAudio, { passive: true });
    window.addEventListener('keydown', handleUnlockAudio, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlockAudio);
      window.removeEventListener('keydown', handleUnlockAudio);
    };
  }, []);

  useEffect(() => {
    if (!autoPlayOnVisible) return;
    const container = containerRef.current;
    const video = videoRef.current;
    if (!container || !video || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
          if (!userPausedRef.current && video.paused) {
            void video.play().catch(() => {
              // Browsers block unmuted autoplay before user interaction; fall back to muted
              if (!userManuallyMutedRef.current) {
                autoMutedRef.current = true;
                video.muted = true;
                setMuted(true);
                void video.play().catch(() => {});
              }
            });
          }
        } else if (!video.paused) {
          video.pause();
        }
      },
      { threshold: [0, 0.55] }
    );

    observer.observe(container);
    return () => observer.disconnect();
  }, [autoPlayOnVisible, resolvedSrc]);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const togglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (autoMutedRef.current && !userManuallyMutedRef.current) {
      el.muted = false;
      autoMutedRef.current = false;
      setMuted(false);
    }
    if (el.paused || el.ended) {
      userPausedRef.current = false;
      void el.play().catch(() => {});
    } else {
      userPausedRef.current = true;
      el.pause();
    }
  }, []);

  const toggleMute = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    const next = !el.muted;
    el.muted = next;
    autoMutedRef.current = false;
    userManuallyMutedRef.current = next;
    setMuted(next);
  }, []);

  const cycleSpeed = useCallback(() => {
    const nextIdx = (speedIdx + 1) % SPEED_OPTIONS.length;
    setSpeedIdx(nextIdx);
    if (videoRef.current) {
      videoRef.current.playbackRate = SPEED_OPTIONS[nextIdx];
    }
  }, [speedIdx]);

  const toggleFullscreen = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    if (document.fullscreenElement === container) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void container.requestFullscreen?.().catch(() => {});
    }
  }, []);

  const handleSeek = useCallback((nextTime: number) => {
    const el = videoRef.current;
    if (!el || !Number.isFinite(nextTime)) return;
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
  }, []);

  const progressPct =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const showControls = !playing || hovered || isFullscreen;

  return (
    <>
    <div
      ref={containerRef}
      onClick={(e) => {
        e.stopPropagation();
        if (enableReels && (postSlug || postId)) {
          videoRef.current?.pause();
          router.push(getReelPath({ id: postId ?? 0, slug: postSlug }));
        } else if (enableReels) {
          videoRef.current?.pause();
          setReelsOpen(true);
        } else {
          togglePlay();
        }
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`relative group/player flex items-center justify-center bg-black select-none overflow-hidden ${className}`}
    >
      <video
        ref={videoRef}
        src={resolvedSrc}
        muted={muted}
        playsInline
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration || 0);
        }}
        onLoadedData={(e) => {
          setDuration(e.currentTarget.duration || 0);
          onVideoLoadedData?.(e.currentTarget);
        }}
        onError={() => setHasError(true)}
        className={`block cursor-pointer ${
          isFullscreen ? 'w-full h-full max-h-screen object-contain' : videoClassName
        }`}
      />

      {hasError && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-stone-950/90 text-stone-300 px-4 text-center"
        >
          <p className="text-xs font-medium">Unable to load video preview.</p>
        </div>
      )}

      {/* Center Play Overlay when paused */}
      {!playing && !hasError && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            togglePlay();
          }}
          aria-label="Play video"
          className={`absolute z-20 inline-flex items-center justify-center rounded-full bg-white/95 dark:bg-stone-900/95 text-stone-950 dark:text-stone-50 shadow-lg ring-1 ring-black/10 dark:ring-white/15 transition-transform duration-150 hover:scale-105 hover:text-[#9a3412] dark:hover:text-[#ea8c55] ${
            compact ? 'w-10 h-10' : 'w-14 h-14'
          }`}
        >
          <Play className={`${compact ? 'w-4 h-4' : 'w-6 h-6'} translate-x-0.5 fill-current`} />
        </button>
      )}

      {/* Sleek Editorial Bottom Controls */}
      {!hasError && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/85 via-black/50 to-transparent pt-7 pb-2.5 px-3 transition-opacity duration-200 ${
            showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          {/* Progress Scrubber */}
          <div className="relative flex items-center h-3 mb-1.5 group/seek">
            <div className="w-full h-1 rounded-full bg-white/25 overflow-hidden">
              <div
                className="h-full bg-[#ea8c55] transition-[width] duration-75"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={duration || 0}
              step={0.1}
              value={Math.min(currentTime, duration || 0)}
              onChange={(e) => handleSeek(Number(e.target.value))}
              aria-label="Seek video"
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={playing ? 'Pause' : 'Play'}
                className="p-1 rounded-md hover:bg-white/15 transition-colors"
              >
                {playing ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current" />
                )}
              </button>

              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Unmute' : 'Mute'}
                className="p-1 rounded-md hover:bg-white/15 transition-colors"
              >
                {muted ? (
                  <VolumeX className="w-4 h-4 text-stone-300" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>

              {!compact && (
                <span className="text-[11px] font-medium tabular-nums text-stone-200">
                  {formatVideoTime(currentTime)} / {formatVideoTime(duration)}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {!compact && (
                <button
                  type="button"
                  onClick={cycleSpeed}
                  aria-label="Playback speed"
                  className="px-1.5 py-0.5 rounded text-[11px] font-semibold tabular-nums text-stone-200 hover:bg-white/15 transition-colors"
                >
                  {SPEED_OPTIONS[speedIdx]}x
                </button>
              )}

              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                className="p-1 rounded-md hover:bg-white/15 transition-colors"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>

    {reelsOpen && (
      <ReelsPlayerModal
        open={reelsOpen}
        initialPostId={postId}
        initialPostSlug={postSlug}
        onClose={() => setReelsOpen(false)}
      />
    )}
    </>
  );
}
