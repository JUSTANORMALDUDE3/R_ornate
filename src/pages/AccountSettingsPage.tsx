import { AlertTriangle, ArrowRight, KeyRound, Settings, Shield, User } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { Link } from 'react-router-dom';
import { getButtonTapProps } from '../animations';
import { Avatar } from '../components/common/Avatar';
import { useAuth } from '../hooks/useAuth';

export function AccountSettingsPage() {
  const { user } = useAuth();
  const reducedMotion = useReducedMotion();
  const tapProps = getButtonTapProps(reducedMotion);

  if (!user) return null;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {/* Header Card */}
      <section className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <Settings className="h-5 w-5 text-[var(--th-accent)]" />
          <h1 className="font-[var(--font-display)] text-xl font-bold text-[var(--th-text-primary)]">
            Account Settings
          </h1>
        </div>
        <p className="mt-1 text-sm text-[var(--th-text-secondary)]">
          Manage your R/ornate account details, community identity, and permanent account controls.
        </p>

        <div className="mt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)] p-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <Avatar
              name={user.display_name}
              color={user.avatar_color}
              imageUrl={user.avatar_url}
              size="md"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-sm font-semibold text-[var(--th-text-primary)]">
                  {user.display_name}
                </p>
                {user.role === 'admin' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--th-border)] bg-[var(--th-badge-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--th-text-primary)]">
                    <Shield className="h-2.5 w-2.5 text-[var(--th-accent)]" />
                    Administrator
                  </span>
                )}
              </div>
              <p className="truncate text-xs text-[var(--th-text-secondary)]">@{user.username}</p>
            </div>
          </div>

          <Link
            to="/profile"
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface)] px-4 py-2 text-xs font-semibold text-[var(--th-text-primary)] transition hover:bg-[var(--th-surface-hover)]"
          >
            <User className="h-3.5 w-3.5 text-[var(--th-accent)]" />
            View &amp; Edit Profile
          </Link>
        </div>
      </section>

      {/* Account Preferences / Security */}
      <section className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-[var(--th-text-primary)]">
            Community Membership
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--th-text-secondary)]">
            R/ornate is an invitation-based neighborhood and friends community. Your discussions, comments, bookmarks,
            and uploaded media are visible only to active signed-in community members.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-[var(--th-border)] pt-4">
          <div>
            <p className="text-sm font-medium text-[var(--th-text-primary)]">Password &amp; Sign-In Security</p>
            <p className="text-xs text-[var(--th-text-secondary)]">
              Update your account password anytime.
            </p>
          </div>
          <Link
            to="/settings/password"
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-4 py-2 text-xs font-semibold text-[var(--th-text-primary)] transition hover:bg-[var(--th-surface-hover)]"
          >
            <KeyRound className="h-3.5 w-3.5 text-[var(--th-accent)]" />
            Change Password
          </Link>
        </div>
      </section>

      {/* Distinct Account Deletion Section */}
      <section className="rounded-2xl border border-[var(--th-danger-border)] bg-[var(--th-danger-bg)]/50 p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-[var(--th-danger-btn)]" />
              <h2 className="text-base font-semibold text-[var(--th-text-primary)]">
                Delete Account
              </h2>
            </div>
            <p className="text-sm text-[var(--th-text-secondary)]">
              Permanently remove your R/ornate account and associated data.
            </p>
          </div>

          <motion.div {...tapProps} className="shrink-0">
            <Link
              to="/settings/delete-account"
              className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-full border border-[var(--th-danger-border)] bg-[var(--th-danger-btn-bg)] px-4 py-2 text-xs sm:text-sm font-semibold text-[var(--th-text-primary)] transition hover:bg-[var(--th-danger-btn-hover)]"
            >
              <span>Delete Account</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </motion.div>
        </div>
      </section>
    </div>
  );
}
