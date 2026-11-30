'use client';

import {
  Check,
  Crop,
  FlipHorizontal2,
  FlipVertical2,
  Loader2,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

type AspectPreset = 'free' | 'original' | '1:1' | '4:5' | '4:3' | '16:9';
type FilterPreset =
  | 'none'
  | 'vivid'
  | 'warm'
  | 'cool'
  | 'bw'
  | 'moody'
  | 'fade'
  | 'crisp';

interface CropRect {
  x: number; // 0..1 relative to stage
  y: number;
  w: number;
  h: number;
}

interface ImageEditorModalProps {
  open: boolean;
  imageSrc: string;
  initialCaption?: string;
  hideCaption?: boolean;
  onClose: () => void;
  onSave: (blob: Blob, caption: string) => Promise<void>;
  onRemove?: () => void;
}

const FILTER_PRESETS: Array<{ id: FilterPreset; label: string }> = [
  { id: 'none', label: 'Normal' },
  { id: 'vivid', label: 'Vivid' },
  { id: 'crisp', label: 'Crisp' },
  { id: 'warm', label: 'Warm' },
  { id: 'cool', label: 'Cool' },
  { id: 'moody', label: 'Moody' },
  { id: 'fade', label: 'Fade' },
  { id: 'bw', label: 'B&W' },
];

const ASPECT_PRESETS: Array<{ id: AspectPreset; label: string; ratio?: number }> = [
  { id: 'free', label: 'Free' },
  { id: 'original', label: 'Original' },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
];

function buildCssFilter(opts: {
  preset: FilterPreset;
  brightness: number;
  contrast: number;
  saturation: number;
  warmth: number;
  blur: number;
}): string {
  const parts: string[] = [
    `brightness(${opts.brightness}%)`,
    `contrast(${opts.contrast}%)`,
    `saturate(${opts.saturation}%)`,
  ];
  if (opts.warmth > 0) {
    parts.push(`sepia(${Math.round(opts.warmth * 0.6)}%)`);
  } else if (opts.warmth < 0) {
    parts.push(`hue-rotate(${Math.round(opts.warmth * 0.4)}deg)`);
  }
  if (opts.blur > 0) {
    parts.push(`blur(${opts.blur}px)`);
  }

  if (opts.preset === 'vivid') parts.push('saturate(135%)', 'contrast(106%)');
  if (opts.preset === 'crisp') parts.push('contrast(118%)', 'saturate(112%)');
  if (opts.preset === 'warm') parts.push('sepia(24%)', 'saturate(118%)');
  if (opts.preset === 'cool') parts.push('hue-rotate(12deg)', 'saturate(95%)');
  if (opts.preset === 'moody') parts.push('contrast(116%)', 'brightness(92%)', 'saturate(85%)');
  if (opts.preset === 'fade') parts.push('contrast(86%)', 'brightness(106%)', 'saturate(88%)');
  if (opts.preset === 'bw') parts.push('grayscale(100%)', 'contrast(110%)');

  return parts.join(' ');
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function computeAspectCropRect(
  stageW: number,
  stageH: number,
  targetRatio: number | null
): CropRect {
  if (!targetRatio || stageW <= 0 || stageH <= 0) {
    return { x: 0.08, y: 0.08, w: 0.84, h: 0.84 };
  }
  const maxW = stageW * 0.88;
  const maxH = stageH * 0.88;
  let boxW = maxW;
  let boxH = boxW / targetRatio;
  if (boxH > maxH) {
    boxH = maxH;
    boxW = boxH * targetRatio;
  }
  const w = clamp(boxW / stageW, 0.15, 0.96);
  const h = clamp(boxH / stageH, 0.15, 0.96);
  return {
    x: (1 - w) / 2,
    y: (1 - h) / 2,
    w,
    h,
  };
}

export default function ImageEditorModal({
  open,
  imageSrc,
  initialCaption = '',
  hideCaption = false,
  onClose,
  onSave,
  onRemove,
}: ImageEditorModalProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);

  const [loadingImg, setLoadingImg] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 800, h: 600 });
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 560, h: 340 });

  // Transform & Crop state
  const [rotation, setRotation] = useState(0); // 90-deg steps
  const [straighten, setStraighten] = useState(0); // -45..45 deg
  const [flipX, setFlipX] = useState(false);
  const [flipY, setFlipY] = useState(false);
  const [zoom, setZoom] = useState(1); // 1..3
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 }); // px offset
  const [aspect, setAspect] = useState<AspectPreset>('original');
  const [cropRect, setCropRect] = useState<CropRect>({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });

  // Filter & Adjust state
  const [filterPreset, setFilterPreset] = useState<FilterPreset>('none');
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [warmth, setWarmth] = useState(0);
  const [blur, setBlur] = useState(0);
  const [caption, setCaption] = useState(initialCaption);

  // Dragging state (pan image or resize crop handles)
  const [isDragging, setIsDragging] = useState(false);
  const dragModeRef = useRef<
    | null
    | { type: 'pan'; startX: number; startY: number; origPanX: number; origPanY: number }
    | {
        type: 'crop-handle';
        handle: 'nw' | 'ne' | 'sw' | 'se' | 'move';
        startX: number;
        startY: number;
        origRect: CropRect;
      }
  >(null);

  const totalRotation = rotation + straighten;

  const getTargetRatio = useCallback(
    (preset: AspectPreset, nat: { w: number; h: number }, rotDeg: number): number | null => {
      if (preset === 'free') return null;
      if (preset === 'original') {
        const swap = Math.abs(rotDeg % 180) === 90;
        return swap ? nat.h / nat.w : nat.w / nat.h;
      }
      const found = ASPECT_PRESETS.find((a) => a.id === preset);
      return found?.ratio ?? null;
    },
    []
  );

  // Measure stage container
  useEffect(() => {
    if (!open) return;
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ w: rect.width, h: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, loadingImg]);

  // Load image on open
  useEffect(() => {
    if (!open || !imageSrc) return;
    setRotation(0);
    setStraighten(0);
    setFlipX(false);
    setFlipY(false);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setAspect('original');
    setFilterPreset('none');
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
    setWarmth(0);
    setBlur(0);
    setCaption(initialCaption);
    setLoadError('');
    setLoadingImg(true);

    let active = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!active) return;
      loadedImageRef.current = img;
      const nat = { w: img.naturalWidth || img.width || 800, h: img.naturalHeight || img.height || 600 };
      setNaturalSize(nat);
      setLoadingImg(false);
    };
    img.onerror = () => {
      if (!active) return;
      setLoadError('Unable to load image for editing.');
      setLoadingImg(false);
    };
    img.src = imageSrc;

    return () => {
      active = false;
    };
  }, [open, imageSrc, initialCaption]);

  // Recompute crop box when aspect or stage size changes
  useEffect(() => {
    if (loadingImg) return;
    const ratio = getTargetRatio(aspect, naturalSize, rotation);
    setCropRect(computeAspectCropRect(stageSize.w, stageSize.h, ratio));
  }, [aspect, stageSize.w, stageSize.h, naturalSize, rotation, loadingImg, getTargetRatio]);

  const activeFilterCss = useMemo(
    () =>
      buildCssFilter({
        preset: filterPreset,
        brightness,
        contrast,
        saturation,
        warmth,
        blur,
      }),
    [filterPreset, brightness, contrast, saturation, warmth, blur]
  );

  // Base rendered image dimensions inside the stage at zoom = 1
  const baseImageDims = useMemo(() => {
    const swap = Math.abs(rotation % 180) === 90;
    const effW = swap ? naturalSize.h : naturalSize.w;
    const effH = swap ? naturalSize.w : naturalSize.h;
    const maxW = stageSize.w * 0.88;
    const maxH = stageSize.h * 0.88;
    const scale = Math.min(maxW / effW, maxH / effH);
    return {
      w: effW * scale,
      h: effH * scale,
      baseScale: scale,
    };
  }, [naturalSize, rotation, stageSize]);

  // Pointer drag handlers for pan & crop handles
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragModeRef.current;
      if (!drag) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;

      if (drag.type === 'pan') {
        setPan({ x: drag.origPanX + dx, y: drag.origPanY + dy });
        return;
      }

      if (drag.type === 'crop-handle' && stageSize.w > 0 && stageSize.h > 0) {
        const ndx = dx / stageSize.w;
        const ndy = dy / stageSize.h;
        const orig = drag.origRect;
        const minSize = 0.14;
        const lockedRatio = getTargetRatio(aspect, naturalSize, rotation);

        if (drag.handle === 'move') {
          setCropRect({
            ...orig,
            x: clamp(orig.x + ndx, 0.02, 0.98 - orig.w),
            y: clamp(orig.y + ndy, 0.02, 0.98 - orig.h),
          });
          return;
        }

        let x = orig.x;
        let y = orig.y;
        let w = orig.w;
        let h = orig.h;

        if (drag.handle.includes('e')) {
          w = clamp(orig.w + ndx, minSize, 0.98 - orig.x);
        }
        if (drag.handle.includes('s')) {
          h = clamp(orig.h + ndy, minSize, 0.98 - orig.y);
        }
        if (drag.handle.includes('w')) {
          const nextX = clamp(orig.x + ndx, 0.02, orig.x + orig.w - minSize);
          w = orig.x + orig.w - nextX;
          x = nextX;
        }
        if (drag.handle.includes('n')) {
          const nextY = clamp(orig.y + ndy, 0.02, orig.y + orig.h - minSize);
          h = orig.y + orig.h - nextY;
          y = nextY;
        }

        if (lockedRatio) {
          // Maintain locked aspect ratio in stage pixels
          const pxW = w * stageSize.w;
          const pxH = pxW / lockedRatio;
          const nextH = pxH / stageSize.h;
          if (y + nextH <= 0.98 && nextH >= minSize) {
            h = nextH;
          } else {
            const clampedH = clamp(nextH, minSize, 0.98 - y);
            h = clampedH;
            w = (clampedH * stageSize.h * lockedRatio) / stageSize.w;
          }
        }

        setCropRect({ x, y, w, h });
      }
    };

    const onUp = () => {
      if (dragModeRef.current) {
        dragModeRef.current = null;
        setIsDragging(false);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [aspect, getTargetRatio, naturalSize, rotation, stageSize]);

  if (!open) return null;

  const handleReset = () => {
    setRotation(0);
    setStraighten(0);
    setFlipX(false);
    setFlipY(false);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setAspect('original');
    setFilterPreset('none');
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
    setWarmth(0);
    setBlur(0);
  };

  const handleWheelZoom = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    setZoom((z) => Number(clamp(z + delta, 1, 3).toFixed(2)));
  };

  const handleApply = async () => {
    const img = loadedImageRef.current;
    if (!img) return;
    setSaving(true);
    setLoadError('');
    try {
      const cropPxW = cropRect.w * stageSize.w;
      const cropPxH = cropRect.h * stageSize.h;
      const cropCenterX = (cropRect.x + cropRect.w / 2) * stageSize.w;
      const cropCenterY = (cropRect.y + cropRect.h / 2) * stageSize.h;

      const stageCenterX = stageSize.w / 2;
      const stageCenterY = stageSize.h / 2;

      const maxDim = 1600;
      const exportScale = Math.min(4, maxDim / Math.max(cropPxW, cropPxH));
      const outW = Math.max(1, Math.round(cropPxW * exportScale));
      const outH = Math.max(1, Math.round(cropPxH * exportScale));

      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = outW;
      exportCanvas.height = outH;
      const ctx = exportCanvas.getContext('2d');
      if (!ctx) throw new Error('Canvas not supported.');

      ctx.clearRect(0, 0, outW, outH);
      ctx.save();
      ctx.filter = activeFilterCss;

      // Map stage coordinates -> export canvas coordinates
      const imgCenterOnStageX = stageCenterX + pan.x;
      const imgCenterOnStageY = stageCenterY + pan.y;
      const offsetFromCropCenterX = (imgCenterOnStageX - cropCenterX) * exportScale;
      const offsetFromCropCenterY = (imgCenterYOffset(imgCenterOnStageY, cropCenterY)) * exportScale;

      ctx.translate(outW / 2 + offsetFromCropCenterX, outH / 2 + offsetFromCropCenterY);
      ctx.rotate((totalRotation * Math.PI) / 180);

      const totalScale = baseImageDims.baseScale * zoom * exportScale;
      ctx.scale(flipX ? -totalScale : totalScale, flipY ? -totalScale : totalScale);
      ctx.drawImage(
        img,
        -naturalSize.w / 2,
        -naturalSize.h / 2,
        naturalSize.w,
        naturalSize.h
      );
      ctx.restore();

      const blob = await new Promise<Blob | null>((resolve) =>
        exportCanvas.toBlob((b) => resolve(b), 'image/webp', 0.92)
      );
      const finalBlob =
        blob ||
        (await new Promise<Blob | null>((resolve) =>
          exportCanvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92)
        ));
      if (!finalBlob) {
        throw new Error('Could not export edited image.');
      }
      await onSave(finalBlob, caption.trim());
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to save edited image.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent
        overlayClassName="z-[60] bg-black/75 backdrop-blur-xs"
        className="z-[60] p-0 overflow-hidden sm:max-w-2xl gap-0"
      >
        <DialogHeader className="px-4 py-3 border-b border-stone-200/80 dark:border-stone-800 flex-row items-center justify-between space-y-0">
          <DialogTitle className="text-sm font-semibold flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" />
            <span>Image Studio</span>
          </DialogTitle>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={handleReset}
            className="text-xs text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 mr-6"
          >
            Reset all
          </Button>
        </DialogHeader>

        {/* Interactive Dark Studio Viewport */}
        <div
          ref={stageRef}
          onWheel={handleWheelZoom}
          onPointerDown={(e) => {
            if (loadingImg || loadError) return;
            dragModeRef.current = {
              type: 'pan',
              startX: e.clientX,
              startY: e.clientY,
              origPanX: pan.x,
              origPanY: pan.y,
            };
            setIsDragging(true);
          }}
          className="relative w-full h-[320px] sm:h-[360px] bg-stone-950 overflow-hidden select-none touch-none cursor-grab active:cursor-grabbing flex items-center justify-center"
        >
          {loadingImg ? (
            <Loader2 className="w-6 h-6 animate-spin text-stone-400" />
          ) : loadError ? (
            <p className="text-xs text-red-400 text-center px-4">{loadError}</p>
          ) : (
            <>
              {/* Transformed Image Layer */}
              <img
                src={imageSrc}
                alt="Editing preview"
                draggable={false}
                crossOrigin="anonymous"
                style={{
                  width: `${naturalSize.w * baseImageDims.baseScale}px`,
                  height: `${naturalSize.h * baseImageDims.baseScale}px`,
                  maxWidth: 'none',
                  maxHeight: 'none',
                  filter: activeFilterCss,
                  transform: `translate(${pan.x}px, ${pan.y}px) rotate(${totalRotation}deg) scale(${
                    flipX ? -zoom : zoom
                  }, ${flipY ? -zoom : zoom})`,
                  transition: isDragging ? 'none' : 'transform 120ms ease-out',
                }}
                className="pointer-events-none select-none"
              />

              {/* Visual Crop Frame + Vignette Mask */}
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  dragModeRef.current = {
                    type: 'crop-handle',
                    handle: 'move',
                    startX: e.clientX,
                    startY: e.clientY,
                    origRect: cropRect,
                  };
                  setIsDragging(true);
                }}
                style={{
                  left: `${cropRect.x * 100}%`,
                  top: `${cropRect.y * 100}%`,
                  width: `${cropRect.w * 100}%`,
                  height: `${cropRect.h * 100}%`,
                  boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.58)',
                }}
                className="absolute border border-white/90 cursor-move"
              >
                {/* Rule of Thirds Grid */}
                <div
                  className={`pointer-events-none absolute inset-0 transition-opacity duration-150 ${
                    isDragging ? 'opacity-70' : 'opacity-25'
                  }`}
                >
                  <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/60" />
                  <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/60" />
                  <div className="absolute top-1/3 left-0 right-0 h-px bg-white/60" />
                  <div className="absolute top-2/3 left-0 right-0 h-px bg-white/60" />
                </div>

                {/* Corner Resize Handles */}
                {(
                  [
                    { id: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize border-t-2 border-l-2' },
                    { id: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize border-t-2 border-r-2' },
                    { id: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize border-b-2 border-l-2' },
                    { id: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize border-b-2 border-r-2' },
                  ] as const
                ).map((h) => (
                  <div
                    key={h.id}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      dragModeRef.current = {
                        type: 'crop-handle',
                        handle: h.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origRect: cropRect,
                      };
                      setIsDragging(true);
                    }}
                    className={`absolute w-4 h-4 border-white ${h.cls}`}
                  />
                ))}
              </div>

              {/* Subtle HUD Pill */}
              <div className="pointer-events-none absolute bottom-2.5 left-3 px-2 py-0.5 rounded-full bg-black/60 text-white/90 text-[11px] font-medium backdrop-blur-xs">
                Drag box to move · Scroll to zoom ({Math.round(zoom * 100)}%)
              </div>
            </>
          )}
        </div>

        {/* Tabbed Pro Controls */}
        <div className="p-4 space-y-3 bg-white dark:bg-[#161922]">
          <Tabs defaultValue="crop" className="w-full">
            <TabsList className="grid w-full grid-cols-3 h-9">
              <TabsTrigger value="crop" className="text-xs gap-1.5">
                <Crop className="w-3.5 h-3.5" />
                Crop & Rotate
              </TabsTrigger>
              <TabsTrigger value="filters" className="text-xs gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Filters
              </TabsTrigger>
              <TabsTrigger value="adjust" className="text-xs gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Adjust
              </TabsTrigger>
            </TabsList>

            {/* TAB 1: CROP, ZOOM & ROTATE */}
            <TabsContent value="crop" className="pt-3 space-y-3">
              {/* Aspect Ratio Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {ASPECT_PRESETS.map((a) => (
                    <Button
                      key={a.id}
                      type="button"
                      size="xs"
                      variant={aspect === a.id ? 'default' : 'outline'}
                      onClick={() => setAspect(a.id)}
                    >
                      {a.label}
                    </Button>
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="outline"
                    onClick={() => setRotation((r) => (r - 90 + 360) % 360)}
                    title="Rotate left 90°"
                    aria-label="Rotate left 90 degrees"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="outline"
                    onClick={() => setRotation((r) => (r + 90) % 360)}
                    title="Rotate right 90°"
                    aria-label="Rotate right 90 degrees"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant={flipX ? 'default' : 'outline'}
                    onClick={() => setFlipX((v) => !v)}
                    title="Flip horizontal"
                    aria-label="Flip horizontal"
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant={flipY ? 'default' : 'outline'}
                    onClick={() => setFlipY((v) => !v)}
                    title="Flip vertical"
                    aria-label="Flip vertical"
                  >
                    <FlipVertical2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>

              {/* Zoom & Straighten Sliders */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-stone-600 dark:text-stone-300">Zoom</span>
                    <span className="tabular-nums text-stone-400">{Math.round(zoom * 100)}%</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Number(clamp(z - 0.15, 1, 3).toFixed(2)))}
                      aria-label="Zoom out"
                      className="text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <Slider
                      min={100}
                      max={300}
                      step={5}
                      value={[Math.round(zoom * 100)]}
                      onValueChange={(vals) => setZoom((vals[0] ?? 100) / 100)}
                      className="flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Number(clamp(z + 0.15, 1, 3).toFixed(2)))}
                      aria-label="Zoom in"
                      className="text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-stone-600 dark:text-stone-300">
                      Straighten
                    </span>
                    <span className="tabular-nums text-stone-400">{straighten}°</span>
                  </div>
                  <Slider
                    min={-45}
                    max={45}
                    step={1}
                    value={[straighten]}
                    onValueChange={(vals) => setStraighten(vals[0] ?? 0)}
                  />
                </div>
              </div>
            </TabsContent>

            {/* TAB 2: VISUAL FILTER THUMBNAILS */}
            <TabsContent value="filters" className="pt-3">
              <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                {FILTER_PRESETS.map((f) => {
                  const active = filterPreset === f.id;
                  const thumbCss = buildCssFilter({
                    preset: f.id,
                    brightness: 100,
                    contrast: 100,
                    saturation: 100,
                    warmth: 0,
                    blur: 0,
                  });
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFilterPreset(f.id)}
                      className="flex flex-col items-center gap-1 shrink-0 group"
                    >
                      <div
                        className={`w-14 h-14 rounded-lg overflow-hidden border-2 transition-all ${
                          active
                            ? 'border-[#9a3412] dark:border-[#ea8c55] scale-[1.03]'
                            : 'border-transparent group-hover:border-stone-300 dark:group-hover:border-stone-700'
                        }`}
                      >
                        <img
                          src={imageSrc}
                          alt={f.label}
                          style={{ filter: thumbCss }}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <span
                        className={`text-[11px] font-medium ${
                          active
                            ? 'text-[#9a3412] dark:text-[#ea8c55] font-semibold'
                            : 'text-stone-500 dark:text-stone-400'
                        }`}
                      >
                        {f.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </TabsContent>

            {/* TAB 3: PRO ADJUSTMENT SLIDERS */}
            <TabsContent value="adjust" className="pt-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-stone-600 dark:text-stone-300">Brightness</span>
                    <span className="tabular-nums text-stone-400">{brightness}%</span>
                  </div>
                  <Slider
                    min={50}
                    max={150}
                    step={1}
                    value={[brightness]}
                    onValueChange={(v) => setBrightness(v[0] ?? 100)}
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-stone-600 dark:text-stone-300">Contrast</span>
                    <span className="tabular-nums text-stone-400">{contrast}%</span>
                  </div>
                  <Slider
                    min={50}
                    max={150}
                    step={1}
                    value={[contrast]}
                    onValueChange={(v) => setContrast(v[0] ?? 100)}
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-stone-600 dark:text-stone-300">Saturation</span>
                    <span className="tabular-nums text-stone-400">{saturation}%</span>
                  </div>
                  <Slider
                    min={0}
                    max={200}
                    step={1}
                    value={[saturation]}
                    onValueChange={(v) => setSaturation(v[0] ?? 100)}
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-stone-600 dark:text-stone-300">Warmth</span>
                    <span className="tabular-nums text-stone-400">
                      {warmth > 0 ? `+${warmth}` : warmth}
                    </span>
                  </div>
                  <Slider
                    min={-50}
                    max={50}
                    step={1}
                    value={[warmth]}
                    onValueChange={(v) => setWarmth(v[0] ?? 0)}
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-stone-600 dark:text-stone-300">Softness / Blur</span>
                    <span className="tabular-nums text-stone-400">{blur}px</span>
                  </div>
                  <Slider
                    min={0}
                    max={6}
                    step={0.5}
                    value={[blur]}
                    onValueChange={(v) => setBlur(v[0] ?? 0)}
                  />
                </div>
              </div>
            </TabsContent>
          </Tabs>

          {!hideCaption && (
            <Input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Add an image caption (optional)..."
              maxLength={180}
              className="h-8 text-xs"
            />
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-200/80 dark:border-stone-800">
            <div>
              {onRemove && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onRemove}
                  className="text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-red-700"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1" />
                  Remove
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onClose}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={saving || loadingImg || Boolean(loadError)}
                onClick={() => void handleApply()}
                className="text-xs"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                ) : (
                  <Check className="w-3.5 h-3.5 mr-1" />
                )}
                Apply
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function imgCenterYOffset(imgCenterY: number, cropCenterY: number): number {
  return imgCenterY - cropCenterY;
}
