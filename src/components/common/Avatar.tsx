import { useEffect, useState } from 'react';

interface AvatarProps {
  name: string;
  color?: string;
  imageUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-16 w-16 text-xl',
  xl: 'h-24 w-24 text-2xl',
};

/**
 * Generates clean 1-2 character uppercase initials from a display name or username.
 */
export function getAvatarInitials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';

  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
  }

  const single = parts[0].replace(/^@+/, '');
  if (single.length >= 2) {
    return single.slice(0, 2).toUpperCase();
  }
  return single.toUpperCase() || '?';
}

export function Avatar({ name, color, imageUrl, size = 'sm' }: AvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  const initials = getAvatarInitials(name);

  if (imageUrl && !imgFailed) {
    return (
      <img
        src={imageUrl}
        alt={name}
        loading="lazy"
        decoding="async"
        onError={() => setImgFailed(true)}
        className={`${SIZE_CLASSES[size]} shrink-0 rounded-full object-cover ring-1 ring-[var(--th-border)]`}
      />
    );
  }

  // Remap legacy orange to Deep Terracotta so default avatars stay in Terracotta Hush
  const resolvedColor =
    !color || color.toUpperCase() === '#FF6B35' ? 'var(--color-deep-terracotta)' : color;

  return (
    <div
      style={{ backgroundColor: resolvedColor }}
      className={`${SIZE_CLASSES[size]} shrink-0 inline-flex items-center justify-center rounded-full font-semibold text-[#E6D8CF] ring-1 ring-[var(--th-border-strong)] select-none`}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}
