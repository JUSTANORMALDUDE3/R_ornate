export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--color-deep-terracotta)] ring-1 ring-[var(--th-border-strong)]">
        <svg
          viewBox="0 0 32 32"
          className="h-5 w-5 text-[var(--th-text-primary)]"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            d="M16 4L5 12.5V26C5 26.5523 5.44772 27 6 27H12.5V19.5C12.5 17.567 14.067 16 16 16C17.933 16 19.5 17.567 19.5 19.5V27H26C26.5523 27 27 26.5523 27 26V12.5L16 4Z"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <circle cx="16" cy="11.2" r="1.8" fill="currentColor" />
        </svg>
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="font-[var(--font-display)] text-lg font-bold tracking-tight text-[var(--th-text-primary)]">
            R/<span className="text-[var(--th-accent)]">ornate</span>
          </span>
          <span className="text-[10px] font-medium tracking-wider text-[var(--th-text-secondary)] uppercase">
            Community Forum
          </span>
        </div>
      )}
    </div>
  );
}
