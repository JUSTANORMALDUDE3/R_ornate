import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, X } from 'lucide-react';
import { backdropVariants, getButtonTapProps, getModalVariants } from '../../animations';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  danger = true,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const reducedMotion = useReducedMotion();
  const modalVariants = getModalVariants(reducedMotion);
  const tapProps = getButtonTapProps(reducedMotion, loading);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          variants={backdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--th-backdrop)] p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <motion.div
            variants={modalVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="w-full max-w-md rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface-elevated)] p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--th-badge-bg)] text-[var(--th-accent)]">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <h3 className="text-base font-semibold text-[var(--th-text-primary)]">{title}</h3>
              </div>
              <button
                type="button"
                onClick={onCancel}
                className="rounded-lg p-1 text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]"
                aria-label="Close dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-[var(--th-text-secondary)]">{description}</p>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <motion.button
                type="button"
                onClick={onCancel}
                disabled={loading}
                {...tapProps}
                className="rounded-xl border border-[var(--th-border)] bg-[var(--th-surface)] px-4 py-2 text-sm font-medium text-[var(--th-text-primary)] transition hover:bg-[var(--th-surface-hover)] disabled:opacity-50"
              >
                Cancel
              </motion.button>
              <motion.button
                type="button"
                onClick={onConfirm}
                disabled={loading}
                {...tapProps}
                className={`rounded-xl px-4 py-2 text-sm font-semibold transition disabled:opacity-50 ${danger
                  ? 'bg-[var(--th-danger-btn-bg)] text-[var(--th-text-primary)] hover:bg-[var(--th-danger-btn-hover)]'
                  : 'bg-[var(--th-btn-primary-bg)] text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)]'
                  }`}
              >
                {loading ? 'Working...' : confirmLabel}
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
