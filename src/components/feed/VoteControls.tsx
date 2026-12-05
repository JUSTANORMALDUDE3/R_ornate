import { useRef } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowBigDown, ArrowBigUp } from 'lucide-react';
import { MICRO_SPRING } from '../../animations';
import type { VoteValue } from '../../types/forum';

interface VoteControlsProps {
  score: number;
  userVote: VoteValue;
  onVote: (nextVote: VoteValue) => void;
  compact?: boolean;
  disabled?: boolean;
}

export function VoteControls({
  score,
  userVote,
  onVote,
  compact = false,
  disabled = false,
}: VoteControlsProps) {
  const reducedMotion = useReducedMotion();
  const prevScoreRef = useRef(score);
  const scoreDirection = score >= prevScoreRef.current ? 1 : -1;
  if (prevScoreRef.current !== score) {
    prevScoreRef.current = score;
  }

  function handleClick(target: 1 | -1) {
    if (disabled) return;
    onVote(userVote === target ? 0 : target);
  }

  return (
    <div
      className={`inline-flex items-center rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] ${
        compact ? 'h-7 px-1 gap-0.5' : 'h-8 px-1.5 gap-1'
      }`}
    >
      <motion.button
        type="button"
        onClick={() => handleClick(1)}
        disabled={disabled}
        aria-label="Upvote"
        aria-pressed={userVote === 1}
        whileHover={reducedMotion || disabled ? undefined : { scale: 1.08 }}
        whileTap={reducedMotion || disabled ? undefined : { scale: 0.88, y: -1 }}
        animate={
          reducedMotion
            ? undefined
            : userVote === 1
              ? { scale: [1, 1.22, 1], y: [0, -2, 0] }
              : { scale: 1, y: 0 }
        }
        transition={MICRO_SPRING}
        className={`inline-flex items-center justify-center rounded-full p-1 transition-colors ${
          userVote === 1
            ? 'bg-[var(--th-selected-bg)] text-[var(--th-selected-text)]'
            : 'text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-upvote)]'
        }`}
      >
        <ArrowBigUp
          className={`${compact ? 'h-4 w-4' : 'h-[18px] w-[18px]'} ${
            userVote === 1 ? 'fill-current' : ''
          }`}
        />
      </motion.button>

      <div className="relative flex min-w-[22px] items-center justify-center overflow-hidden">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={score}
            initial={
              reducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: scoreDirection > 0 ? 7 : -7 }
            }
            animate={{ opacity: 1, y: 0 }}
            exit={
              reducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: scoreDirection > 0 ? -7 : 7 }
            }
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className={`text-center text-xs font-semibold tabular-nums ${
              userVote === 1
                ? 'text-[var(--th-upvote)]'
                : userVote === -1
                  ? 'text-[var(--th-downvote)]'
                  : 'text-[var(--th-text-primary)]'
            }`}
          >
            {score}
          </motion.span>
        </AnimatePresence>
      </div>

      <motion.button
        type="button"
        onClick={() => handleClick(-1)}
        disabled={disabled}
        aria-label="Downvote"
        aria-pressed={userVote === -1}
        whileHover={reducedMotion || disabled ? undefined : { scale: 1.08 }}
        whileTap={reducedMotion || disabled ? undefined : { scale: 0.88, y: 1 }}
        animate={
          reducedMotion
            ? undefined
            : userVote === -1
              ? { scale: [1, 1.22, 1], y: [0, 2, 0] }
              : { scale: 1, y: 0 }
        }
        transition={MICRO_SPRING}
        className={`inline-flex items-center justify-center rounded-full p-1 transition-colors ${
          userVote === -1
            ? 'bg-[var(--th-danger-btn-bg)] text-[var(--th-text-primary)]'
            : 'text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-downvote)]'
        }`}
      >
        <ArrowBigDown
          className={`${compact ? 'h-4 w-4' : 'h-[18px] w-[18px]'} ${
            userVote === -1 ? 'fill-current' : ''
          }`}
        />
      </motion.button>
    </div>
  );
}
