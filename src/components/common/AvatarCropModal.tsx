import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import {
  backdropVariants,
  getButtonTapProps,
  OVERLAY_SPRING,
  REDUCED_FADE_TRANSITION,
} from '../../animations';

interface AvatarCropModalProps {
  open: boolean;
  imageSrc: string | null;
  onCancel: () => void;
  onSave: (croppedDataUrl: string) => void;
}

const CROP_VIEW_SIZE = 240;
const OUTPUT_SIZE = 512;

export function AvatarCropModal({ open, imageSrc, onCancel, onSave }: AvatarCropModalProps) {
  const reducedMotion = useReducedMotion();
  const tapProps = getButtonTapProps(reducedMotion);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (!open || !imageSrc) {
      setNaturalSize(null);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setLoadError('');
      return;
    }

    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setLoadError('');
    };
    img.onerror = () => {
      setLoadError('Unable to decode this image file. Try a valid PNG, JPEG, or WebP.');
    };
    img.src = imageSrc;
  }, [open, imageSrc]);

  useEffect(() => {
    if (!open) return;
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving) onCancel();
    }
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, saving, onCancel]);

  const baseScale = naturalSize
    ? Math.max(CROP_VIEW_SIZE / naturalSize.w, CROP_VIEW_SIZE / naturalSize.h)
    : 1;

  function clampOffset(nextX: number, nextY: number, targetZoom: number) {
    if (!naturalSize) return { x: 0, y: 0 };
    const drawW = naturalSize.w * baseScale * targetZoom;
    const drawH = naturalSize.h * baseScale * targetZoom;
    const maxX = Math.max(0, (drawW - CROP_VIEW_SIZE) / 2);
    const maxY = Math.max(0, (drawH - CROP_VIEW_SIZE) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, nextX)),
      y: Math.min(maxY, Math.max(-maxY, nextY)),
    };
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    if (!naturalSize) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    const start = dragStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    setOffset(clampOffset(start.ox + dx, start.oy + dy, zoom));
  }

  function handlePointerUp(e: PointerEvent<HTMLDivElement>) {
    if (dragStartRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if already released
      }
      dragStartRef.current = null;
    }
  }

  function handleZoomChange(nextZoom: number) {
    const clampedZoom = Math.min(3, Math.max(1, nextZoom));
    setZoom(clampedZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, clampedZoom));
  }

  function handleReset() {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  }

  function handleSaveCrop() {
    if (!imgRef.current || !naturalSize || saving) return;
    setSaving(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');

      const ratio = OUTPUT_SIZE / CROP_VIEW_SIZE;
      const drawW = naturalSize.w * baseScale * zoom * ratio;
      const drawH = naturalSize.h * baseScale * zoom * ratio;

      ctx.clearRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      ctx.translate(OUTPUT_SIZE / 2 + offset.x * ratio, OUTPUT_SIZE / 2 + offset.y * ratio);
      ctx.drawImage(imgRef.current, -drawW / 2, -drawH / 2, drawW, drawH);

      let dataUrl = canvas.toDataURL('image/webp', 0.9);
      if (!dataUrl.startsWith('data:image/webp')) {
        dataUrl = canvas.toDataURL('image/png');
      }
      onSave(dataUrl);
    } catch {
      setLoadError('Failed to process cropped image.');
    } finally {
      setSaving(false);
    }
  }

  const displayW = naturalSize ? naturalSize.w * baseScale : CROP_VIEW_SIZE;
  const displayH = naturalSize ? naturalSize.h * baseScale : CROP_VIEW_SIZE;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          variants={backdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--th-backdrop)] p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="avatar-crop-title"
        >
          <motion.div
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
            transition={reducedMotion ? REDUCED_FADE_TRANSITION : OVERLAY_SPRING}
            className="w-full max-w-sm rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface-elevated)] p-5 sm:p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2
                id="avatar-crop-title"
                className="font-[var(--font-display)] text-base font-bold text-[#E6D8CF]"
              >
                Adjust profile picture
              </h2>
              <button
                type="button"
                onClick={onCancel}
                className="rounded-lg p-1 text-[#D0B1A3] hover:bg-[var(--th-surface-hover)] hover:text-[#E6D8CF]"
                aria-label="Close crop dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-1 text-xs text-[#D0B1A3]">
              Drag to reposition and use the slider to zoom.
            </p>

            {loadError ? (
              <div className="mt-4 rounded-xl border border-[var(--th-danger-border)] bg-[var(--th-danger-bg)] p-3 text-xs text-[#E6D8CF]">
                {loadError}
              </div>
            ) : (
              <>
                {/* Circular interactive crop stage */}
                <div className="mt-4 flex justify-center">
                  <div
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    style={{ width: CROP_VIEW_SIZE, height: CROP_VIEW_SIZE }}
                    className="relative cursor-grab touch-none overflow-hidden rounded-full border-2 border-[#D0B1A3]/60 bg-[#4B2F2B] active:cursor-grabbing select-none"
                  >
                    {imageSrc && naturalSize && (
                      <img
                        src={imageSrc}
                        alt="Avatar crop preview"
                        draggable={false}
                        style={{
                          width: displayW,
                          height: displayH,
                          maxWidth: 'none',
                          transform: `translate(-50%, -50%) translate3d(${offset.x}px, ${offset.y}px, 0) scale(${zoom})`,
                        }}
                        className="pointer-events-none absolute top-1/2 left-1/2 origin-center will-change-transform"
                      />
                    )}
                  </div>
                </div>

                {/* Zoom controls */}
                <div className="mt-5 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleZoomChange(zoom - 0.15)}
                    className="rounded-lg p-1.5 text-[#D0B1A3] hover:bg-[var(--th-surface-hover)] hover:text-[#E6D8CF]"
                    aria-label="Zoom out"
                  >
                    <ZoomOut className="h-4 w-4" />
                  </button>
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.02}
                    value={zoom}
                    onChange={(e) => handleZoomChange(Number(e.target.value))}
                    aria-label="Zoom level"
                    className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-[#4B2F2B] accent-[#E6D8CF]"
                  />
                  <button
                    type="button"
                    onClick={() => handleZoomChange(zoom + 0.15)}
                    className="rounded-lg p-1.5 text-[#D0B1A3] hover:bg-[var(--th-surface-hover)] hover:text-[#E6D8CF]"
                    aria-label="Zoom in"
                  >
                    <ZoomIn className="h-4 w-4" />
                  </button>
                </div>
              </>
            )}

            <div className="mt-5 flex items-center justify-between gap-2 border-t border-[var(--th-border)] pt-4">
              <button
                type="button"
                onClick={handleReset}
                disabled={Boolean(loadError) || saving}
                className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-[#D0B1A3] hover:bg-[var(--th-surface-hover)] hover:text-[#E6D8CF] disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onCancel}
                  disabled={saving}
                  className="rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-3.5 py-2 text-xs font-medium text-[#E6D8CF] hover:bg-[var(--th-surface-hover)]"
                >
                  Cancel
                </button>
                <motion.button
                  type="button"
                  {...tapProps}
                  onClick={handleSaveCrop}
                  disabled={Boolean(loadError) || !naturalSize || saving}
                  className="rounded-xl bg-[#E6D8CF] px-4 py-2 text-xs font-semibold text-[#4B2F2B] transition hover:bg-[#D0B1A3] disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save'}
                </motion.button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
