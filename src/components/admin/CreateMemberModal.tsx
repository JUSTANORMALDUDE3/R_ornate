import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  UserPlus,
  Wand2,
  X,
} from 'lucide-react';
import {
  MICRO_SPRING,
  REDUCED_FADE_TRANSITION,
  backdropVariants,
  getButtonTapProps,
  getModalVariants,
} from '../../animations';
import { forumRepository } from '../../services/repository';
import type { AdminMemberItem } from '../../types/forum';
import { Avatar } from '../common/Avatar';
import { AvatarCustomizer } from '../common/AvatarCustomizer';

const USERNAME_PATTERN = /^[a-z0-9](?:[a-z0-9_.-]*[a-z0-9])?$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type AvailabilityState =
  | { state: 'idle'; message: string }
  | { state: 'checking'; message: string }
  | { state: 'available'; message: string }
  | { state: 'unavailable'; message: string };

interface CreateMemberModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (member: AdminMemberItem) => void;
}

function generateTempPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const all = upper + lower + digits + symbols;
  const pick = (pool: string) => pool[Math.floor(Math.random() * pool.length)];

  const chars = [
    pick(upper),
    pick(lower),
    pick(digits),
    pick(symbols),
    ...Array.from({ length: 8 }, () => pick(all)),
  ];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function CreateMemberModal({ open, onClose, onCreated }: CreateMemberModalProps) {
  const reducedMotion = useReducedMotion();
  const modalVariants = getModalVariants(reducedMotion);

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [requirePasswordChange, setRequirePasswordChange] = useState(true);
  const [avatarDataUrl, setAvatarDataUrl] = useState('');

  const [usernameStatus, setUsernameStatus] = useState<AvailabilityState>({
    state: 'idle',
    message: '',
  });
  const [emailStatus, setEmailStatus] = useState<AvailabilityState>({
    state: 'idle',
    message: '',
  });
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [createdMember, setCreatedMember] = useState<AdminMemberItem | null>(null);

  const tapProps = getButtonTapProps(reducedMotion, submitting);
  const normalizedUsername = username.trim().toLowerCase();
  const normalizedEmail = email.trim().toLowerCase();

  const passwordChecks = useMemo(
    () => ({
      minLength: password.length >= 8,
      hasLetter: /[A-Za-z]/.test(password),
      hasNumberOrSymbol: /[\d\W_]/.test(password),
      matches: confirmPassword.length > 0 && password === confirmPassword,
    }),
    [password, confirmPassword]
  );

  const passwordValid =
    passwordChecks.minLength && passwordChecks.hasLetter && passwordChecks.hasNumberOrSymbol;

  function resetFields() {
    setUsername('');
    setDisplayName('');
    setEmail('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirm(false);
    setRequirePasswordChange(true);
    setAvatarDataUrl('');
    setUsernameStatus({ state: 'idle', message: '' });
    setEmailStatus({ state: 'idle', message: '' });
    setFormError('');
    setCreatedMember(null);
  }

  function handleClose() {
    if (submitting) return;
    resetFields();
    onClose();
  }

  // Live debounced username availability check (admin endpoint)
  useEffect(() => {
    if (!open || createdMember) return;
    if (!normalizedUsername) {
      setUsernameStatus({ state: 'idle', message: '' });
      return;
    }
    if (normalizedUsername.length < 3 || normalizedUsername.length > 28) {
      setUsernameStatus({ state: 'unavailable', message: 'Username must be 3–28 characters.' });
      return;
    }
    if (!USERNAME_PATTERN.test(normalizedUsername)) {
      setUsernameStatus({
        state: 'unavailable',
        message: 'Use lowercase letters, numbers, dots, underscores, or hyphens.',
      });
      return;
    }

    let cancelled = false;
    setUsernameStatus({ state: 'checking', message: 'Checking username...' });

    const timer = window.setTimeout(async () => {
      try {
        const res = await forumRepository.checkUsernameAvailable?.(normalizedUsername);
        if (cancelled || !res) return;
        setUsernameStatus({
          state: res.available ? 'available' : 'unavailable',
          message: res.message,
        });
      } catch {
        if (cancelled) return;
        setUsernameStatus({ state: 'idle', message: '' });
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, createdMember, normalizedUsername]);

  // Live debounced email availability check (admin endpoint)
  useEffect(() => {
    if (!open || createdMember) return;
    if (!normalizedEmail) {
      setEmailStatus({ state: 'idle', message: '' });
      return;
    }
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setEmailStatus({ state: 'unavailable', message: 'Enter a valid email address.' });
      return;
    }

    let cancelled = false;
    setEmailStatus({ state: 'checking', message: 'Checking email...' });

    const timer = window.setTimeout(async () => {
      try {
        const res = await forumRepository.checkEmailAvailable?.(normalizedEmail);
        if (cancelled || !res) return;
        setEmailStatus({
          state: res.available ? 'available' : 'unavailable',
          message: res.message,
        });
      } catch {
        if (cancelled) return;
        setEmailStatus({ state: 'idle', message: '' });
      }
    }, 360);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, createdMember, normalizedEmail]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!forumRepository.createMemberAccount) {
      setFormError('Administrative member creation requires the Supabase backend.');
      return;
    }

    const trimmedDisplay = displayName.trim();
    if (normalizedUsername.length < 3 || normalizedUsername.length > 28) {
      setFormError('Username must be 3–28 characters.');
      return;
    }
    if (!USERNAME_PATTERN.test(normalizedUsername)) {
      setFormError('Use lowercase letters, numbers, dots, underscores, or hyphens for username.');
      return;
    }
    if (usernameStatus.state === 'unavailable') {
      setFormError(usernameStatus.message || 'That username is already taken.');
      return;
    }
    if (trimmedDisplay.length < 2 || trimmedDisplay.length > 50) {
      setFormError('Display name must be between 2 and 50 characters.');
      return;
    }
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (emailStatus.state === 'unavailable') {
      setFormError(emailStatus.message || 'An account with this email is already registered.');
      return;
    }
    if (!passwordValid) {
      setFormError('Initial password must be 8+ characters and include a letter and number or symbol.');
      return;
    }
    if (password !== confirmPassword) {
      setFormError('Passwords do not match.');
      return;
    }

    setFormError('');
    setSubmitting(true);
    try {
      const created = await forumRepository.createMemberAccount({
        username: normalizedUsername,
        displayName: trimmedDisplay,
        email: normalizedEmail,
        password,
        requirePasswordChange,
        avatarDataUrl: avatarDataUrl || undefined,
      });

      // Clear plaintext password state immediately upon success
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
      setShowConfirm(false);
      setCreatedMember(created);
      onCreated(created);
    } catch (err) {
      setFormError((err as Error).message || 'Could not create member account.');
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--th-backdrop)] p-4 backdrop-blur-xs overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Create New Member"
        >
          <motion.div
            variants={modalVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="my-auto w-full max-w-2xl rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface-elevated)] p-6 sm:p-7 shadow-xl max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--th-border)] pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)] text-[var(--th-accent)]">
                  <UserPlus className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-[var(--font-display)] text-lg font-bold text-[var(--th-text-primary)]">
                    {createdMember ? 'Member Created' : 'Create New Member'}
                  </h2>
                  <p className="text-xs text-[var(--th-text-secondary)]">
                    Provision an invitation-only R/ornate member account with standard member permissions.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClose}
                disabled={submitting}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)] disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <AnimatePresence mode="wait">
              {createdMember ? (
                <motion.div
                  key="creation-success"
                  initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={reducedMotion ? REDUCED_FADE_TRANSITION : MICRO_SPRING}
                  className="py-6 text-center space-y-5"
                >
                  <div className="mx-auto flex flex-col items-center">
                    <Avatar
                      name={createdMember.displayName}
                      color={createdMember.avatarColor}
                      imageUrl={createdMember.avatarUrl}
                      size="xl"
                    />
                    <span className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-3 py-1 text-xs font-medium text-emerald-300">
                      <Sparkles className="h-3.5 w-3.5" />
                      Active Member · Member Role
                    </span>
                  </div>

                  <div>
                    <h3 className="font-[var(--font-display)] text-xl font-bold text-[var(--th-text-primary)]">
                      Member created successfully!
                    </h3>
                    <p className="mt-1.5 text-sm text-[var(--th-text-secondary)]">
                      <span className="font-semibold text-[var(--th-text-primary)]">
                        {createdMember.displayName}
                      </span>{' '}
                      (@{createdMember.username}) can now sign in on the login page.
                    </p>
                    {createdMember.mustChangePassword && (
                      <p className="mt-2 text-xs text-[var(--th-text-muted)]">
                        They will be prompted to replace their temporary password on first sign-in.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col-reverse sm:flex-row items-center justify-center gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => resetFields()}
                      className="w-full sm:w-auto rounded-xl border border-[var(--th-border)] bg-[var(--th-surface)] px-4 py-2.5 text-sm font-medium text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
                    >
                      Create Another Member
                    </button>
                    <motion.button
                      type="button"
                      whileTap={reducedMotion ? undefined : { scale: 0.98 }}
                      onClick={handleClose}
                      className="w-full sm:w-auto rounded-xl bg-[var(--th-btn-primary-bg)] px-5 py-2.5 text-sm font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)]"
                    >
                      Back to User Management
                    </motion.button>
                  </div>
                </motion.div>
              ) : (
                <motion.form
                  key="creation-form"
                  initial={reducedMotion ? { opacity: 0 } : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onSubmit={handleSubmit}
                  className="mt-5 space-y-5"
                  noValidate
                >
                  {/* Profile Picture & Live Initials */}
                  <div className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface-soft)]/70 p-4">
                    <div className="mb-2.5 text-center">
                      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--th-text-secondary)]">
                        Profile Picture
                      </span>
                      <p className="mt-0.5 text-xs text-[var(--th-text-muted)]">
                        Optional — preview auto-generated Terracotta initials or upload and crop a photo.
                      </p>
                    </div>
                    <AvatarCustomizer
                      displayName={displayName}
                      username={normalizedUsername || 'member'}
                      imageUrl={avatarDataUrl || null}
                      avatarColor="#8E5E53"
                      busy={submitting}
                      onCroppedChange={(dataUrl) => setAvatarDataUrl(dataUrl)}
                      onRemove={avatarDataUrl ? () => setAvatarDataUrl('') : undefined}
                    />
                  </div>

                  {/* Username & Display Name */}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--th-text-secondary)]">
                        Username
                      </label>
                      <div className="relative mt-1.5">
                        <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-medium text-[var(--th-text-muted)]">
                          @
                        </span>
                        <input
                          type="text"
                          maxLength={28}
                          value={username}
                          onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                          placeholder="elena_m"
                          className="h-10 w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] pr-3.5 pl-8 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
                        />
                      </div>
                      <div className="mt-1.5 min-h-[18px]">
                        <AnimatePresence mode="wait">
                          {usernameStatus.state !== 'idle' && (
                            <motion.p
                              key={`${usernameStatus.state}:${usernameStatus.message}`}
                              initial={{ opacity: 0, y: -2 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0 }}
                              className={`flex items-center gap-1.5 text-xs ${
                                usernameStatus.state === 'available'
                                  ? 'text-emerald-300'
                                  : usernameStatus.state === 'unavailable'
                                    ? 'text-[#E6A49B]'
                                    : 'text-[var(--th-text-secondary)]'
                              }`}
                            >
                              {usernameStatus.state === 'checking' && (
                                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                              )}
                              {usernameStatus.state === 'available' && (
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                              )}
                              {usernameStatus.state === 'unavailable' && (
                                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                              )}
                              <span>{usernameStatus.message}</span>
                            </motion.p>
                          )}
                        </AnimatePresence>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--th-text-secondary)]">
                        Display Name
                      </label>
                      <div className="relative mt-1.5">
                        <UserIcon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--th-text-muted)]" />
                        <input
                          type="text"
                          maxLength={50}
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Elena Alvarez"
                          className="h-10 w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] pr-3.5 pl-10 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
                        />
                      </div>
                      <p className="mt-1.5 text-xs text-[var(--th-text-muted)]">
                        Public name displayed on posts and replies.
                      </p>
                    </div>
                  </div>

                  {/* Email */}
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--th-text-secondary)]">
                      Email Address
                    </label>
                    <div className="relative mt-1.5">
                      <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--th-text-muted)]" />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="neighbor@example.com"
                        className="h-10 w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] pr-3.5 pl-10 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
                      />
                    </div>
                    <div className="mt-1.5 min-h-[18px]">
                      <AnimatePresence mode="wait">
                        {emailStatus.state !== 'idle' && (
                          <motion.p
                            key={`${emailStatus.state}:${emailStatus.message}`}
                            initial={{ opacity: 0, y: -2 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0 }}
                            className={`flex items-center gap-1.5 text-xs ${
                              emailStatus.state === 'available'
                                ? 'text-emerald-300'
                                : emailStatus.state === 'unavailable'
                                  ? 'text-[#E6A49B]'
                                  : 'text-[var(--th-text-secondary)]'
                            }`}
                          >
                            {emailStatus.state === 'checking' && (
                              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                            )}
                            {emailStatus.state === 'available' && (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            )}
                            {emailStatus.state === 'unavailable' && (
                              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                            )}
                            <span>{emailStatus.message}</span>
                          </motion.p>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>

                  {/* Initial Password + Confirm Password */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold uppercase tracking-wide text-[var(--th-text-secondary)]">
                        Initial Password
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const generated = generateTempPassword();
                          setPassword(generated);
                          setConfirmPassword(generated);
                          setShowPassword(true);
                          setShowConfirm(true);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--th-accent)] hover:underline"
                      >
                        <Wand2 className="h-3 w-3" />
                        Generate strong password
                      </button>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="relative">
                        <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--th-text-muted)]" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Set initial password"
                          className="h-10 w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] pr-10 pl-10 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((p) => !p)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute top-1/2 right-3 -translate-y-1/2 text-[var(--th-text-muted)] hover:text-[var(--th-text-primary)]"
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>

                      <div className="relative">
                        <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--th-text-muted)]" />
                        <input
                          type={showConfirm ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Confirm initial password"
                          className="h-10 w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] pr-10 pl-10 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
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

                    <div className="flex flex-wrap gap-x-4 gap-y-1.5 rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)]/55 px-3.5 py-2 text-xs">
                      <span className={`inline-flex items-center gap-1 ${passwordChecks.minLength ? 'text-emerald-300' : 'text-[var(--th-text-muted)]'}`}>
                        <Check className="h-3 w-3" />
                        8+ chars
                      </span>
                      <span className={`inline-flex items-center gap-1 ${passwordChecks.hasLetter ? 'text-emerald-300' : 'text-[var(--th-text-muted)]'}`}>
                        <Check className="h-3 w-3" />
                        Letter
                      </span>
                      <span className={`inline-flex items-center gap-1 ${passwordChecks.hasNumberOrSymbol ? 'text-emerald-300' : 'text-[var(--th-text-muted)]'}`}>
                        <Check className="h-3 w-3" />
                        Number or symbol
                      </span>
                      <span className={`inline-flex items-center gap-1 ${passwordChecks.matches ? 'text-emerald-300' : 'text-[var(--th-text-muted)]'}`}>
                        <Check className="h-3 w-3" />
                        Match
                      </span>
                    </div>

                    <label className="flex items-center gap-2.5 text-xs text-[var(--th-text-secondary)] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={requirePasswordChange}
                        onChange={(e) => setRequirePasswordChange(e.target.checked)}
                        className="h-4 w-4 rounded border-[var(--th-border)] accent-[var(--th-accent)]"
                      />
                      Require member to set a personal password on first sign-in
                    </label>
                  </div>

                  {/* Account Summary Preview */}
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)]/60 px-4 py-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        name={displayName.trim() || normalizedUsername || 'New Member'}
                        color="#8E5E53"
                        imageUrl={avatarDataUrl || null}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[var(--th-text-primary)]">
                          {displayName.trim() || 'New Member Preview'}
                        </p>
                        <p className="truncate text-xs text-[var(--th-text-secondary)]">
                          @{normalizedUsername || 'username'} · {normalizedEmail || 'email@example.com'}
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--th-border)] bg-[var(--th-surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--th-text-secondary)]">
                      <ShieldCheck className="h-3 w-3 text-[var(--th-accent)]" />
                      Member
                    </span>
                  </div>

                  <AnimatePresence>
                    {formError && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        className="rounded-xl border border-[var(--th-danger-border)] bg-[var(--th-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--th-text-primary)]"
                      >
                        {formError}
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="flex items-center justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={handleClose}
                      disabled={submitting}
                      className="rounded-xl border border-[var(--th-border)] bg-[var(--th-surface)] px-4 py-2.5 text-sm font-medium text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)] disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <motion.button
                      type="submit"
                      disabled={submitting}
                      {...tapProps}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--th-btn-primary-bg)] px-5 py-2.5 text-sm font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)] disabled:opacity-60"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Creating Account...
                        </>
                      ) : (
                        <>
                          <UserPlus className="h-4 w-4" />
                          Create Account
                        </>
                      )}
                    </motion.button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
