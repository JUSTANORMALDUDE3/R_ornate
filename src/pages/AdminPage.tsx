import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Edit3,
  ExternalLink,
  Flag,
  FolderKanban,
  Lock,
  Megaphone,
  MessageSquare,
  Pin,
  Plus,
  Shield,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Link, Navigate } from 'react-router-dom';
import { Avatar } from '../components/common/Avatar';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { useAuth } from '../hooks/useAuth';
import { useForumMeta } from '../hooks/useForumMeta';
import { useToast } from '../hooks/useToast';
import { forumRepository } from '../services/repository';
import type { AdminMemberItem, AdminOverview, Category, Post } from '../types/forum';
import { formatRelativeTime } from '../utils/time';

type AdminTab = 'overview' | 'members' | 'posts' | 'categories' | 'reports' | 'announcements';

export function AdminPage() {
  const { user } = useAuth();
  const { refreshMeta } = useForumMeta();
  const { showToast } = useToast();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [postToDelete, setPostToDelete] = useState<Post | null>(null);
  const [deletingPost, setDeletingPost] = useState(false);

  // Category creation / editing state
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [creatingCat, setCreatingCat] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatDesc, setEditCatDesc] = useState('');

  // Notice & Announcement state
  const [noticeText, setNoticeText] = useState('');
  const [savingNotice, setSavingNotice] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annContent, setAnnContent] = useState('');
  const [publishingAnn, setPublishingAnn] = useState(false);

  // Members state
  const [members, setMembers] = useState<AdminMemberItem[]>([]);
  const [membersError, setMembersError] = useState('');
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [newMemberDisplayName, setNewMemberDisplayName] = useState('');
  const [newMemberUsername, setNewMemberUsername] = useState('');
  const [newMemberPassword, setNewMemberPassword] = useState('');
  const [newMemberRole, setNewMemberRole] = useState<'member' | 'admin'>('member');
  const [creatingMember, setCreatingMember] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    setMembersError('');
    try {
      const overview = await forumRepository.getAdminOverview();
      setData(overview);
      setNoticeText(overview.communityNotice);
    } catch (err) {
      setError((err as Error).message || 'Could not load admin dashboard.');
    } finally {
      setLoading(false);
    }

    if (forumRepository.getAdminMembers) {
      try {
        const memberList = await forumRepository.getAdminMembers();
        setMembers(memberList);
      } catch (err) {
        setMembersError((err as Error).message || 'Could not load members.');
      }
    }
  }, []);

  useEffect(() => {
    if (user?.role === 'admin') {
      void loadOverview();
    }
  }, [user, loadOverview]);

  if (user && user.role !== 'admin') {
    return <Navigate to="/" replace />;
  }

  async function handlePin(post: Post) {
    try {
      const res = await forumRepository.togglePinPost(post.id);
      setData((prev) =>
        prev
          ? {
              ...prev,
              posts: prev.posts.map((p) =>
                p.id === post.id ? { ...p, isPinned: res.isPinned } : p
              ),
            }
          : null
      );
      showToast(res.isPinned ? 'Post pinned.' : 'Post unpinned.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Action failed.', 'error');
    }
  }

  async function handleLock(post: Post) {
    try {
      const res = await forumRepository.toggleLockPost(post.id);
      setData((prev) =>
        prev
          ? {
              ...prev,
              posts: prev.posts.map((p) =>
                p.id === post.id ? { ...p, isLocked: res.isLocked } : p
              ),
            }
          : null
      );
      showToast(res.isLocked ? 'Discussion locked.' : 'Discussion unlocked.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Action failed.', 'error');
    }
  }

  async function handleDeletePost() {
    if (!postToDelete) return;
    setDeletingPost(true);
    try {
      await forumRepository.deletePost(postToDelete.id);
      setPostToDelete(null);
      await Promise.all([loadOverview(), refreshMeta()]);
      showToast('Post removed.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Failed to delete post.', 'error');
    } finally {
      setDeletingPost(false);
    }
  }

  async function handleCreateCategory(e: FormEvent) {
    e.preventDefault();
    if (newCatName.trim().length < 2) {
      showToast('Category name must be at least 2 characters.', 'error');
      return;
    }
    setCreatingCat(true);
    try {
      await forumRepository.createCategory(newCatName.trim(), newCatDesc.trim());
      setNewCatName('');
      setNewCatDesc('');
      await Promise.all([loadOverview(), refreshMeta()]);
      showToast('Category added.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Could not add category.', 'error');
    } finally {
      setCreatingCat(false);
    }
  }

  async function handleSaveCategoryEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingCat) return;
    try {
      await forumRepository.updateCategory(editingCat.id, editCatName.trim(), editCatDesc.trim());
      setEditingCat(null);
      await Promise.all([loadOverview(), refreshMeta()]);
      showToast('Category updated.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Could not update category.', 'error');
    }
  }

  async function handleDeleteCategory(catId: string) {
    try {
      await forumRepository.deleteCategory(catId);
      await Promise.all([loadOverview(), refreshMeta()]);
      showToast('Category deleted.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Could not delete category.', 'error');
    }
  }

  async function handleReportAction(id: string, status: 'resolved' | 'dismissed') {
    try {
      await forumRepository.updateReportStatus(id, status);
      await loadOverview();
      showToast(`Report marked as ${status}.`, 'success');
    } catch (err) {
      showToast((err as Error).message || 'Could not update report.', 'error');
    }
  }

  async function handleSaveNotice(e: FormEvent) {
    e.preventDefault();
    setSavingNotice(true);
    try {
      await forumRepository.updateCommunityNotice(noticeText.trim());
      await refreshMeta();
      showToast('Sidebar community notice updated.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Could not save notice.', 'error');
    } finally {
      setSavingNotice(false);
    }
  }

  async function handlePublishAnnouncement(e: FormEvent) {
    e.preventDefault();
    if (annTitle.trim().length < 3 || annContent.trim().length < 5) {
      showToast('Enter an announcement title and message.', 'error');
      return;
    }
    setPublishingAnn(true);
    try {
      await forumRepository.publishAnnouncement(annTitle.trim(), annContent.trim());
      setAnnTitle('');
      setAnnContent('');
      await Promise.all([loadOverview(), refreshMeta()]);
      showToast('Pinned announcement published!', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Could not publish announcement.', 'error');
    } finally {
      setPublishingAnn(false);
    }
  }

  async function handleCreateMember(e: FormEvent) {
    e.preventDefault();
    if (!forumRepository.createMemberAccount) {
      showToast('Member provisioning requires the Supabase backend.', 'error');
      return;
    }
    setCreatingMember(true);
    try {
      await forumRepository.createMemberAccount({
        email: newMemberEmail.trim(),
        displayName: newMemberDisplayName.trim(),
        username: newMemberUsername.trim().toLowerCase(),
        password: newMemberPassword,
        role: newMemberRole,
      });
      setNewMemberEmail('');
      setNewMemberDisplayName('');
      setNewMemberUsername('');
      setNewMemberPassword('');
      setNewMemberRole('member');
      await Promise.all([loadOverview(), refreshMeta()]);
      showToast('Member account created.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Could not create member.', 'error');
    } finally {
      setCreatingMember(false);
    }
  }

  async function handleToggleMemberStatus(member: AdminMemberItem) {
    if (!forumRepository.updateMemberAccess) return;
    const nextStatus = member.status === 'suspended' ? 'active' : 'suspended';
    try {
      await forumRepository.updateMemberAccess(member.id, { status: nextStatus });
      await Promise.all([loadOverview(), refreshMeta()]);
      showToast(
        nextStatus === 'suspended' ? `@${member.username} suspended.` : `@${member.username} reactivated.`,
        'success'
      );
    } catch (err) {
      showToast((err as Error).message || 'Could not update member status.', 'error');
    }
  }

  async function handleToggleMemberRole(member: AdminMemberItem) {
    if (!forumRepository.updateMemberAccess) return;
    const nextRole = member.role === 'admin' ? 'member' : 'admin';
    try {
      await forumRepository.updateMemberAccess(member.id, { role: nextRole });
      await loadOverview();
      showToast(`@${member.username} is now ${nextRole}.`, 'success');
    } catch (err) {
      showToast((err as Error).message || 'Could not update member role.', 'error');
    }
  }

  const tabs: Array<{ id: AdminTab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'members', label: `Members (${members.length})` },
    { id: 'posts', label: `Posts (${data?.posts.length ?? 0})` },
    { id: 'categories', label: `Categories (${data?.categories.length ?? 0})` },
    {
      id: 'reports',
      label: `Reports (${data?.counts.openReports ?? 0} open)`,
    },
    { id: 'announcements', label: 'Announcements' },
  ];

  return (
    <>
      <div className="space-y-5">
        <div className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-5">
          <div className="flex items-center gap-2.5">
            <Shield className="h-5 w-5 text-[var(--th-accent)]" />
            <h1 className="font-[var(--font-display)] text-xl font-bold text-[var(--th-text-primary)]">
              Administrator Dashboard
            </h1>
          </div>
          <p className="mt-1 text-sm text-[var(--th-text-secondary)]">
            Moderate discussions, manage topic categories, review reports, and publish community announcements.
          </p>

          <div className="mt-4 flex flex-wrap gap-1.5 border-t border-[var(--th-border)] pt-3">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-xl px-3.5 py-1.5 text-xs sm:text-sm font-medium transition ${
                  tab === t.id
                    ? 'bg-[var(--th-selected-bg)] text-[var(--th-selected-text)]'
                    : 'text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="h-64 animate-pulse rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)]" />
        ) : error || !data ? (
          <div className="rounded-2xl border border-[var(--th-danger-border)] bg-[var(--th-danger-bg)] p-5 text-sm text-[var(--th-text-primary)]">
            {error || 'Unable to load dashboard.'}
          </div>
        ) : (
          <>
            {/* OVERVIEW */}
            {tab === 'overview' && (
              <div className="space-y-5">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-4">
                    <div className="flex items-center gap-2 text-xs text-[var(--th-text-secondary)]">
                      <Users className="h-4 w-4 text-[var(--th-accent)]" />
                      Total Profiles
                    </div>
                    <p className="mt-2 text-2xl font-bold text-[var(--th-text-primary)]">{data.counts.totalMembers}</p>
                  </div>
                  <div className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-4">
                    <div className="flex items-center gap-2 text-xs text-[var(--th-text-secondary)]">
                      <FolderKanban className="h-4 w-4 text-[var(--th-accent)]" />
                      Total Posts
                    </div>
                    <p className="mt-2 text-2xl font-bold text-[var(--th-text-primary)]">{data.counts.totalPosts}</p>
                  </div>
                  <div className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-4">
                    <div className="flex items-center gap-2 text-xs text-[var(--th-text-secondary)]">
                      <MessageSquare className="h-4 w-4 text-[var(--th-accent)]" />
                      Total Comments
                    </div>
                    <p className="mt-2 text-2xl font-bold text-[var(--th-text-primary)]">{data.counts.totalComments}</p>
                  </div>
                  <div className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-4">
                    <div className="flex items-center gap-2 text-xs text-[var(--th-text-secondary)]">
                      <Flag className="h-4 w-4 text-[var(--th-accent)]" />
                      Total Reports
                    </div>
                    <p className="mt-2 text-2xl font-bold text-[var(--th-text-primary)]">
                      {data.counts.totalReports}{' '}
                      <span className="text-xs font-normal text-[var(--th-text-secondary)]">
                        ({data.counts.openReports} open)
                      </span>
                    </p>
                  </div>
                </div>

                {/* Quick Post Moderation preview */}
                <div className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-sm font-semibold text-[var(--th-text-primary)]">Recent Posts Moderation</h2>
                    <button
                      type="button"
                      onClick={() => setTab('posts')}
                      className="text-xs font-semibold text-[var(--th-accent)] hover:underline"
                    >
                      Manage all posts →
                    </button>
                  </div>
                  <div className="divide-y divide-[var(--th-border)]">
                    {data.posts.slice(0, 6).map((post) => (
                      <div key={post.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div className="min-w-0 flex-1">
                          <Link
                            to={`/post/${post.id}`}
                            className="block truncate text-sm font-medium text-[var(--th-text-primary)] hover:text-[var(--th-accent)]"
                          >
                            {post.title}
                          </Link>
                          <p className="text-xs text-[var(--th-text-secondary)]">
                            @{post.author.username} · {post.category.name} ·{' '}
                            {formatRelativeTime(post.createdAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handlePin(post)}
                            className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                              post.isPinned
                                ? 'border-transparent bg-[var(--th-selected-bg)] text-[var(--th-selected-text)]'
                                : 'border-[var(--th-border)] bg-[var(--th-surface-soft)] text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]'
                            }`}
                          >
                            {post.isPinned ? 'Pinned' : 'Pin'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleLock(post)}
                            className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                              post.isLocked
                                ? 'border-transparent bg-[var(--th-selected-bg)] text-[var(--th-selected-text)]'
                                : 'border-[var(--th-border)] bg-[var(--th-surface-soft)] text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]'
                            }`}
                          >
                            {post.isLocked ? 'Locked' : 'Lock'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPostToDelete(post)}
                            className="rounded-lg border border-[var(--th-border)] bg-[var(--th-surface-soft)] p-1.5 text-[var(--th-danger-btn)] hover:bg-[var(--th-danger-bg)]"
                            aria-label="Delete post"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* MEMBERS */}
            {tab === 'members' && (
              <div className="space-y-4">
                {membersError && (
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--th-danger-border)] bg-[var(--th-danger-bg)] px-4 py-3 text-sm text-[var(--th-text-primary)]">
                    <span>{membersError}</span>
                    <button
                      type="button"
                      onClick={() => void loadOverview()}
                      className="rounded-lg border border-[var(--th-border)] bg-[var(--th-surface)] px-3 py-1 text-xs font-medium hover:bg-[var(--th-surface-hover)]"
                    >
                      Retry
                    </button>
                  </div>
                )}

                <form
                  onSubmit={handleCreateMember}
                  className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-5 space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <UserPlus className="h-4 w-4 text-[var(--th-accent)]" />
                    <h2 className="text-sm font-semibold text-[var(--th-text-primary)]">
                      Add Neighbor or Friend Account
                    </h2>
                  </div>
                  <p className="text-xs text-[var(--th-text-secondary)]">
                    Public registration is disabled. Create accounts here and share login credentials directly with trusted neighbors.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <input
                      type="email"
                      required
                      value={newMemberEmail}
                      onChange={(e) => setNewMemberEmail(e.target.value)}
                      placeholder="Email address"
                      className="h-10 rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] px-3.5 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
                    />
                    <input
                      type="text"
                      required
                      value={newMemberDisplayName}
                      onChange={(e) => setNewMemberDisplayName(e.target.value)}
                      placeholder="Display name"
                      maxLength={50}
                      className="h-10 rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] px-3.5 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
                    />
                    <input
                      type="text"
                      required
                      value={newMemberUsername}
                      onChange={(e) => setNewMemberUsername(e.target.value)}
                      placeholder="username"
                      maxLength={28}
                      className="h-10 rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] px-3.5 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
                    />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newMemberPassword}
                      onChange={(e) => setNewMemberPassword(e.target.value)}
                      placeholder="Temp password (8+ chars)"
                      className="h-10 rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] px-3.5 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
                    />
                    <div className="flex gap-2">
                      <select
                        value={newMemberRole}
                        onChange={(e) => setNewMemberRole(e.target.value === 'admin' ? 'admin' : 'member')}
                        className="h-10 flex-1 rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] px-3 text-sm text-[var(--th-text-primary)] focus:border-[var(--th-accent)] focus:outline-none"
                      >
                        <option value="member">Member</option>
                        <option value="admin">Admin</option>
                      </select>
                      <button
                        type="submit"
                        disabled={creatingMember}
                        className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--th-btn-primary-bg)] px-4 text-xs font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)] disabled:opacity-50"
                      >
                        <Plus className="h-4 w-4" />
                        {creatingMember ? 'Adding...' : 'Add'}
                      </button>
                    </div>
                  </div>
                </form>

                <div className="space-y-2.5">
                  {members.map((m) => {
                    const isSelf = m.id === user?.id;
                    return (
                      <div
                        key={m.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-4"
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
                              {m.role === 'admin' && (
                                <span className="rounded-full bg-[var(--th-badge-bg)] border border-[var(--th-border)] px-2 py-0.5 text-[10px] font-semibold text-[var(--th-text-primary)]">
                                  Admin
                                </span>
                              )}
                              {m.status === 'suspended' && (
                                <span className="rounded-full border border-[var(--th-danger-border)] bg-[var(--th-danger-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--th-danger-btn)]">
                                  Suspended
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[var(--th-text-secondary)] truncate">
                              {m.email || 'No email'} · Joined {formatRelativeTime(m.createdAt)}
                            </p>
                          </div>
                        </div>

                        {!isSelf && (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleToggleMemberRole(m)}
                              className="rounded-lg border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-2.5 py-1.5 text-xs text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
                            >
                              {m.role === 'admin' ? 'Make Member' : 'Make Admin'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleMemberStatus(m)}
                              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                                m.status === 'suspended'
                                  ? 'border-[var(--th-border)] bg-[var(--th-btn-primary-bg)] text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)]'
                                  : 'border-[var(--th-danger-border)] bg-[var(--th-surface-soft)] text-[var(--th-danger-btn)] hover:bg-[var(--th-surface-hover)]'
                              }`}
                            >
                              {m.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* POSTS MANAGEMENT */}
            {tab === 'posts' && (
              <div className="overflow-hidden rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)]">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-[var(--th-border)] bg-[var(--th-surface-soft)] text-xs uppercase text-[var(--th-text-secondary)]">
                      <tr>
                        <th className="px-4 py-3">Discussion</th>
                        <th className="px-4 py-3">Category</th>
                        <th className="px-4 py-3">Author</th>
                        <th className="px-4 py-3">Stats</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--th-border)]">
                      {data.posts.map((post) => (
                        <tr key={post.id} className="hover:bg-[var(--th-surface-hover)]">
                          <td className="px-4 py-3 max-w-xs">
                            <Link
                              to={`/post/${post.id}`}
                              className="line-clamp-1 font-medium text-[var(--th-text-primary)] hover:text-[var(--th-accent)]"
                            >
                              {post.title}
                            </Link>
                            <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--th-text-secondary)]">
                              <span>{formatRelativeTime(post.createdAt)}</span>
                              {post.isDemo && (
                                <span className="rounded border border-[var(--th-border)] px-1.5 text-[10px]">
                                  Demo
                                </span>
                              )}
                              {post.isPinned && (
                                <span className="text-[var(--th-accent)] font-semibold">· Pinned</span>
                              )}
                              {post.isLocked && (
                                <span className="text-[var(--th-text-primary)] font-semibold">· Locked</span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-[var(--th-text-secondary)]">{post.category.name}</td>
                          <td className="px-4 py-3 text-xs text-[var(--th-text-primary)]">@{post.author.username}</td>
                          <td className="px-4 py-3 text-xs text-[var(--th-text-secondary)]">
                            {post.score} votes · {post.commentCount} comments
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1.5">
                              <Link
                                to={`/edit/${post.id}`}
                                title="Edit post"
                                className="rounded-lg border border-[var(--th-border)] bg-[var(--th-surface-soft)] p-1.5 text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </Link>
                              <button
                                type="button"
                                onClick={() => void handlePin(post)}
                                title={post.isPinned ? 'Unpin post' : 'Pin post'}
                                className={`rounded-lg border p-1.5 ${
                                  post.isPinned
                                    ? 'border-transparent bg-[var(--th-selected-bg)] text-[var(--th-selected-text)]'
                                    : 'border-[var(--th-border)] bg-[var(--th-surface-soft)] text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]'
                                }`}
                              >
                                <Pin className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleLock(post)}
                                title={post.isLocked ? 'Unlock discussion' : 'Lock discussion'}
                                className={`rounded-lg border p-1.5 ${
                                  post.isLocked
                                    ? 'border-transparent bg-[var(--th-selected-bg)] text-[var(--th-selected-text)]'
                                    : 'border-[var(--th-border)] bg-[var(--th-surface-soft)] text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]'
                                }`}
                              >
                                {post.isLocked ? (
                                  <Unlock className="h-3.5 w-3.5" />
                                ) : (
                                  <Lock className="h-3.5 w-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setPostToDelete(post)}
                                title="Delete post"
                                className="rounded-lg border border-[var(--th-border)] bg-[var(--th-surface-soft)] p-1.5 text-[var(--th-danger-btn)] hover:bg-[var(--th-danger-bg)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* CATEGORIES MANAGEMENT */}
            {tab === 'categories' && (
              <div className="space-y-4">
                <form
                  onSubmit={handleCreateCategory}
                  className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-5 space-y-3"
                >
                  <h2 className="text-sm font-semibold text-[var(--th-text-primary)]">
                    Add Topic Category (Filter within R/ornate)
                  </h2>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder="Category name (e.g. Tool Library)"
                      maxLength={40}
                      className="h-10 rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] px-3.5 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={newCatDesc}
                      onChange={(e) => setNewCatDesc(e.target.value)}
                      placeholder="Short description"
                      maxLength={140}
                      className="h-10 rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] px-3.5 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={creatingCat}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--th-btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)] disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {creatingCat ? 'Adding...' : 'Add Category'}
                  </button>
                </form>

                <div className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] divide-y divide-[var(--th-border)]">
                  {data.categories.map((cat) => (
                    <div key={cat.id} className="p-4">
                      {editingCat?.id === cat.id ? (
                        <form onSubmit={handleSaveCategoryEdit} className="flex flex-wrap gap-2 items-center">
                          <input
                            type="text"
                            value={editCatName}
                            onChange={(e) => setEditCatName(e.target.value)}
                            className="h-9 rounded-lg border border-[var(--th-border)] bg-[var(--th-input-bg)] px-3 text-sm text-[var(--th-text-primary)]"
                          />
                          <input
                            type="text"
                            value={editCatDesc}
                            onChange={(e) => setEditCatDesc(e.target.value)}
                            className="h-9 flex-1 min-w-[200px] rounded-lg border border-[var(--th-border)] bg-[var(--th-input-bg)] px-3 text-sm text-[var(--th-text-primary)]"
                          />
                          <button
                            type="submit"
                            className="rounded-lg bg-[var(--th-btn-primary-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--th-btn-primary-text)]"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCat(null)}
                            className="rounded-lg border border-[var(--th-border)] px-3 py-1.5 text-xs text-[var(--th-text-secondary)]"
                          >
                            Cancel
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-[var(--th-text-primary)]">
                              {cat.name}{' '}
                              <span className="ml-1.5 text-xs font-normal text-[var(--th-text-secondary)]">
                                ({cat.post_count ?? 0} posts)
                              </span>
                            </p>
                            <p className="text-xs text-[var(--th-text-secondary)]">{cat.description}</p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCat(cat);
                                setEditCatName(cat.name);
                                setEditCatDesc(cat.description);
                              }}
                              className="rounded-lg border border-[var(--th-border)] bg-[var(--th-surface-soft)] p-1.5 text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
                              aria-label={`Edit ${cat.name}`}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteCategory(cat.id)}
                              className="rounded-lg border border-[var(--th-border)] bg-[var(--th-surface-soft)] p-1.5 text-[var(--th-danger-btn)] hover:bg-[var(--th-danger-bg)]"
                              aria-label={`Delete ${cat.name}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* REPORTS */}
            {tab === 'reports' && (
              <div className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] divide-y divide-[var(--th-border)]">
                {data.reports.length === 0 ? (
                  <p className="p-8 text-center text-sm text-[var(--th-text-secondary)]">
                    No reports have been submitted.
                  </p>
                ) : (
                  data.reports.map((report) => (
                    <div key={report.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs">
                          <span
                            className={`rounded-full px-2 py-0.5 font-semibold uppercase text-[10px] ${
                              report.status === 'open'
                                ? 'bg-[var(--th-btn-primary-bg)] text-[var(--th-btn-primary-text)]'
                                : report.status === 'resolved'
                                  ? 'bg-[var(--th-selected-bg)] text-[var(--th-selected-text)]'
                                  : 'bg-[var(--th-surface-soft)] text-[var(--th-text-secondary)]'
                            }`}
                          >
                            {report.status}
                          </span>
                          <span className="text-[var(--th-text-secondary)]">
                            {report.targetType} reported by @{report.reporterUsername} ·{' '}
                            {formatRelativeTime(report.createdAt)}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-[var(--th-text-primary)]">
                          Reason: {report.reason}
                        </p>
                        {report.targetPreview && (
                          <p className="line-clamp-1 text-xs text-[var(--th-text-secondary)]">
                            Target: &ldquo;{report.targetPreview}&rdquo;
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {report.postId && (
                          <Link
                            to={`/post/${report.postId}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-2.5 py-1.5 text-xs text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            View
                          </Link>
                        )}
                        {report.status === 'open' && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleReportAction(report.id, 'resolved')}
                              className="inline-flex items-center gap-1 rounded-lg bg-[var(--th-btn-primary-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)]"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Resolve
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleReportAction(report.id, 'dismissed')}
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-2.5 py-1.5 text-xs text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
                            >
                              <X className="h-3.5 w-3.5" />
                              Dismiss
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* ANNOUNCEMENTS */}
            {tab === 'announcements' && (
              <div className="grid gap-4 lg:grid-cols-2">
                <form
                  onSubmit={handlePublishAnnouncement}
                  className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-5 space-y-4"
                >
                  <div className="flex items-center gap-2">
                    <Megaphone className="h-4 w-4 text-[var(--th-accent)]" />
                    <h2 className="text-sm font-semibold text-[var(--th-text-primary)]">
                      Publish Pinned Announcement
                    </h2>
                  </div>
                  <input
                    type="text"
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    placeholder="Announcement title"
                    maxLength={180}
                    className="h-10 w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] px-3.5 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
                  />
                  <textarea
                    rows={5}
                    value={annContent}
                    onChange={(e) => setAnnContent(e.target.value)}
                    placeholder="Write official community announcement..."
                    maxLength={10000}
                    className="w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] p-3.5 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={publishingAnn}
                    className="rounded-full bg-[var(--th-btn-primary-bg)] px-5 py-2 text-xs font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)] disabled:opacity-50"
                  >
                    {publishingAnn ? 'Publishing...' : 'Publish & Pin Announcement'}
                  </button>
                </form>

                <form
                  onSubmit={handleSaveNotice}
                  className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-5 space-y-4"
                >
                  <h2 className="text-sm font-semibold text-[var(--th-text-primary)]">
                    Sidebar Important Notice Banner
                  </h2>
                  <p className="text-xs text-[var(--th-text-secondary)]">
                    Displayed in the right-hand Community Info sidebar across the forum. Leave empty to hide.
                  </p>
                  <textarea
                    rows={5}
                    value={noticeText}
                    onChange={(e) => setNoticeText(e.target.value)}
                    maxLength={500}
                    placeholder="e.g. Water shutoff scheduled Tuesday 2–4 PM..."
                    className="w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] p-3.5 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingNotice}
                    className="rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-5 py-2 text-xs font-semibold text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)] disabled:opacity-50"
                  >
                    {savingNotice ? 'Saving...' : 'Update Sidebar Notice'}
                  </button>
                </form>
              </div>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(postToDelete)}
        title="Delete post?"
        description="This permanently removes the post and all comments inside it."
        confirmLabel="Delete Post"
        loading={deletingPost}
        onConfirm={handleDeletePost}
        onCancel={() => setPostToDelete(null)}
      />
    </>
  );
}
