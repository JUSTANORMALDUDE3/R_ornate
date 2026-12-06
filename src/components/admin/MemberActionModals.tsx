import { useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Trash2,
  UserCog,
  X,
} from 'lucide-react';
import {
  backdropVariants,
  getButtonTapProps,
  getModalVariants,
} from '../../animations';
import { forumRepository } from '../../services/repository';
import type { AdminMemberItem, DeletionJob } from '../../types/forum';
import { Avatar } from '../common/Avatar';
import { AvatarCustomizer } from '../common/AvatarCustomizer';

interface EditMemberModalProps {
  member: AdminMemberItem | null;
  currentAdminId: string;
  onClose: () => void;
  onUpdated: (member: AdminMemberItem) => void;
}

export function EditMemberModal({
  member,
  currentAdminId,
  onClose,
  onUpdated,
}: EditMemberModalProps) {
  const reducedMotion = useReducedMotion();
  const modalVariants = getModalVariants(reducedMotion);

  const [displayName, setDisplayName] = useState(member?.displayName || '');
  const [status, setStatus] = useState<'active' | 'suspended'>(
    member?.status === 'suspended' ? 'suspended' : 'active'
  );
  const [role, setRole] = useState<'admin' | 'member'>(member?.role || 'member');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(member?.avatarUrl ?? null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const isSelf = member?.id === currentAdminId;
  const tapProps = getButtonTapProps(reducedMotion, saving || avatarBusy);

  async function handleAvatarUpload(dataUrl: string) {
    if (!member || !forumRepository.updateMemberAvatarByAdmin) return;
    setAvatarBusy(true);
    setError('');
    try {
      const updated = await forumRepository.updateMemberAvatarByAdmin(member.id, dataUrl);
      setAvatarUrl(updated.avatarUrl);
      onUpdated(updated);
    } catch (err) {
      setError((err as Error).message || 'Could not update member avatar.');
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleAvatarRemove() {
    if (!member || !forumRepository.removeMemberAvatarByAdmin) return;
    setAvatarBusy(true);
    setError('');
    try {
      const updated = await forumRepository.removeMemberAvatarByAdmin(member.id);
      setAvatarUrl(null);
      onUpdated(updated);
    } catch (err) {
      setError((err as Error).message || 'Could not remove member avatar.');
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!member || !forumRepository.updateMemberAccess) return;
    const trimmed = displayName.trim();
    if (trimmed.length < 2 || trimmed.length > 50) {
      setError('Display name must be between 2 and 50 characters.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const payload = isSelf
        ? { displayName: trimmed }
        : { displayName: trimmed, status, role };
      const updated = await forumRepository.updateMemberAccess(member.id, payload);
      onUpdated(updated);
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Could not save member details.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AnimatePresence>
      {member && (
        <motion.div
          variants={backdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--th-backdrop)] p-4 backdrop-blur-xs overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <motion.div
            variants={modalVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="my-auto w-full max-w-lg rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface-elevated)] p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--th-border)] pb-4">
              <div className="flex items-center gap-2.5">
                <UserCog className="h-5 w-5 text-[var(--th-accent)]" />
                <div>
                  <h3 className="text-base font-semibold text-[var(--th-text-primary)]">
                    Edit Member · @{member.username}
                  </h3>
                  <p className="text-xs text-[var(--th-text-secondary)]">{member.email || 'No email'}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={saving || avatarBusy}
                className="rounded-lg p-1 text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-5 space-y-4">
              <div className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface-soft)]/70 p-4">
                <AvatarCustomizer
                  displayName={displayName || member.displayName}
                  username={member.username}
                  imageUrl={avatarUrl}
                  avatarColor={member.avatarColor}
                  busy={avatarBusy}
                  onCroppedChange={(dataUrl) => void handleAvatarUpload(dataUrl)}
                  onRemove={avatarUrl ? () => void handleAvatarRemove() : undefined}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--th-text-secondary)]">
                  Display Name
                </label>
                <input
                  type="text"
                  maxLength={50}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] px-3.5 text-sm text-[var(--th-text-primary)] focus:border-[var(--th-accent)] focus:outline-none"
                />
              </div>

              {!isSelf && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--th-text-secondary)]">
                      Status
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value === 'suspended' ? 'suspended' : 'active')}
                      className="mt-1.5 h-10 w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] px-3 text-sm text-[var(--th-text-primary)] focus:border-[var(--th-accent)] focus:outline-none"
                    >
                      <option value="active">Active</option>
                      <option value="suspended">Suspended</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--th-text-secondary)]">
                      Role
                    </label>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value === 'admin' ? 'admin' : 'member')}
                      className="mt-1.5 h-10 w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] px-3 text-sm text-[var(--th-text-primary)] focus:border-[var(--th-accent)] focus:outline-none"
                    >
                      <option value="member">Member</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-[var(--th-danger-border)] bg-[var(--th-danger-bg)] px-3.5 py-2 text-xs text-[var(--th-text-primary)]">
                  {error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={saving || avatarBusy}
                  className="rounded-xl border border-[var(--th-border)] bg-[var(--th-surface)] px-4 py-2 text-sm font-medium text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
                >
                  Cancel
                </button>
                <motion.button
                  type="submit"
                  disabled={saving || avatarBusy}
                  {...tapProps}
                  className="rounded-xl bg-[var(--th-btn-primary-bg)] px-4 py-2 text-sm font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)] disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </motion.button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface ResetPasswordModalProps {
  member: AdminMemberItem | null;
  onClose: () => void;
  onUpdated: (member: AdminMemberItem) => void;
}

export function ResetPasswordModal({ member, onClose, onUpdated }: ResetPasswordModalProps) {
  const reducedMotion = useReducedMotion();
  const modalVariants = getModalVariants(reducedMotion);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [requirePasswordChange, setRequirePasswordChange] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const tapProps = getButtonTapProps(reducedMotion, submitting);

  const checks = useMemo(
    () => ({
      minLength: newPassword.length >= 8,
      hasLetter: /[A-Za-z]/.test(newPassword),
      hasNumberOrSymbol: /[\d\W_]/.test(newPassword),
      matches: confirmPassword.length > 0 && newPassword === confirmPassword,
    }),
    [newPassword, confirmPassword]
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!member || !forumRepository.resetMemberPassword) return;
    if (!checks.minLength || !checks.hasLetter || !checks.hasNumberOrSymbol) {
      setError('Password must be 8+ characters and include a letter and number or symbol.');
      return;
    }
    if (!checks.matches) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const updated = await forumRepository.resetMemberPassword(
        member.id,
        newPassword,
        requirePasswordChange
      );
      setNewPassword('');
      setConfirmPassword('');
      onUpdated(updated);
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Could not reset member password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AnimatePresence>
      {member && (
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
            <div className="flex items-start justify-between gap-3 border-b border-[var(--th-border)] pb-4">
              <div className="flex items-center gap-2.5">
                <KeyRound className="h-5 w-5 text-[var(--th-accent)]" />
                <div>
                  <h3 className="text-base font-semibold text-[var(--th-text-primary)]">
                    Reset Password
                  </h3>
                  <p className="text-xs text-[var(--th-text-secondary)]">
                    Assign a new temporary password for @{member.username}.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded-lg p-1 text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--th-text-secondary)]">
                  New Temporary Password
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--th-text-muted)]" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="8+ chars with letter & number/symbol"
                    className="h-10 w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] pr-10 pl-10 text-sm text-[var(--th-text-primary)] focus:border-[var(--th-accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    className="absolute top-1/2 right-3 -translate-y-1/2 text-[var(--th-text-muted)] hover:text-[var(--th-text-primary)]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--th-text-secondary)]">
                  Confirm Password
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter temporary password"
                  className="mt-1.5 h-10 w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] px-3.5 text-sm text-[var(--th-text-primary)] focus:border-[var(--th-accent)] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                <span className={`inline-flex items-center gap-1 ${checks.minLength ? 'text-emerald-300' : 'text-[var(--th-text-muted)]'}`}>
                  <Check className="h-3 w-3" /> 8+ chars
                </span>
                <span className={`inline-flex items-center gap-1 ${checks.hasLetter ? 'text-emerald-300' : 'text-[var(--th-text-muted)]'}`}>
                  <Check className="h-3 w-3" /> Letter
                </span>
                <span className={`inline-flex items-center gap-1 ${checks.hasNumberOrSymbol ? 'text-emerald-300' : 'text-[var(--th-text-muted)]'}`}>
                  <Check className="h-3 w-3" /> Number/symbol
                </span>
                <span className={`inline-flex items-center gap-1 ${checks.matches ? 'text-emerald-300' : 'text-[var(--th-text-muted)]'}`}>
                  <Check className="h-3 w-3" /> Match
                </span>
              </div>

              <label className="flex items-center gap-2 text-xs text-[var(--th-text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={requirePasswordChange}
                  onChange={(e) => setRequirePasswordChange(e.target.checked)}
                  className="h-4 w-4 rounded border-[var(--th-border)] accent-[var(--th-accent)]"
                />
                Require member to change password on next login
              </label>

              {error && (
                <div className="rounded-xl border border-[var(--th-danger-border)] bg-[var(--th-danger-bg)] px-3.5 py-2 text-xs text-[var(--th-text-primary)]">
                  {error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="rounded-xl border border-[var(--th-border)] bg-[var(--th-surface)] px-4 py-2 text-sm font-medium text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
                >
                  Cancel
                </button>
                <motion.button
                  type="submit"
                  disabled={submitting}
                  {...tapProps}
                  className="rounded-xl bg-[var(--th-btn-primary-bg)] px-4 py-2 text-sm font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)] disabled:opacity-50"
                >
                  {submitting ? 'Updating...' : 'Reset Password'}
                </motion.button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface DeleteMemberModalProps {
  member: AdminMemberItem | null;
  onClose: () => void;
  onDeleted: (deletedUserId: string) => void;
}

export function DeleteMemberModal({ member, onClose, onDeleted }: DeleteMemberModalProps) {
  const reducedMotion = useReducedMotion();
  const modalVariants = getModalVariants(reducedMotion);

  const [confirmUsername, setConfirmUsername] = useState('');
  const [job, setJob] = useState<DeletionJob | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');

  async function handleStartDeletion(e: FormEvent) {
    e.preventDefault();
    if (
      !member ||
      !forumRepository.startAdminMemberDeletion ||
      !forumRepository.advanceAdminMemberDeletion
    ) {
      return;
    }

    if (confirmUsername.trim().toLowerCase() !== member.username.toLowerCase()) {
      setError(`Type "${member.username}" exactly to confirm deletion.`);
      return;
    }

    setError('');
    setRunning(true);
    try {
      const started = await forumRepository.startAdminMemberDeletion(member.id, confirmUsername.trim());
      let currentJob = started.job;
      setJob(currentJob);

      while (currentJob.status !== 'completed' && currentJob.status !== 'failed') {
        currentJob = await forumRepository.advanceAdminMemberDeletion(currentJob.id, member.id);
        setJob(currentJob);
      }

      if (currentJob.status === 'failed') {
        setError(currentJob.errorMessage || 'Deletion stopped at an intermediate stage.');
        return;
      }

      onDeleted(member.id);
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Could not delete member account.');
    } finally {
      setRunning(false);
    }
  }

  return (
    <AnimatePresence>
      {member && (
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
            className="w-full max-w-md rounded-2xl border border-[var(--th-danger-border)] bg-[var(--th-surface-elevated)] p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--th-danger-bg)] text-[var(--th-danger-btn)]">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-[var(--th-text-primary)]">
                    Delete Member Permanently
                  </h3>
                  <p className="text-xs text-[var(--th-text-secondary)]">
                    Uses R/ornate&apos;s full 9-stage cleanup workflow.
                  </p>
                </div>
              </div>
              {!running && (
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg p-1 text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="mt-4 flex items-center gap-3 rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-3.5 py-2.5">
              <Avatar
                name={member.displayName}
                color={member.avatarColor}
                imageUrl={member.avatarUrl}
                size="sm"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[var(--th-text-primary)]">
                  {member.displayName}
                </p>
                <p className="truncate text-xs text-[var(--th-text-secondary)]">
                  @{member.username} · {member.email || 'No email'}
                </p>
              </div>
            </div>

            {job ? (
              <div className="mt-4 space-y-3">
                <div className="flex items-center justify-between text-xs text-[var(--th-text-secondary)]">
                  <span>{job.stageLabel}</span>
                  <span>{job.progressPercent}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[var(--th-surface-soft)]">
                  <motion.div
                    className="h-full bg-[var(--th-danger-btn)]"
                    initial={{ width: 0 }}
                    animate={{ width: `${job.progressPercent}%` }}
                    transition={{ duration: 0.25 }}
                  />
                </div>
              </div>
            ) : (
              <form onSubmit={handleStartDeletion} className="mt-4 space-y-4">
                <p className="text-xs leading-relaxed text-[var(--th-text-secondary)]">
                  This permanently removes <strong className="text-[var(--th-text-primary)]">@{member.username}</strong>, their posts, votes, bookmarks, exclusive media, Storage avatar, and Supabase Auth login, while preserving reply threads started by other members.
                </p>

                <div>
                  <label className="block text-xs font-semibold text-[var(--th-text-secondary)]">
                    Type <span className="text-[var(--th-text-primary)]">{member.username}</span> to confirm
                  </label>
                  <input
                    type="text"
                    value={confirmUsername}
                    onChange={(e) => setConfirmUsername(e.target.value)}
                    placeholder={member.username}
                    className="mt-1.5 h-10 w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] px-3.5 text-sm text-[var(--th-text-primary)] focus:border-[var(--th-danger-border)] focus:outline-none"
                  />
                </div>

                {error && (
                  <div className="rounded-xl border border-[var(--th-danger-border)] bg-[var(--th-danger-bg)] px-3.5 py-2 text-xs text-[var(--th-text-primary)]">
                    {error}
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={running}
                    className="rounded-xl border border-[var(--th-border)] bg-[var(--th-surface)] px-4 py-2 text-sm font-medium text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={running}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--th-danger-border)] bg-[var(--th-danger-btn-bg)] px-4 py-2 text-sm font-semibold text-[var(--th-text-primary)] hover:bg-[var(--th-danger-btn-hover)] disabled:opacity-50"
                  >
                    {running ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Deleting...
                      </>
                    ) : (
                      <>
                        <Trash2 className="h-4 w-4" />
                        Delete Permanently
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
