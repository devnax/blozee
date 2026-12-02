'use client';

import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useApp } from '@/components/AppProviders';

export interface ImagePlayerItem {
  url: string;
  caption?: string;
}

interface ImagePlayerModalProps {
  open: boolean;
  images: ImagePlayerItem[];
  initialIndex?: number;
  onClose: () => void;
}

function sampleRgbFromImageElement(img: HTMLImageElement): string | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 20;
    canvas.height = 20;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, 20, 20);
    const { data } = ctx.getImageData(0, 0, 20, 20);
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

export default function ImagePlayerModal({
  open,
  images,
  initialIndex = 0,
  onClose,
}: ImagePlayerModalProps) {
  const { resolveMediaUrl } = useApp();
  const [activeIndex, setActiveIndex] = useState(0);
  const [bgColor, setBgColor] = useState('rgb(18, 18, 22)');

  useEffect(() => {
    if (!open) return;
    const clamped = Math.max(0, Math.min(initialIndex, Math.max(0, images.length - 1)));
    setActiveIndex(clamped);
  }, [open, initialIndex, images.length]);

  const current = images[activeIndex];
  const resolvedSrc = current
    ? current.url.startsWith('blob:') || current.url.startsWith('data:')
      ? current.url
      : resolveMediaUrl(current.url)
    : '';

  useEffect(() => {
    setBgColor('rgb(18, 18, 22)');
    if (!open || !resolvedSrc) return;
    let cancelled = false;
    const probe = new Image();
    probe.crossOrigin = 'anonymous';
    probe.onload = () => {
      if (cancelled) return;
      const sampled = sampleRgbFromImageElement(probe);
      if (sampled) setBgColor(sampled);
    };
    probe.src = resolvedSrc;
    return () => {
      cancelled = true;
    };
  }, [open, resolvedSrc]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight' && images.length > 1) {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % images.length);
      } else if (e.key === 'ArrowLeft' && images.length > 1) {
        e.preventDefault();
        setActiveIndex((prev) => (prev - 1 + images.length) % images.length);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, images.length, onClose]);

  const goPrev = () => {
    if (images.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  const goNext = () => {
    if (images.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % images.length);
  };

  return (
    <AnimatePresence>
      {open && current && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Image player"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden select-none"
          style={{
            backgroundColor: bgColor,
            transition: 'background-color 350ms ease',
          }}
        >
          {/* Ambient Blurred Color Layer sampled from Image */}
          <img
            src={resolvedSrc}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-125 blur-3xl opacity-65 saturate-150"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-black/40 backdrop-blur-xl"
          />

          {/* Top Bar */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative z-20 w-full flex items-center justify-between px-4 sm:px-6 py-3.5 text-white"
          >
            <span className="text-xs sm:text-sm font-semibold tabular-nums px-2.5 py-1 rounded-full bg-black/45 border border-white/15">
              {activeIndex + 1} / {images.length}
            </span>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close image player"
              className="w-9 h-9 rounded-full bg-black/50 hover:bg-black/75 border border-white/15 text-white inline-flex items-center justify-center transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Center Image Stage + Left/Right Arrows */}
          <div className="relative z-10 flex-1 w-full flex items-center justify-center px-3 sm:px-14 min-h-0">
            {images.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goPrev();
                }}
                aria-label="Previous image"
                className="absolute left-2 sm:left-5 z-20 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/55 hover:bg-black/80 border border-white/20 text-white inline-flex items-center justify-center transition-transform hover:scale-105"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            <img
              key={`${resolvedSrc}-${activeIndex}`}
              src={resolvedSrc}
              alt={current.caption || `Image ${activeIndex + 1}`}
              referrerPolicy="no-referrer"
              onClick={(e) => e.stopPropagation()}
              className="max-h-[75vh] max-w-full rounded-xl object-contain shadow-2xl"
            />

            {images.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goNext();
                }}
                aria-label="Next image"
                className="absolute right-2 sm:right-5 z-20 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/55 hover:bg-black/80 border border-white/20 text-white inline-flex items-center justify-center transition-transform hover:scale-105"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Bottom Caption & Thumbnails */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative z-20 w-full px-4 pb-4 pt-2 flex flex-col items-center gap-2.5"
          >
            {current.caption && (
              <p className="text-sm text-white/95 max-w-2xl text-center bg-black/40 px-3.5 py-1.5 rounded-lg">
                {current.caption}
              </p>
            )}

            {images.length > 1 && (
              <div className="flex items-center gap-2 max-w-full overflow-x-auto py-1 px-2">
                {images.map((img, idx) => {
                  const thumbSrc =
                    img.url.startsWith('blob:') || img.url.startsWith('data:')
                      ? img.url
                      : resolveMediaUrl(img.url);
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={`${img.url}-${idx}`}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      aria-label={`View image ${idx + 1}`}
                      className={`w-12 h-12 rounded-lg overflow-hidden border-2 shrink-0 transition-all ${
                        isActive
                          ? 'border-[#ea8c55] scale-105 shadow-md'
                          : 'border-white/25 opacity-65 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={thumbSrc}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
