import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Bookmark,
  Edit3,
  ExternalLink,
  Flag,
  Lock,
  MessageSquare,
  MoreHorizontal,
  Pin,
  Share2,
  Shield,
  Trash2,
  Unlock,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { forumRepository } from '../../services/repository';
import type { Post, VoteValue } from '../../types/forum';
import { formatFullDate, formatRelativeTime } from '../../utils/time';
import { getButtonTapProps, getDropdownVariants } from '../../animations';
import { Avatar } from '../common/Avatar';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { ReportModal } from '../common/ReportModal';
import { RichContent } from '../common/RichContent';
import { VoteControls } from './VoteControls';

interface PostCardProps {
  post: Post;
  onPostUpdated: (updated: Post) => void;
  onPostDeleted: (postId: string) => void;
}

export function PostCard({ post, onPostUpdated, onPostDeleted }: PostCardProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const tapProps = getButtonTapProps(reducedMotion);
  const dropdownVariants = getDropdownVariants(reducedMotion);

  const canModify = user && (user.id === post.author.id || user.role === 'admin');
  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  async function handleVote(nextVote: VoteValue) {
    const previous = post;
    const delta = nextVote - post.userVote;
    onPostUpdated({
      ...post,
      userVote: nextVote,
      score: post.score + delta,
    });

    try {
      const result = await forumRepository.votePost(post.id, nextVote);
      onPostUpdated({
        ...post,
        score: result.score,
        upvotes: result.upvotes,
        downvotes: result.downvotes,
        userVote: result.userVote,
      });
    } catch (err) {
      onPostUpdated(previous);
      showToast((err as Error).message || 'Failed to update vote.', 'error');
    }
  }

  async function handleBookmark() {
    const previous = post.isBookmarked;
    onPostUpdated({ ...post, isBookmarked: !previous });
    try {
      const result = await forumRepository.toggleBookmark(post.id);
      onPostUpdated({ ...post, isBookmarked: result.isBookmarked });
      showToast(
        result.isBookmarked ? 'Saved to your bookmarks.' : 'Removed from saved posts.',
        'success'
      );
    } catch (err) {
      onPostUpdated({ ...post, isBookmarked: previous });
      showToast((err as Error).message || 'Could not update bookmark.', 'error');
    }
  }

  async function handleShare() {
    const url = `${window.location.origin}/post/${post.id}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Discussion link copied to clipboard.', 'success');
    } catch {
      showToast(url, 'info');
    }
  }

  async function handleTogglePin() {
    setMenuOpen(false);
    try {
      const res = await forumRepository.togglePinPost(post.id);
      onPostUpdated({ ...post, isPinned: res.isPinned });
      showToast(res.isPinned ? 'Post pinned to feed.' : 'Post unpinned.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Action failed.', 'error');
    }
  }

  async function handleToggleLock() {
    setMenuOpen(false);
    try {
      const res = await forumRepository.toggleLockPost(post.id);
      onPostUpdated({ ...post, isLocked: res.isLocked });
      showToast(res.isLocked ? 'Discussion locked.' : 'Discussion unlocked.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Action failed.', 'error');
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await forumRepository.deletePost(post.id);
      setConfirmDeleteOpen(false);
      onPostDeleted(post.id);
      showToast('Post deleted.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Failed to delete post.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <motion.article
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.985 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="group rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-4 sm:p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--th-border-strong)] hover:bg-[var(--th-surface-elevated)]"
    >
      {/* Header row: Author, timestamp, category, badges */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--th-text-secondary)]">
          <Link
            to={`/profile/${post.author.username}`}
            className="inline-flex items-center gap-2 font-medium text-[var(--th-text-primary)] hover:text-[var(--th-accent)] transition"
          >
            <Avatar
              name={post.author.displayName}
              color={post.author.avatarColor}
              imageUrl={post.author.avatarUrl}
              size="xs"
            />
            <span>{post.author.displayName}</span>
            <span className="text-[var(--th-text-secondary)] font-normal">@{post.author.username}</span>
          </Link>

          {post.author.role === 'admin' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--th-badge-bg)] border border-[var(--th-border)] px-2 py-0.5 text-[10px] font-semibold text-[var(--th-text-primary)]">
              <Shield className="h-2.5 w-2.5 text-[var(--th-accent)]" />
              Admin
            </span>
          )}

          {post.isDemo && (
            <span
              title="Demonstration sample content"
              className="rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--th-text-secondary)]"
            >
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
            className="rounded-full bg-[var(--th-surface-soft)] border border-[var(--th-border)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--th-text-primary)] hover:border-[var(--th-accent)] hover:text-[var(--th-accent)] transition"
          >
            {post.category.name}
          </Link>
        </div>

        {/* Status pills + More menu */}
        <div className="flex items-center gap-1.5 shrink-0">
          {post.isPinned && (
            <span
              title="Pinned discussion"
              className="inline-flex items-center gap-1 rounded-full bg-[var(--th-badge-bg)] border border-[var(--th-border-strong)] px-2 py-0.5 text-[10px] font-semibold text-[var(--th-text-primary)]"
            >
              <Pin className="h-3 w-3 text-[var(--th-accent)]" />
              Pinned
            </span>
          )}
          {post.isLocked && (
            <span
              title="Locked discussion"
              className="inline-flex items-center gap-1 rounded-full bg-[var(--th-badge-bg)] border border-[var(--th-border)] px-2 py-0.5 text-[10px] font-semibold text-[var(--th-text-primary)]"
            >
              <Lock className="h-3 w-3" />
              Locked
            </span>
          )}

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="rounded-lg p-1.5 text-[var(--th-text-secondary)] transition hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]"
              aria-label="More options"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>

            <AnimatePresence>
              {menuOpen && (
                <motion.div
                  variants={dropdownVariants}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  className="absolute right-0 mt-1 w-44 origin-top-right overflow-hidden rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-elevated)] py-1 shadow-lg z-30"
                >
                  {canModify && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        navigate(`/edit/${post.id}`);
                      }}
                      className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
                    >
                      <Edit3 className="h-3.5 w-3.5 text-[var(--th-text-secondary)]" />
                      Edit Post
                    </button>
                  )}

                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={handleTogglePin}
                        className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
                      >
                        <Pin className="h-3.5 w-3.5 text-[var(--th-text-secondary)]" />
                        {post.isPinned ? 'Unpin Post' : 'Pin Post'}
                      </button>
                      <button
                        type="button"
                        onClick={handleToggleLock}
                        className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
                      >
                        {post.isLocked ? (
                          <Unlock className="h-3.5 w-3.5 text-[var(--th-text-secondary)]" />
                        ) : (
                          <Lock className="h-3.5 w-3.5 text-[var(--th-text-secondary)]" />
                        )}
                        {post.isLocked ? 'Unlock Discussion' : 'Lock Discussion'}
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setReportOpen(true);
                    }}
                    className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
                  >
                    <Flag className="h-3.5 w-3.5 text-[var(--th-text-secondary)]" />
                    Report Post
                  </button>

                  {canModify && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setConfirmDeleteOpen(true);
                      }}
                      className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs font-medium text-[var(--th-danger-btn)] hover:bg-[var(--th-surface-hover)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete Post
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Title & Rich Preview */}
      <Link to={`/post/${post.id}`} className="mt-2.5 block group/link">
        <h3 className="text-base sm:text-lg font-semibold leading-snug text-[var(--th-text-primary)] group-hover/link:text-[var(--th-accent)] transition">
          {post.title}
        </h3>
      </Link>

      {(post.contentJson?.content?.length || post.content.trim()) && (
        <div
          onClick={() => navigate(`/post/${post.id}`)}
          className="mt-2 cursor-pointer text-sm text-[var(--th-text-secondary)]"
        >
          <RichContent
            content={post.content}
            contentJson={post.contentJson}
            compact
            className="text-sm text-[var(--th-text-secondary)]"
          />
        </div>
      )}

      {/* Optional External Link */}
      {post.linkUrl && (
        <a
          href={post.linkUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-3 py-2 text-xs text-[var(--th-text-primary)] transition hover:border-[var(--th-accent)] hover:text-[var(--th-accent)]"
        >
          <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[var(--th-accent)]" />
          <span className="truncate">{post.linkUrl}</span>
        </a>
      )}

      {/* Optional Image Attachment */}
      {post.imageUrl && (
        <Link
          to={`/post/${post.id}`}
          className="mt-3 block overflow-hidden rounded-xl border border-[var(--th-border)] bg-[var(--th-bg)]"
        >
          <img
            src={post.imageUrl}
            alt={post.title}
            className="max-h-80 w-full object-cover transition duration-300 group-hover:scale-[1.01]"
          />
        </Link>
      )}

      {/* Optional Video Attachment */}
      {post.media?.filter((m) => m.mediaKind === 'video').map((video) => (
        <div
          key={video.id}
          className="mt-3 overflow-hidden rounded-xl border border-[var(--th-border)] bg-[var(--th-bg)]"
        >
          <video
            src={video.url}
            controls
            preload="metadata"
            className="max-h-80 w-full"
          />
        </div>
      ))}

      {/* Tags */}
      {post.tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {post.tags.map((tag) => (
            <Link
              key={tag}
              to={`/?q=${encodeURIComponent(tag)}`}
              className="rounded-md bg-[var(--th-surface-soft)] px-2 py-0.5 text-[11px] text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
            >
              #{tag}
            </Link>
          ))}
        </div>
      )}

      {/* Action Bar */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <VoteControls score={post.score} userVote={post.userVote} onVote={handleVote} />

        <Link
          to={`/post/${post.id}#comments`}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-3 text-xs font-medium text-[var(--th-text-secondary)] transition hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]"
        >
          <MessageSquare className="h-3.5 w-3.5" />
          <span>{post.commentCount}</span>
          <span className="hidden sm:inline">
            {post.commentCount === 1 ? 'Comment' : 'Comments'}
          </span>
        </Link>

        <motion.button
          type="button"
          onClick={handleShare}
          {...tapProps}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-3 text-xs font-medium text-[var(--th-text-secondary)] transition hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]"
        >
          <Share2 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Share</span>
        </motion.button>

        <motion.button
          type="button"
          onClick={handleBookmark}
          aria-pressed={post.isBookmarked}
          {...tapProps}
          className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition ${
            post.isBookmarked
              ? 'border-transparent bg-[var(--th-selected-bg)] text-[var(--th-selected-text)]'
              : 'border-[var(--th-border)] bg-[var(--th-surface-soft)] text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]'
          }`}
        >
          <Bookmark className={`h-3.5 w-3.5 ${post.isBookmarked ? 'fill-current' : ''}`} />
          <span className="hidden sm:inline">{post.isBookmarked ? 'Saved' : 'Save'}</span>
        </motion.button>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete post?"
        description="This will permanently delete the discussion and all its comments. This action cannot be undone."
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
            showToast('Report submitted for administrator review.', 'success');
          }}
        />
      )}
    </motion.article>
  );
}
