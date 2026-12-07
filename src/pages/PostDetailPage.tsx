import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Edit3,
  ExternalLink,
  Flag,
  Lock,
  Pin,
  Share2,
  Shield,
  Trash2,
  Unlock,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CommentSection } from '../components/comments/CommentSection';
import { Avatar } from '../components/common/Avatar';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { ReportModal } from '../components/common/ReportModal';
import { RichContent } from '../components/common/RichContent';
import { VoteControls } from '../components/feed/VoteControls';
import { useAuth } from '../hooks/useAuth';
import { useForumMeta } from '../hooks/useForumMeta';
import { useToast } from '../hooks/useToast';
import { forumRepository } from '../services/repository';
import type { CommentItem, Post, VoteValue } from '../types/forum';
import { formatFullDate, formatRelativeTime } from '../utils/time';

export function PostDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { refreshMeta } = useForumMeta();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [post, setPost] = useState<Post | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([forumRepository.getPost(id), forumRepository.getComments(id)])
      .then(([loadedPost, loadedComments]) => {
        if (!active) return;
        setPost(loadedPost);
        setComments(loadedComments);
      })
      .catch((err) => {
        if (!active) return;
        setError((err as Error).message || 'Failed to load discussion.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id]);

  const canModify = post && user && (user.id === post.author.id || user.role === 'admin');
  const isAdmin = user?.role === 'admin';

  async function handleVote(nextVote: VoteValue) {
    if (!post) return;
    const prev = post;
    const delta = nextVote - post.userVote;
    setPost({ ...post, userVote: nextVote, score: post.score + delta });
    try {
      const res = await forumRepository.votePost(post.id, nextVote);
      setPost((current) =>
        current
          ? {
              ...current,
              score: res.score,
              upvotes: res.upvotes,
              downvotes: res.downvotes,
              userVote: res.userVote,
            }
          : null
      );
    } catch (err) {
      setPost(prev);
      showToast((err as Error).message || 'Could not update vote.', 'error');
    }
  }

  async function handleBookmark() {
    if (!post) return;
    try {
      const res = await forumRepository.toggleBookmark(post.id);
      setPost({ ...post, isBookmarked: res.isBookmarked });
      showToast(res.isBookmarked ? 'Saved to bookmarks.' : 'Removed from saved posts.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Could not update bookmark.', 'error');
    }
  }

  async function handleShare() {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Discussion link copied!', 'success');
    } catch {
      showToast(url, 'info');
    }
  }

  async function handleDelete() {
    if (!post) return;
    setDeleting(true);
    try {
      await forumRepository.deletePost(post.id);
      await refreshMeta();
      showToast('Post deleted.', 'success');
      navigate('/');
    } catch (err) {
      showToast((err as Error).message || 'Could not delete post.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  async function handleTogglePin() {
    if (!post) return;
    try {
      const res = await forumRepository.togglePinPost(post.id);
      setPost({ ...post, isPinned: res.isPinned });
      showToast(res.isPinned ? 'Post pinned.' : 'Post unpinned.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Action failed.', 'error');
    }
  }

  async function handleToggleLock() {
    if (!post) return;
    try {
      const res = await forumRepository.toggleLockPost(post.id);
      setPost({ ...post, isLocked: res.isLocked });
      showToast(res.isLocked ? 'Discussion locked.' : 'Discussion unlocked.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Action failed.', 'error');
    }
  }

  return (
    <>
      <div className="space-y-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to R/ornate feed
        </Link>

        {loading ? (
          <div className="space-y-4">
            <div className="h-56 animate-pulse rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)]" />
            <div className="h-48 animate-pulse rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)]" />
          </div>
        ) : error || !post ? (
          <div className="rounded-2xl border border-[var(--th-danger-border)] bg-[var(--th-danger-bg)] p-6 text-sm text-[var(--th-text-primary)]">
            <p>{error || 'Discussion not found.'}</p>
            <Link
              to="/"
              className="mt-4 inline-block rounded-full bg-[var(--th-btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--th-btn-primary-text)]"
            >
              Return Home
            </Link>
          </div>
        ) : (
          <>
            <article className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-5 sm:p-6">
              {/* Meta bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--th-text-secondary)]">
                  <Link
                    to={`/profile/${post.author.username}`}
                    className="inline-flex items-center gap-2 font-medium text-[var(--th-text-primary)] hover:text-[var(--th-accent)]"
                  >
                    <Avatar
                      name={post.author.displayName}
                      color={post.author.avatarColor}
                      imageUrl={post.author.avatarUrl}
                      size="sm"
                    />
                    <div>
                      <span className="block text-sm font-semibold">{post.author.displayName}</span>
                      <span className="text-[11px] text-[var(--th-text-secondary)]">@{post.author.username}</span>
                    </div>
                  </Link>

                  {post.author.role === 'admin' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--th-badge-bg)] border border-[var(--th-border)] px-2 py-0.5 text-[10px] font-semibold text-[var(--th-text-primary)]">
                      <Shield className="h-2.5 w-2.5 text-[var(--th-accent)]" />
                      Admin
                    </span>
                  )}

                  {post.isDemo && (
                    <span className="rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-2 py-0.5 text-[10px] text-[var(--th-text-secondary)]">
                      Demo
                    </span>
                  )}

                  <span>·</span>
                  <time dateTime={post.createdAt} title={formatFullDate(post.createdAt)}>
                    {formatRelativeTime(post.createdAt)}
                  </time>
                  <span>·</span>
                  <Link
                    to={`/?category=${encodeURIComponent(post.category.slug)}`}
                    className="rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--th-text-primary)] hover:border-[var(--th-accent)] hover:text-[var(--th-accent)]"
                  >
                    {post.category.name}
                  </Link>
                </div>

                <div className="flex items-center gap-1.5">
                  {post.isPinned && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--th-badge-bg)] border border-[var(--th-border-strong)] px-2.5 py-0.5 text-xs font-semibold text-[var(--th-text-primary)]">
                      <Pin className="h-3 w-3 text-[var(--th-accent)]" />
                      Pinned
                    </span>
                  )}
                  {post.isLocked && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--th-border)] bg-[var(--th-badge-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--th-text-primary)]">
                      <Lock className="h-3 w-3" />
                      Locked
                    </span>
                  )}
                </div>
              </div>

              <h1 className="mt-4 font-[var(--font-display)] text-xl sm:text-2xl font-bold leading-snug text-[var(--th-text-primary)]">
                {post.title}
              </h1>

              {(post.contentJson?.content?.length || post.content.trim()) && (
                <RichContent
                  content={post.content}
                  contentJson={post.contentJson}
                  className="mt-4 text-sm sm:text-[15px]"
                />
              )}

              {post.linkUrl && (
                <a
                  href={post.linkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 flex items-center gap-2.5 rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-4 py-3 text-sm text-[var(--th-text-primary)] transition hover:border-[var(--th-accent)] hover:text-[var(--th-accent)]"
                >
                  <ExternalLink className="h-4 w-4 shrink-0 text-[var(--th-accent)]" />
                  <span className="truncate">{post.linkUrl}</span>
                </a>
              )}

              {post.imageUrl && (
                <div className="mt-5 overflow-hidden rounded-xl border border-[var(--th-border)] bg-[var(--th-bg)]">
                  <img
                    src={post.imageUrl}
                    alt={post.title}
                    className="max-h-[520px] w-full object-contain"
                  />
                </div>
              )}

              {post.media?.filter((m) => m.mediaKind === 'video').map((video) => (
                <div
                  key={video.id}
                  className="mt-5 overflow-hidden rounded-xl border border-[var(--th-border)] bg-[var(--th-bg)]"
                >
                  <video
                    src={video.url}
                    controls
                    preload="metadata"
                    className="max-h-[520px] w-full"
                  />
                </div>
              ))}

              {post.tags.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {post.tags.map((tag) => (
                    <Link
                      key={tag}
                      to={`/?q=${encodeURIComponent(tag)}`}
                      className="rounded-md bg-[var(--th-surface-soft)] px-2.5 py-1 text-xs text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
                    >
                      #{tag}
                    </Link>
                  ))}
                </div>
              )}

              {/* Bottom action toolbar */}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--th-border)] pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <VoteControls score={post.score} userVote={post.userVote} onVote={handleVote} />

                  <button
                    type="button"
                    onClick={handleBookmark}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition ${
                      post.isBookmarked
                        ? 'border-transparent bg-[var(--th-selected-bg)] text-[var(--th-selected-text)]'
                        : 'border-[var(--th-border)] bg-[var(--th-surface-soft)] text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]'
                    }`}
                  >
                    <Bookmark className={`h-3.5 w-3.5 ${post.isBookmarked ? 'fill-current' : ''}`} />
                    {post.isBookmarked ? 'Saved' : 'Save'}
                  </button>

                  <button
                    type="button"
                    onClick={handleShare}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-3 text-xs font-medium text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    Share
                  </button>

                  <button
                    type="button"
                    onClick={() => setReportOpen(true)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-3 text-xs font-medium text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    Report
                  </button>
                </div>

                {(canModify || isAdmin) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={handleTogglePin}
                          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-3 text-xs font-medium text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
                        >
                          <Pin className="h-3.5 w-3.5" />
                          {post.isPinned ? 'Unpin' : 'Pin'}
                        </button>
                        <button
                          type="button"
                          onClick={handleToggleLock}
                          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-3 text-xs font-medium text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
                        >
                          {post.isLocked ? (
                            <Unlock className="h-3.5 w-3.5" />
                          ) : (
                            <Lock className="h-3.5 w-3.5" />
                          )}
                          {post.isLocked ? 'Unlock' : 'Lock'}
                        </button>
                      </>
                    )}
                    {canModify && (
                      <>
                        <Link
                          to={`/edit/${post.id}`}
                          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-3 text-xs font-medium text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </Link>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteOpen(true)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--th-danger-border)] bg-[var(--th-danger-bg)] px-3 text-xs font-medium text-[var(--th-text-primary)] hover:bg-[var(--th-danger-btn-bg)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </article>

            <CommentSection
              postId={post.id}
              isLocked={post.isLocked}
              comments={comments}
              onCommentsChange={(next) => {
                setComments(next);
                setPost((curr) =>
                  curr
                    ? { ...curr, commentCount: next.filter((c) => !c.isDeleted).length }
                    : null
                );
              }}
            />
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete discussion?"
        description="This permanently removes the post and all comments inside it."
        confirmLabel="Delete Post"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />

      {post && (
        <ReportModal
          open={reportOpen}
          targetLabel="post"
          onClose={() => setReportOpen(false)}
          onSubmit={async (reason) => {
            await forumRepository.reportPost(post.id, reason);
            showToast('Report submitted.', 'success');
          }}
        />
      )}
    </>
  );
}
