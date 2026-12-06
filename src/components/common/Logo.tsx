import { motion, useReducedMotion } from 'motion/react';
import { MICRO_SPRING } from '../../animations/springs';

export type LogoVariant = 'primary' | 'dark' | 'clay' | 'transparent';

interface LogoMarkProps {
  variant?: LogoVariant;
  className?: string;
}

const R_MONOGRAM_PATH =
  'M 144 124 C 144 115 151 108 160 108 L 272 108 C 336 108 372 144 372 199 C 372 243 345 274 300 285 C 324 316 346 350 370 388 C 374 395 370 404 360 404 L 312 404 C 304 404 298 400 293 392 C 272 356 252 322 234 289 L 206 289 L 206 390 C 206 398 200 404 192 404 L 158 404 C 150 404 144 398 144 390 Z M 206 162 L 264 162 C 295 162 311 176 311 199 C 311 222 295 236 264 236 L 206 236 Z';

const VARIANT_CLASSES: Record<LogoVariant, string> = {
  primary: 'bg-[#E6D8CF] text-[#4B2F2B]',
  dark: 'bg-[#4B2F2B] text-[#E6D8CF] ring-1 ring-[#D0B1A3]/30',
  clay: 'bg-[#8E5E53] text-[#E6D8CF]',
  transparent: 'bg-transparent text-[#E6D8CF]',
};

/**
 * Custom architectural R monogram mark for R/ornate in Terracotta Hush colors.
 */
export function LogoMark({ variant = 'primary', className = 'h-9 w-9' }: LogoMarkProps) {
  const reducedMotion = useReducedMotion();

  return (
    <motion.div
      whileHover={reducedMotion ? undefined : { scale: 1.05 }}
      whileTap={reducedMotion ? undefined : { scale: 0.97 }}
      transition={MICRO_SPRING}
      className={`relative flex shrink-0 items-center justify-center rounded-xl ${VARIANT_CLASSES[variant]} ${className}`}
    >
      <svg
        viewBox="0 0 512 512"
        className="h-full w-full"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d={R_MONOGRAM_PATH}
          fill="currentColor"
        />
      </svg>
    </motion.div>
  );
}

/**
 * Brand lockup combining the R monogram with the R/ornate wordmark.
 */
export function Logo({
  compact = false,
  variant = 'primary',
}: {
  compact?: boolean;
  variant?: LogoVariant;
}) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <LogoMark variant={variant} />
      {!compact && (
        <div className="flex flex-col justify-center gap-0.5">
          <span className="font-[var(--font-display)] text-lg font-bold leading-tight tracking-tight text-[var(--th-text-primary)]">
            R<span className="text-[var(--th-accent)]">/</span>ornate
          </span>
          <span className="text-[10px] font-medium leading-none tracking-wider text-[var(--th-text-secondary)] uppercase">
            Community Forum
          </span>
        </div>
      )}
    </div>
  );
}
