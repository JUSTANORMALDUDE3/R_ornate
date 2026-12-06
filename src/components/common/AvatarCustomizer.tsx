import { useRef, useState, type ChangeEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Camera, Trash2 } from 'lucide-react';
import { MICRO_SPRING, REDUCED_FADE_TRANSITION } from '../../animations';
import { Avatar } from './Avatar';
import { AvatarCropModal } from './AvatarCropModal';

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

interface AvatarCustomizerProps {
  displayName: string;
  username?: string;
  imageUrl?: string | null;
  avatarColor?: string;
  busy?: boolean;
  onCroppedChange: (dataUrl: string) => void;
  onRemove?: () => void;
}

export function AvatarCustomizer({
  displayName,
  username,
  imageUrl,
  avatarColor = '#8E5E53',
  busy = false,
  onCroppedChange,
  onRemove,
}: AvatarCustomizerProps) {
  const reducedMotion = useReducedMotion();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [rawImageSrc, setRawImageSrc] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [error, setError] = useState('');

  const effectiveName = displayName.trim() || username?.trim() || 'R';

  function handleFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError('');

    if (!ACCEPTED_TYPES.has(file.type)) {
      setError('Please select a JPEG, PNG, or WebP image.');
      return;
    }

    if (file.size > MAX_AVATAR_BYTES) {
      setError('Image size must be 2 MB or smaller.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setRawImageSrc(String(reader.result));
      setCropOpen(true);
    };
    reader.onerror = () => {
      setError('Could not read the selected image file.');
    };
    reader.readAsDataURL(file);
  }

  return (
    <>
      <div className="flex flex-col items-center text-center">
        <div className="relative">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={imageUrl ? 'custom-image' : 'initials-avatar'}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
              transition={reducedMotion ? REDUCED_FADE_TRANSITION : MICRO_SPRING}
            >
              <Avatar
                name={effectiveName}
                color={avatarColor}
                imageUrl={imageUrl}
                size="xl"
              />
            </motion.div>
          </AnimatePresence>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleFileSelected}
          className="hidden"
          disabled={busy}
        />

        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <motion.button
            type="button"
            whileHover={reducedMotion || busy ? undefined : { scale: 1.02 }}
            whileTap={reducedMotion || busy ? undefined : { scale: 0.97 }}
            transition={MICRO_SPRING}
            disabled={busy}
            onClick={() => {
              setError('');
              fileInputRef.current?.click();
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-3.5 py-1.5 text-xs font-semibold text-[#E6D8CF] transition hover:bg-[var(--th-surface-hover)] disabled:opacity-50"
          >
            <Camera className="h-3.5 w-3.5 text-[var(--th-accent)]" />
            <span>{busy ? 'Uploading...' : imageUrl ? 'Change profile picture' : 'Add profile picture'}</span>
          </motion.button>

          {imageUrl && onRemove && (
            <motion.button
              type="button"
              whileHover={reducedMotion || busy ? undefined : { scale: 1.02 }}
              whileTap={reducedMotion || busy ? undefined : { scale: 0.97 }}
              transition={MICRO_SPRING}
              disabled={busy}
              onClick={() => {
                setError('');
                onRemove();
              }}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--th-border)] bg-[var(--th-surface)] px-3 py-1.5 text-xs font-medium text-[#D0B1A3] transition hover:bg-[var(--th-surface-hover)] hover:text-[#B98576] disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Remove</span>
            </motion.button>
          )}
        </div>

        <p className="mt-1.5 text-[11px] text-[var(--th-text-muted)]">
          JPEG, PNG or WebP up to 2 MB · Optional
        </p>

        {error && (
          <p role="alert" className="mt-1.5 text-xs font-medium text-[#B98576]">
            {error}
          </p>
        )}
      </div>

      <AvatarCropModal
        open={cropOpen}
        imageSrc={rawImageSrc}
        onCancel={() => setCropOpen(false)}
        onSave={(cropped) => {
          setCropOpen(false);
          onCroppedChange(cropped);
        }}
      />
    </>
  );
}
