import { useMemo, useState, type FormEvent } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, Check, Eye, EyeOff, KeyRound, Loader2, Lock } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { getButtonTapProps } from '../animations';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { forumRepository } from '../services/repository';

export function ChangePasswordPage() {
  const { user, refreshUser, setUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const tapProps = getButtonTapProps(reducedMotion, submitting);
  const forcedOnboarding = Boolean(user?.must_change_password);

  const checks = useMemo(
    () => ({
      minLength: newPassword.length >= 8,
      hasLetter: /[A-Za-z]/.test(newPassword),
      hasNumberOrSymbol: /[\d\W_]/.test(newPassword),
      matches: confirmPassword.length > 0 && newPassword === confirmPassword,
    }),
    [newPassword, confirmPassword]
  );

  const passwordValid = checks.minLength && checks.hasLetter && checks.hasNumberOrSymbol;

  if (!user) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!currentPassword) {
      setError('Please enter your current password.');
      return;
    }
    if (!passwordValid) {
      setError('New password must be at least 8 characters and include a letter and number or symbol.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('Please choose a new password different from your temporary password.');
      return;
    }
    if (!forumRepository.changeOwnPassword) {
      setError('Password updates require the Supabase backend.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      await forumRepository.changeOwnPassword(currentPassword, newPassword);
      setUser(user ? { ...user, must_change_password: false } : null);
      await refreshUser();
      showToast('Password updated successfully.', 'success');
      navigate('/', { replace: true });
    } catch (err) {
      setError((err as Error).message || 'Could not update password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-5">
      {!forcedOnboarding && (
        <Link
          to="/settings"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Account Settings
        </Link>
      )}

      <section className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-6 sm:p-7">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)] text-[var(--th-accent)]">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-[var(--font-display)] text-xl font-bold text-[var(--th-text-primary)]">
              {forcedOnboarding ? 'Set Your New Password' : 'Change Password'}
            </h1>
            <p className="text-xs text-[var(--th-text-secondary)]">
              {forcedOnboarding
                ? 'Your administrator created your account with a temporary password. Choose a personal password to continue.'
                : 'Update the password for your R/ornate account.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--th-text-secondary)]">
              {forcedOnboarding ? 'Temporary Password' : 'Current Password'}
            </label>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--th-text-muted)]" />
              <input
                type={showCurrent ? 'text' : 'password'}
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                className="h-11 w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] pr-10 pl-10 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((p) => !p)}
                aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                className="absolute top-1/2 right-3 -translate-y-1/2 text-[var(--th-text-muted)] hover:text-[var(--th-text-primary)]"
              >
                {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--th-text-secondary)]">
              New Password
            </label>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--th-text-muted)]" />
              <input
                type={showNew ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Create personal password"
                className="h-11 w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] pr-10 pl-10 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowNew((p) => !p)}
                aria-label={showNew ? 'Hide new password' : 'Show new password'}
                className="absolute top-1/2 right-3 -translate-y-1/2 text-[var(--th-text-muted)] hover:text-[var(--th-text-primary)]"
              >
                {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--th-text-secondary)]">
              Confirm New Password
            </label>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--th-text-muted)]" />
              <input
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="h-11 w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] pr-10 pl-10 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((p) => !p)}
                aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                className="absolute top-1/2 right-3 -translate-y-1/2 text-[var(--th-text-muted)] hover:text-[var(--th-text-primary)]"
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1.5 rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)]/55 px-3.5 py-2.5 text-xs">
            <span className={`inline-flex items-center gap-1 ${checks.minLength ? 'text-emerald-300' : 'text-[var(--th-text-muted)]'}`}>
              <Check className="h-3 w-3" />
              8+ characters
            </span>
            <span className={`inline-flex items-center gap-1 ${checks.hasLetter ? 'text-emerald-300' : 'text-[var(--th-text-muted)]'}`}>
              <Check className="h-3 w-3" />
              Letter
            </span>
            <span className={`inline-flex items-center gap-1 ${checks.hasNumberOrSymbol ? 'text-emerald-300' : 'text-[var(--th-text-muted)]'}`}>
              <Check className="h-3 w-3" />
              Number or symbol
            </span>
            <span className={`inline-flex items-center gap-1 ${checks.matches ? 'text-emerald-300' : 'text-[var(--th-text-muted)]'}`}>
              <Check className="h-3 w-3" />
              Passwords match
            </span>
          </div>

          {error && (
            <div className="rounded-xl border border-[var(--th-danger-border)] bg-[var(--th-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--th-text-primary)]">
              {error}
            </div>
          )}

          <motion.button
            type="submit"
            disabled={submitting}
            {...tapProps}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--th-btn-primary-bg)] text-sm font-semibold text-[var(--th-btn-primary-text)] transition hover:bg-[var(--th-btn-primary-hover)] disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Updating password...
              </>
            ) : (
              'Save New Password'
            )}
          </motion.button>
        </form>
      </section>
    </div>
  );
}
