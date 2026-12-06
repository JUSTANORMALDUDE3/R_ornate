import { useState, type FormEvent } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Lock, Mail, User as UserIcon } from 'lucide-react';
import { Navigate, useNavigate } from 'react-router-dom';
import { getButtonTapProps } from '../animations';
import { Logo } from '../components/common/Logo';
import { useAuth } from '../hooks/useAuth';
import { isSupabaseConfigured } from '../lib/supabase';

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const useEmailAuth = isSupabaseConfigured();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const reducedMotion = useReducedMotion();
  const tapProps = getButtonTapProps(reducedMotion, submitting);

  if (user) {
    return <Navigate to="/" replace />;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = identifier.trim();

    if (!trimmed) {
      setError(useEmailAuth ? 'Please enter your email address.' : 'Please enter your username.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      await login(trimmed, password);
      navigate('/', { replace: true });
    } catch (err) {
      setError((err as Error).message || 'Invalid credentials.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--th-bg)] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col items-center text-center">
          <Logo />
          <h1 className="mt-5 font-[var(--font-display)] text-xl font-bold text-[var(--th-text-primary)]">
            Sign in to R/ornate
          </h1>
          <p className="mt-1 text-sm text-[var(--th-text-secondary)]">
            Private neighborhood &amp; community discussion forum
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-7 space-y-4" noValidate>
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--th-danger-border)] bg-[var(--th-danger-bg)] px-3.5 py-2.5 text-sm font-medium text-[var(--th-text-primary)]"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="identifier"
              className="block text-xs font-semibold tracking-wide text-[var(--th-text-secondary)] uppercase"
            >
              {useEmailAuth ? 'Email' : 'Username'}
            </label>
            <div className="relative mt-1.5">
              {useEmailAuth ? (
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--th-text-secondary)]" />
              ) : (
                <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--th-text-secondary)]" />
              )}
              <input
                id="identifier"
                name={useEmailAuth ? 'email' : 'username'}
                type={useEmailAuth ? 'email' : 'text'}
                autoComplete={useEmailAuth ? 'email' : 'username'}
                autoFocus
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={useEmailAuth ? 'name@example.com' : 'Enter username'}
                className="h-11 w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] pl-10 pr-3.5 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] transition focus:border-[var(--th-accent)] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-xs font-semibold tracking-wide text-[var(--th-text-secondary)] uppercase"
            >
              Password
            </label>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--th-text-secondary)]" />
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="h-11 w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] pl-10 pr-3.5 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] transition focus:border-[var(--th-accent)] focus:outline-none"
              />
            </div>
          </div>

          <motion.button
            type="submit"
            disabled={submitting}
            {...tapProps}
            className="mt-2 h-11 w-full rounded-xl bg-[var(--th-btn-primary-bg)] text-sm font-semibold text-[var(--th-btn-primary-text)] transition hover:bg-[var(--th-btn-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Signing in...' : 'Log In'}
          </motion.button>

          {useEmailAuth && (
            <p className="pt-1 text-center text-xs leading-relaxed text-[var(--th-text-muted)]">
              R/ornate is an invitation-based community. Contact your community administrator if you need an account.
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
