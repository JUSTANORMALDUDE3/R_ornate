import { useCallback, useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  KeyRound,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { getButtonTapProps } from '../../animations';
import { useToast } from '../../hooks/useToast';
import { forumRepository } from '../../services/repository';
import type { AdminMemberItem, AdminMemberListResponse } from '../../types/forum';
import { formatRelativeTime } from '../../utils/time';
import { Avatar } from '../common/Avatar';
import { CreateMemberModal } from './CreateMemberModal';
import { DeleteMemberModal, EditMemberModal, ResetPasswordModal } from './MemberActionModals';

interface UserManagementSectionProps {
  currentAdminId: string;
  onDirectoryChanged: () => void;
}

export function UserManagementSection({
  currentAdminId,
  onDirectoryChanged,
}: UserManagementSectionProps) {
  const { showToast } = useToast();
  const reducedMotion = useReducedMotion();
  const createTapProps = getButtonTapProps(reducedMotion);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest' | 'alpha'>('newest');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [page, setPage] = useState(1);

  const [directory, setDirectory] = useState<AdminMemberListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<AdminMemberItem | null>(null);
  const [resettingMember, setResettingMember] = useState<AdminMemberItem | null>(null);
  const [deletingMember, setDeletingMember] = useState<AdminMemberItem | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 260);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const fetchMembers = useCallback(async () => {
    if (!forumRepository.queryAdminMembers) {
      setError('User Management requires the Supabase backend.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await forumRepository.queryAdminMembers({
        search: debouncedSearch,
        sort,
        status: statusFilter,
        page,
        pageSize: 10,
      });
      setDirectory(res);
    } catch (err) {
      setError((err as Error).message || 'Could not load community members.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, sort, statusFilter, page]);

  useEffect(() => {
    void fetchMembers();
  }, [fetchMembers]);

  async function handleQuickToggleSuspend(member: AdminMemberItem) {
    if (!forumRepository.updateMemberAccess) return;
    const nextStatus = member.status === 'suspended' ? 'active' : 'suspended';
    try {
      await forumRepository.updateMemberAccess(member.id, { status: nextStatus });
      showToast(
        nextStatus === 'suspended' ? `@${member.username} suspended.` : `@${member.username} reactivated.`,
        'success'
      );
      await fetchMembers();
      onDirectoryChanged();
    } catch (err) {
      showToast((err as Error).message || 'Could not update member status.', 'error');
    }
  }

  const stats = directory?.stats || { total: 0, active: 0, suspended: 0, recent7d: 0 };
  const pagination = directory?.pagination || {
    page: 1,
    pageSize: 10,
    totalFiltered: 0,
    totalPages: 1,
  };
  const members = directory?.members || [];

  return (
    <div className="space-y-4">
      {/* User Management Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-5">
        <div>
          <h2 className="font-[var(--font-display)] text-lg font-bold text-[var(--th-text-primary)]">
            User Management
          </h2>
          <p className="mt-0.5 text-xs text-[var(--th-text-secondary)]">
            Create invitation-only accounts, manage access, update member profiles, reset passwords, or remove members.
          </p>
        </div>

        <motion.button
          type="button"
          onClick={() => setCreateOpen(true)}
          {...createTapProps}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--th-btn-primary-bg)] px-4 text-sm font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)]"
        >
          <UserPlus className="h-4 w-4" />
          + Create New Member
        </motion.button>
      </div>

      {/* Overview Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-4">
          <div className="flex items-center gap-2 text-xs text-[var(--th-text-secondary)]">
            <Users className="h-4 w-4 text-[var(--th-accent)]" />
            Total Members
          </div>
          <p className="mt-2 text-2xl font-bold text-[var(--th-text-primary)]">{stats.total}</p>
        </div>
        <div className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-4">
          <div className="flex items-center gap-2 text-xs text-[var(--th-text-secondary)]">
            <UserCheck className="h-4 w-4 text-[var(--th-accent)]" />
            Active
          </div>
          <p className="mt-2 text-2xl font-bold text-[var(--th-text-primary)]">{stats.active}</p>
        </div>
        <div className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-4">
          <div className="flex items-center gap-2 text-xs text-[var(--th-text-secondary)]">
            <UserX className="h-4 w-4 text-[var(--th-accent)]" />
            Suspended
          </div>
          <p className="mt-2 text-2xl font-bold text-[var(--th-text-primary)]">{stats.suspended}</p>
        </div>
        <div className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-4">
          <div className="flex items-center gap-2 text-xs text-[var(--th-text-secondary)]">
            <Clock className="h-4 w-4 text-[var(--th-accent)]" />
            Created (7d)
          </div>
          <p className="mt-2 text-2xl font-bold text-[var(--th-text-primary)]">{stats.recent7d}</p>
        </div>
      </div>

      {/* Search, Filter & Sort Controls */}
      <div className="flex flex-col sm:flex-row gap-3 rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-4">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--th-text-muted)]" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by username, display name, or email..."
            className="h-10 w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] pr-3.5 pl-10 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
          />
        </div>
        <div className="flex gap-2">
          <select
            value={statusFilter}
            onChange={(e) => {
              const v = e.target.value;
              setStatusFilter(v === 'active' || v === 'suspended' ? v : 'all');
              setPage(1);
            }}
            aria-label="Filter by status"
            className="h-10 rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] px-3 text-xs sm:text-sm text-[var(--th-text-primary)] focus:border-[var(--th-accent)] focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="suspended">Suspended Only</option>
          </select>
          <select
            value={sort}
            onChange={(e) => {
              const v = e.target.value;
              setSort(v === 'oldest' || v === 'alpha' ? v : 'newest');
              setPage(1);
            }}
            aria-label="Sort members"
            className="h-10 rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] px-3 text-xs sm:text-sm text-[var(--th-text-primary)] focus:border-[var(--th-accent)] focus:outline-none"
          >
            <option value="newest">Newest Members</option>
            <option value="oldest">Oldest Members</option>
            <option value="alpha">Alphabetical</option>
          </select>
        </div>
      </div>

      {/* Member Directory */}
      {error ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--th-danger-border)] bg-[var(--th-danger-bg)] px-4 py-3 text-sm text-[var(--th-text-primary)]">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void fetchMembers()}
            className="rounded-lg border border-[var(--th-border)] bg-[var(--th-surface)] px-3 py-1 text-xs font-medium hover:bg-[var(--th-surface-hover)]"
          >
            Retry
          </button>
        </div>
      ) : loading && !directory ? (
        <div className="h-52 animate-pulse rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)]" />
      ) : members.length === 0 ? (
        <div className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-8 text-center">
          <p className="text-sm font-medium text-[var(--th-text-primary)]">
            No matching community members found.
          </p>
          <p className="mt-1 text-xs text-[var(--th-text-secondary)]">
            Try clearing your search filter or click &ldquo;+ Create New Member&rdquo; to invite someone.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {members.map((m) => {
            const isSelf = m.id === currentAdminId;
            return (
              <div
                key={m.id}
                className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-4"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    name={m.displayName}
                    color={m.avatarColor}
                    imageUrl={m.avatarUrl}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/profile/${m.username}`}
                        className="text-sm font-semibold text-[var(--th-text-primary)] hover:text-[var(--th-accent)] truncate"
                      >
                        {m.displayName}
                      </Link>
                      <span className="text-xs text-[var(--th-text-secondary)]">@{m.username}</span>

                      {m.role === 'admin' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--th-badge-bg)] border border-[var(--th-border)] px-2 py-0.5 text-[10px] font-semibold text-[var(--th-text-primary)]">
                          <ShieldCheck className="h-2.5 w-2.5 text-[var(--th-accent)]" />
                          Admin
                        </span>
                      ) : (
                        <span className="rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--th-text-secondary)]">
                          Member
                        </span>
                      )}

                      {m.status === 'suspended' ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--th-danger-border)] bg-[var(--th-danger-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--th-danger-btn)]">
                          <ShieldAlert className="h-2.5 w-2.5" />
                          Suspended
                        </span>
                      ) : (
                        <span className="rounded-full border border-[var(--th-border)] px-2 py-0.5 text-[10px] text-emerald-300">
                          Active
                        </span>
                      )}

                      {m.mustChangePassword && (
                        <span className="rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-2 py-0.5 text-[10px] text-[var(--th-accent)]">
                          First-login reset pending
                        </span>
                      )}

                      {isSelf && (
                        <span className="rounded-full border border-[var(--th-border)] px-2 py-0.5 text-[10px] text-[var(--th-text-muted)]">
                          You
                        </span>
                      )}
                    </div>

                    <p className="mt-0.5 text-xs text-[var(--th-text-secondary)] truncate">
                      {m.email || 'No email'} · Created {new Date(m.createdAt).toLocaleDateString()} ({formatRelativeTime(m.createdAt)})
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setEditingMember(m)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-2.5 py-1.5 text-xs text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
                  >
                    <Edit3 className="h-3.5 w-3.5 text-[var(--th-accent)]" />
                    Edit
                  </button>

                  {!isSelf && (
                    <>
                      <button
                        type="button"
                        onClick={() => setResettingMember(m)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-2.5 py-1.5 text-xs text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
                      >
                        <KeyRound className="h-3.5 w-3.5 text-[var(--th-accent)]" />
                        Reset Password
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleQuickToggleSuspend(m)}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                          m.status === 'suspended'
                            ? 'border-[var(--th-border)] bg-[var(--th-btn-primary-bg)] text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)]'
                            : 'border-[var(--th-border)] bg-[var(--th-surface-soft)] text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]'
                        }`}
                      >
                        {m.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeletingMember(m)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--th-danger-border)] bg-[var(--th-surface-soft)] px-2.5 py-1.5 text-xs text-[var(--th-danger-btn)] hover:bg-[var(--th-danger-bg)]"
                        aria-label={`Delete ${m.username}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-between rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] px-4 py-3 text-xs text-[var(--th-text-secondary)]">
          <span>
            Showing page {pagination.page} of {pagination.totalPages} ({pagination.totalFiltered} members)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)] disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)] disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Modals */}
      <CreateMemberModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => {
          void fetchMembers();
          onDirectoryChanged();
        }}
      />

      <EditMemberModal
        key={editingMember?.id || 'none-edit'}
        member={editingMember}
        currentAdminId={currentAdminId}
        onClose={() => setEditingMember(null)}
        onUpdated={() => {
          showToast('Member account updated.', 'success');
          void fetchMembers();
          onDirectoryChanged();
        }}
      />

      <ResetPasswordModal
        key={resettingMember?.id || 'none-reset'}
        member={resettingMember}
        onClose={() => setResettingMember(null)}
        onUpdated={() => {
          showToast('Member password reset successfully.', 'success');
          void fetchMembers();
        }}
      />

      <DeleteMemberModal
        key={deletingMember?.id || 'none-delete'}
        member={deletingMember}
        onClose={() => setDeletingMember(null)}
        onDeleted={() => {
          showToast('Member account permanently deleted.', 'success');
          void fetchMembers();
          onDirectoryChanged();
        }}
      />
    </div>
  );
}
