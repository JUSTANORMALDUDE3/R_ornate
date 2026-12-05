interface AvatarProps {
  name: string;
  color?: string;
  imageUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-16 w-16 text-xl',
};

export function Avatar({ name, color, imageUrl, size = 'sm' }: AvatarProps) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || '?';

  if (imageUrl) {
    return (
      <img
        src={imageUrl}
        alt={name}
        className={`${SIZE_CLASSES[size]} shrink-0 rounded-full object-cover ring-1 ring-[var(--th-border)]`}
      />
    );
  }

  // Remap legacy default orange to Deep Terracotta so seeded/default avatars match Terracotta Hush
  const resolvedColor = !color || color.toUpperCase() === '#FF6B35' ? 'var(--color-deep-terracotta)' : color;

  return (
    <div
      style={{ backgroundColor: resolvedColor }}
      className={`${SIZE_CLASSES[size]} shrink-0 inline-flex items-center justify-center rounded-full font-semibold text-[var(--th-text-primary)] ring-1 ring-[var(--th-border-strong)] select-none`}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}
