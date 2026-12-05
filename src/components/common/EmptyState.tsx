import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { getEmptyStateVariants } from '../../animations';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  const reducedMotion = useReducedMotion();
  const variants = getEmptyStateVariants(reducedMotion);

  return (
    <motion.div
      variants={variants}
      initial="hidden"
      animate="visible"
      className="flex flex-col items-center justify-center rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] px-6 py-12 text-center"
    >
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--th-surface-soft)] text-[var(--th-accent)] ring-1 ring-[var(--th-border)]">
        {icon}
      </div>
      <h3 className="text-base font-semibold text-[var(--th-text-primary)]">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-[var(--th-text-secondary)]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </motion.div>
  );
}
