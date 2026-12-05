import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Flag, X } from 'lucide-react';
import { backdropVariants, getButtonTapProps, getModalVariants } from '../../animations';

interface ReportModalProps {
  open: boolean;
  targetLabel: string;
  onSubmit: (reason: string) => Promise<void>;
  onClose: () => void;
}

export function ReportModal({ open, targetLabel, onSubmit, onClose }: ReportModalProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const reducedMotion = useReducedMotion();
  const modalVariants = getModalVariants(reducedMotion);
  const tapProps = getButtonTapProps(reducedMotion, submitting);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < 5) {
      setError('Please enter at least 5 characters explaining the issue.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onSubmit(trimmed);
      setReason('');
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Could not submit report.');
    } finally {
      setSubmitting(false);
    }
  }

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
          <motion.form
            variants={modalVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onSubmit={handleSubmit}
            className="w-full max-w-md rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface-elevated)] p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Flag className="h-5 w-5 text-[var(--th-accent)]" />
                <h3 className="text-base font-semibold text-[var(--th-text-primary)]">
                  Report {targetLabel}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1 text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-xs text-[var(--th-text-secondary)]">
              Reports are reviewed privately by the community administrator.
            </p>

            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={4}
              maxLength={500}
              placeholder="Describe why this violates community guidelines..."
              className="mt-4 w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] p-3 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
            />
            {error && <p className="mt-2 text-xs font-medium text-[var(--th-danger-btn)]">{error}</p>}

            <div className="mt-5 flex justify-end gap-2.5">
              <motion.button
                type="button"
                onClick={onClose}
                {...tapProps}
                className="rounded-xl border border-[var(--th-border)] bg-[var(--th-surface)] px-4 py-2 text-sm font-medium text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
              >
                Cancel
              </motion.button>
              <motion.button
                type="submit"
                disabled={submitting}
                {...tapProps}
                className="rounded-xl bg-[var(--th-btn-primary-bg)] px-4 py-2 text-sm font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)] disabled:opacity-50"
              >
                {submitting ? 'Sending...' : 'Submit Report'}
              </motion.button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
