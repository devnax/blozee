'use client';

import {
  Check,
  Crop,
  FlipHorizontal2,
  Loader2,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';

type AspectPreset = 'original' | '1:1' | '16:9' | '4:3';
type FilterPreset = 'none' | 'vivid' | 'warm' | 'cool' | 'bw';

interface ImageEditorModalProps {
  open: boolean;
  imageSrc: string;
  initialCaption?: string;
  hideCaption?: boolean;
  onClose: () => void;
  onSave: (blob: Blob, caption: string) => Promise<void>;
  onRemove?: () => void;
}

function buildCssFilter(
  preset: FilterPreset,
  brightness: number,
  contrast: number
): string {
  const parts = [`brightness(${brightness}%)`, `contrast(${contrast}%)`];
  if (preset === 'vivid') parts.push('saturate(135%)');
  if (preset === 'warm') parts.push('sepia(24%)', 'saturate(120%)');
  if (preset === 'cool') parts.push('hue-rotate(12deg)', 'saturate(95%)');
  if (preset === 'bw') parts.push('grayscale(100%)');
  return parts.join(' ');
}

function drawEditedCanvas(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  opts: {
    rotation: number;
    flipX: boolean;
    aspect: AspectPreset;
    filter: string;
    maxDimension: number;
  }
) {
  const natW = img.naturalWidth || img.width || 800;
  const natH = img.naturalHeight || img.height || 600;
  const rotRad = (opts.rotation * Math.PI) / 180;
  const swapAxes = Math.abs(opts.rotation % 180) === 90;
  const rotW = swapAxes ? natH : natW;
  const rotH = swapAxes ? natW : natH;

  // Compute centered crop dimensions on rotated space
  let cropW = rotW;
  let cropH = rotH;
  if (opts.aspect !== 'original') {
    const targetRatio =
      opts.aspect === '1:1' ? 1 : opts.aspect === '16:9' ? 16 / 9 : 4 / 3;
    const currentRatio = rotW / rotH;
    if (currentRatio > targetRatio) {
      cropW = Math.round(rotH * targetRatio);
    } else {
      cropH = Math.round(rotW / targetRatio);
    }
  }

  const scale = Math.min(1, opts.maxDimension / Math.max(cropW, cropH));
  const outW = Math.max(1, Math.round(cropW * scale));
  const outH = Math.max(1, Math.round(cropH * scale));

  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, outW, outH);
  ctx.save();
  ctx.filter = opts.filter;
  ctx.translate(outW / 2, outH / 2);
  ctx.scale(opts.flipX ? -scale : scale, scale);
  ctx.rotate(rotRad);
  ctx.drawImage(img, -natW / 2, -natH / 2, natW, natH);
  ctx.restore();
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
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);

  const [loadingImg, setLoadingImg] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);

  const [rotation, setRotation] = useState(0);
  const [flipX, setFlipX] = useState(false);
  const [aspect, setAspect] = useState<AspectPreset>('original');
  const [filterPreset, setFilterPreset] = useState<FilterPreset>('none');
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [caption, setCaption] = useState(initialCaption);

  useEffect(() => {
    if (!open || !imageSrc) return;
    setRotation(0);
    setFlipX(false);
    setAspect('original');
    setFilterPreset('none');
    setBrightness(100);
    setContrast(100);
    setCaption(initialCaption);
    setLoadError('');
    setLoadingImg(true);

    let active = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!active) return;
      loadedImageRef.current = img;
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

  useEffect(() => {
    if (!open || loadingImg || loadError) return;
    const canvas = previewCanvasRef.current;
    const img = loadedImageRef.current;
    if (!canvas || !img) return;
    drawEditedCanvas(canvas, img, {
      rotation,
      flipX,
      aspect,
      filter: buildCssFilter(filterPreset, brightness, contrast),
      maxDimension: 640,
    });
  }, [open, loadingImg, loadError, rotation, flipX, aspect, filterPreset, brightness, contrast]);

  if (!open) return null;

  const handleReset = () => {
    setRotation(0);
    setFlipX(false);
    setAspect('original');
    setFilterPreset('none');
    setBrightness(100);
    setContrast(100);
  };

  const handleApply = async () => {
    const img = loadedImageRef.current;
    if (!img) return;
    setSaving(true);
    setLoadError('');
    try {
      const exportCanvas = document.createElement('canvas');
      drawEditedCanvas(exportCanvas, img, {
        rotation,
        flipX,
        aspect,
        filter: buildCssFilter(filterPreset, brightness, contrast),
        maxDimension: 1600,
      });

      const blob = await new Promise<Blob | null>((resolve) =>
        exportCanvas.toBlob((b) => resolve(b), 'image/webp', 0.9)
      );
      const finalBlob =
        blob ||
        (await new Promise<Blob | null>((resolve) =>
          exportCanvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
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
        overlayClassName="z-[60] bg-black/70"
        className="z-[60] p-0 overflow-hidden sm:max-w-lg"
      >
        <DialogHeader className="px-4 py-3 border-b border-stone-200/80 dark:border-stone-800">
          <DialogTitle className="text-sm flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[#9a3412] dark:text-[#ea8c55]" />
            <span>Edit Image</span>
          </DialogTitle>
        </DialogHeader>

        <div className="p-4 space-y-3.5 max-h-[82vh] overflow-y-auto">
          {/* Canvas Preview */}
          <div className="rounded-xl bg-stone-100 dark:bg-[#0d0f14] border border-stone-200 dark:border-stone-800 flex items-center justify-center p-2 min-h-[200px] max-h-[280px] overflow-hidden">
            {loadingImg ? (
              <Loader2 className="w-6 h-6 animate-spin text-stone-400" />
            ) : loadError ? (
              <p className="text-xs text-red-600 dark:text-red-400 text-center px-3">
                {loadError}
              </p>
            ) : (
              <canvas
                ref={previewCanvasRef}
                className="max-h-[260px] max-w-full rounded-lg object-contain"
              />
            )}
          </div>

          {/* Transform & Crop Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setRotation((r) => (r - 90) % 360)}
                aria-label="Rotate left"
                title="Rotate left"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Left</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                aria-label="Rotate right"
                title="Rotate right"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Right</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setFlipX((f) => !f)}
                aria-label="Flip horizontal"
                title="Flip horizontal"
                className={
                  flipX
                    ? 'border-[#9a3412] dark:border-[#ea8c55] bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                    : ''
                }
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
                <span>Flip</span>
              </Button>
            </div>

            <div className="flex items-center gap-1">
              <Crop className="w-3.5 h-3.5 text-stone-400 mr-0.5" />
              {(['original', '1:1', '16:9', '4:3'] as const).map((ratio) => (
                <Button
                  key={ratio}
                  type="button"
                  size="xs"
                  variant={aspect === ratio ? 'default' : 'secondary'}
                  onClick={() => setAspect(ratio)}
                  className="h-6 px-2 text-[11px]"
                >
                  {ratio === 'original' ? 'Original' : ratio}
                </Button>
              ))}
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'none', label: 'Normal' },
                { id: 'vivid', label: 'Vivid' },
                { id: 'warm', label: 'Warm' },
                { id: 'cool', label: 'Cool' },
                { id: 'bw', label: 'B&W' },
              ] as const
            ).map((f) => (
              <Button
                key={f.id}
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setFilterPreset(f.id)}
                className={
                  filterPreset === f.id
                    ? 'border-[#9a3412] dark:border-[#ea8c55] bg-[#9a3412]/10 dark:bg-[#ea8c55]/15 text-[#9a3412] dark:text-[#ea8c55]'
                    : ''
                }
              >
                {f.label}
              </Button>
            ))}
          </div>

          {/* Sliders */}
          <div className="grid grid-cols-2 gap-4 pt-1">
            <div className="space-y-2 text-xs text-stone-600 dark:text-stone-300">
              <div className="flex justify-between">
                <span>Brightness</span>
                <span className="tabular-nums">{brightness}%</span>
              </div>
              <Slider
                aria-label="Brightness"
                min={60}
                max={140}
                step={1}
                value={[brightness]}
                onValueChange={(vals) => setBrightness(vals[0] ?? 100)}
              />
            </div>
            <div className="space-y-2 text-xs text-stone-600 dark:text-stone-300">
              <div className="flex justify-between">
                <span>Contrast</span>
                <span className="tabular-nums">{contrast}%</span>
              </div>
              <Slider
                aria-label="Contrast"
                min={60}
                max={140}
                step={1}
                value={[contrast]}
                onValueChange={(vals) => setContrast(vals[0] ?? 100)}
              />
            </div>
          </div>

          {/* Caption */}
          {!hideCaption && (
            <Input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={200}
              placeholder="Add an optional caption..."
              className="h-8 text-xs bg-stone-50 dark:bg-[#101216]"
            />
          )}

          {/* Footer */}
          <div className="pt-2 border-t border-stone-200/80 dark:border-stone-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={handleReset}
              >
                Reset
              </Button>
              {onRemove && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={onRemove}
                  className="text-red-600 dark:text-red-400 hover:text-red-700"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={onClose}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="xs"
                disabled={saving || loadingImg || Boolean(loadError)}
                onClick={() => void handleApply()}
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>{saving ? 'Saving...' : 'Apply'}</span>
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
