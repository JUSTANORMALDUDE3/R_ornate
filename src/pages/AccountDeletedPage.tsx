import { Check } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { OVERLAY_SPRING, REDUCED_FADE_TRANSITION } from '../animations';
import { Logo } from '../components/common/Logo';

export function AccountDeletedPage() {
  const location = useLocation();
  const reducedMotion = useReducedMotion();
  const state = location.state as { deletedConfirmed?: boolean } | null;

  if (!state?.deletedConfirmed) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#4B2F2B] px-4 py-12">
      <motion.div
        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={reducedMotion ? REDUCED_FADE_TRANSITION : OVERLAY_SPRING}
        className="w-full max-w-md rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-7 sm:p-8 text-center shadow-sm"
      >
        <div className="flex justify-center">
          <Logo />
        </div>

        <motion.div
          initial={reducedMotion ? { opacity: 0 } : { scale: 0.7, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={
            reducedMotion
              ? REDUCED_FADE_TRANSITION
              : { type: 'spring', stiffness: 280, damping: 22, delay: 0.08 }
          }
          className="mx-auto mt-6 flex h-12 w-12 items-center justify-center rounded-full bg-[#E6D8CF] text-[#4B2F2B]"
        >
          <Check className="h-6 w-6 stroke-[2.5]" />
        </motion.div>

        <h1 className="mt-5 font-[var(--font-display)] text-xl font-bold text-[#E6D8CF]">
          Your account has been deleted.
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#D0B1A3]">
          Your R/ornate account and associated personal data have been successfully removed.
        </p>

        <Link
          to="/login"
          replace
          className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-xl bg-[#E6D8CF] text-sm font-semibold text-[#4B2F2B] transition hover:bg-[#D0B1A3]"
        >
          Return to Sign In
        </Link>
      </motion.div>
    </div>
  );
}
