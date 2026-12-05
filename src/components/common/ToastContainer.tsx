import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { toastVariants } from '../../animations';
import { useToast } from '../../hooks/useToast';

export function ToastContainer() {
  const { toasts, dismissToast } = useToast();

  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2">
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const icon =
            toast.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--th-accent)]" />
            ) : toast.type === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-[var(--th-danger-btn)]" />
            ) : (
              <Info className="h-4 w-4 shrink-0 text-[var(--th-accent)]" />
            );

          return (
            <motion.div
              key={toast.id}
              layout
              variants={toastVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="pointer-events-auto flex items-center justify-between gap-3 rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-elevated)] px-4 py-3 text-sm text-[var(--th-text-primary)] shadow-lg"
            >
              <div className="flex items-center gap-2.5">
                {icon}
                <span>{toast.message}</span>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="rounded p-0.5 text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
