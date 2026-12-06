import { useEffect, useState, type FormEvent } from 'react';
import { Award, Calendar, Edit3, MessageSquare, FileText, Settings, Shield } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Avatar } from '../components/common/Avatar';
import { AvatarCustomizer } from '../components/common/AvatarCustomizer';
import { PostCard } from '../components/feed/PostCard';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { forumRepository } from '../services/repository';
import type { PublicProfileData } from '../types/forum';
import { formatRelativeTime } from '../utils/time';

const AVATAR_COLORS = ['#8E5E53', '#724C43', '#9C6A5E', '#633F3A', '#B98576', '#7D5248'];

export function ProfilePage() {
  const { username } = useParams<{ username: string }>();
  const { user, setUser } = useAuth();
  const { showToast } = useToast();

  const targetUsername = username || user?.username || '';
  const isOwnProfile = Boolean(user && targetUsername.toLowerCase() === user.username.toLowerCase());

  const [data, setData] = useState<PublicProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<'posts' | 'comments'>('posts');

  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [avatarColor, setAvatarColor] = useState('#8E5E53');
  const [saving, setSaving] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);

  useEffect(() => {
    if (!targetUsername) return;
    let active = true;
    setLoading(true);
    setError('');
    setEditing(false);

    forumRepository
      .getProfile(targetUsername)
      .then((res) => {
        if (!active) return;
        setData(res);
        setDisplayName(res.profile.displayName);
        setBio(res.profile.bio);
        setAvatarColor(res.profile.avatarColor);
      })
      .catch((err) => {
        if (!active) return;
        setError((err as Error).message || 'Could not load profile.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [targetUsername]);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    const trimmedName = displayName.trim();
    if (trimmedName.length < 2) {
      showToast('Display name must be at least 2 characters.', 'error');
      return;
    }

    setSaving(true);
    try {
      const updatedUser = await forumRepository.updateMyProfile({
        displayName: trimmedName,
        bio: bio.trim(),
        avatarColor,
      });
      setUser(updatedUser);
      setData((prev) =>
        prev
          ? {
              ...prev,
              profile: {
                ...prev.profile,
                displayName: updatedUser.display_name,
                bio: updatedUser.bio,
                avatarColor: updatedUser.avatar_color,
              },
            }
          : null
      );
      setEditing(false);
      showToast('Profile updated.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Could not update profile.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleUploadAvatar(dataUrl: string) {
    if (!forumRepository.uploadAvatar) {
      showToast('Profile picture upload is available when connected to Supabase.', 'info');
      return;
    }

    setAvatarUploading(true);
    try {
      const { avatarUrl } = await forumRepository.uploadAvatar(dataUrl);
      if (user) {
        setUser({ ...user, avatar_url: avatarUrl });
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              profile: {
                ...prev.profile,
                avatarUrl,
              },
            }
          : null
      );
      showToast('Profile picture updated.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Could not update profile picture.', 'error');
    } finally {
      setAvatarUploading(false);
    }
  }

  async function handleRemoveAvatar() {
    if (!forumRepository.removeAvatar) return;

    setAvatarUploading(true);
    try {
      await forumRepository.removeAvatar();
      if (user) {
        setUser({ ...user, avatar_url: null });
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              profile: {
                ...prev.profile,
                avatarUrl: null,
              },
            }
          : null
      );
      showToast('Profile picture removed.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Could not remove profile picture.', 'error');
    } finally {
      setAvatarUploading(false);
    }
  }

  return (
      <div className="space-y-4">
        {loading ? (
          <div className="h-56 animate-pulse rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)]" />
        ) : error || !data ? (
          <div className="rounded-2xl border border-[var(--th-danger-border)] bg-[var(--th-danger-bg)] p-6 text-sm text-[var(--th-text-primary)]">
            {error || 'User not found.'}
          </div>
        ) : (
          <>
            {/* Profile Header Card */}
            <section className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-5 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex items-start gap-4">
                  <Avatar
                    name={data.profile.displayName}
                    color={data.profile.avatarColor}
                    imageUrl={data.profile.avatarUrl}
                    size="lg"
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="font-[var(--font-display)] text-xl font-bold text-[var(--th-text-primary)]">
                        {data.profile.displayName}
                      </h1>
                      {data.profile.role === 'admin' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--th-badge-bg)] border border-[var(--th-border)] px-2.5 py-0.5 text-xs font-semibold text-[var(--th-text-primary)]">
                          <Shield className="h-3 w-3 text-[var(--th-accent)]" />
                          Administrator
                        </span>
                      )}
                      {data.profile.isDemo && (
                        <span className="rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-2.5 py-0.5 text-xs text-[var(--th-text-secondary)]">
                          Demo Neighbor
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-[var(--th-text-secondary)]">@{data.profile.username}</p>
                    <p className="mt-2.5 text-sm leading-relaxed text-[var(--th-text-primary)]">
                      {data.profile.bio || 'No bio added yet.'}
                    </p>
                    <div className="mt-3 flex items-center gap-1.5 text-xs text-[var(--th-text-secondary)]">
                      <Calendar className="h-3.5 w-3.5" />
                      <span>
                        Joined{' '}
                        {new Date(data.profile.createdAt).toLocaleDateString(undefined, {
                          month: 'long',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                  </div>
                </div>

                {isOwnProfile && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditing((prev) => !prev)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-4 py-2 text-xs font-semibold text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      {editing ? 'Close Editor' : 'Edit Profile'}
                    </button>
                    <Link
                      to="/settings"
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-4 py-2 text-xs font-semibold text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
                    >
                      <Settings className="h-3.5 w-3.5 text-[var(--th-accent)]" />
                      Account Settings
                    </Link>
                  </div>
                )}
              </div>

              {/* Stats row */}
              <div className="mt-5 grid grid-cols-3 gap-3 border-t border-[var(--th-border)] pt-4">
                <div className="rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)] p-3">
                  <div className="flex items-center gap-1.5 text-xs text-[var(--th-text-secondary)]">
                    <Award className="h-3.5 w-3.5 text-[var(--th-accent)]" />
                    <span>Karma</span>
                  </div>
                  <p className="mt-1 text-lg font-bold text-[var(--th-text-primary)]">{data.profile.karmaScore}</p>
                </div>
                <div className="rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)] p-3">
                  <div className="flex items-center gap-1.5 text-xs text-[var(--th-text-secondary)]">
                    <FileText className="h-3.5 w-3.5 text-[var(--th-accent)]" />
                    <span>Posts</span>
                  </div>
                  <p className="mt-1 text-lg font-bold text-[var(--th-text-primary)]">{data.profile.totalPosts}</p>
                </div>
                <div className="rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)] p-3">
                  <div className="flex items-center gap-1.5 text-xs text-[var(--th-text-secondary)]">
                    <MessageSquare className="h-3.5 w-3.5 text-[var(--th-accent)]" />
                    <span>Comments</span>
                  </div>
                  <p className="mt-1 text-lg font-bold text-[var(--th-text-primary)]">{data.profile.totalComments}</p>
                </div>
              </div>

              {/* Edit Profile Form */}
              {editing && (
                <form
                  onSubmit={handleSaveProfile}
                  className="mt-5 space-y-4 border-t border-[var(--th-border)] pt-5"
                >
                  <div className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface-soft)]/70 p-4">
                    <label className="mb-3 block text-center text-xs font-semibold text-[var(--th-text-secondary)] uppercase">
                      Profile Picture
                    </label>
                    <AvatarCustomizer
                      displayName={displayName || data.profile.displayName}
                      username={data.profile.username}
                      imageUrl={data.profile.avatarUrl}
                      avatarColor={avatarColor}
                      busy={avatarUploading}
                      onCroppedChange={(dataUrl) => void handleUploadAvatar(dataUrl)}
                      onRemove={data.profile.avatarUrl ? () => void handleRemoveAvatar() : undefined}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--th-text-secondary)] uppercase">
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
                  <div>
                    <label className="block text-xs font-semibold text-[var(--th-text-secondary)] uppercase">
                      Bio
                    </label>
                    <textarea
                      rows={3}
                      maxLength={300}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] p-3 text-sm text-[var(--th-text-primary)] focus:border-[var(--th-accent)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--th-text-secondary)] uppercase">
                      Avatar Color
                    </label>
                    <div className="mt-2 flex gap-2">
                      {AVATAR_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setAvatarColor(c)}
                          style={{ backgroundColor: c }}
                          className={`h-7 w-7 rounded-full transition ${
                            avatarColor === c ? 'ring-2 ring-[var(--th-text-primary)] ring-offset-2 ring-offset-[var(--th-surface)]' : ''
                          }`}
                          aria-label={`Select color ${c}`}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="rounded-full border border-[var(--th-border)] px-4 py-2 text-xs font-medium text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="rounded-full bg-[var(--th-btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)] disabled:opacity-50"
                    >
                      {saving ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                </form>
              )}
            </section>

            {/* Activity Tabs */}
            <div className="flex gap-2 rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-2">
              <button
                type="button"
                onClick={() => setActiveTab('posts')}
                className={`rounded-xl px-4 py-1.5 text-sm font-medium transition ${
                  activeTab === 'posts'
                    ? 'bg-[var(--th-selected-bg)] text-[var(--th-selected-text)]'
                    : 'text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]'
                }`}
              >
                Recent Posts ({data.recentPosts.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('comments')}
                className={`rounded-xl px-4 py-1.5 text-sm font-medium transition ${
                  activeTab === 'comments'
                    ? 'bg-[var(--th-selected-bg)] text-[var(--th-selected-text)]'
                    : 'text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]'
                }`}
              >
                Recent Comments ({data.recentComments.length})
              </button>
            </div>

            {activeTab === 'posts' ? (
              data.recentPosts.length === 0 ? (
                <div className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-8 text-center text-sm text-[var(--th-text-secondary)]">
                  No published posts yet.
                </div>
              ) : (
                <div className="space-y-3.5">
                  {data.recentPosts.map((post) => (
                    <PostCard
                      key={post.id}
                      post={post}
                      onPostUpdated={(updated) =>
                        setData((prev) =>
                          prev
                            ? {
                                ...prev,
                                recentPosts: prev.recentPosts.map((p) =>
                                  p.id === updated.id ? updated : p
                                ),
                              }
                            : null
                        )
                      }
                      onPostDeleted={(deletedId) =>
                        setData((prev) =>
                          prev
                            ? {
                                ...prev,
                                recentPosts: prev.recentPosts.filter((p) => p.id !== deletedId),
                              }
                            : null
                        )
                      }
                    />
                  ))}
                </div>
              )
            ) : data.recentComments.length === 0 ? (
              <div className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-8 text-center text-sm text-[var(--th-text-secondary)]">
                No comments yet.
              </div>
            ) : (
              <div className="space-y-3">
                {data.recentComments.map((c) => (
                  <Link
                    key={c.id}
                    to={`/post/${c.postId}`}
                    className="block rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-4 transition hover:border-[var(--th-border-strong)]"
                  >
                    <p className="text-xs text-[var(--th-text-secondary)]">
                      Commented on <strong className="text-[var(--th-accent)]">{c.postTitle}</strong> ·{' '}
                      {formatRelativeTime(c.createdAt)}
                    </p>
                    <p className="mt-1.5 text-sm text-[var(--th-text-primary)]">{c.content}</p>
                  </Link>
                ))}
              </div>
            )}
          </>
        )}
      </div>
  );
}
