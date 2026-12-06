import { useState, type FormEvent } from 'react';
import {
  CornerDownRight,
  Edit3,
  Flag,
  MinusSquare,
  PlusSquare,
  Shield,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { forumRepository } from '../../services/repository';
import type { CommentItem as CommentType, VoteValue } from '../../types/forum';
import { formatFullDate, formatRelativeTime } from '../../utils/time';
import { Avatar } from '../common/Avatar';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { ReportModal } from '../common/ReportModal';
import { VoteControls } from '../feed/VoteControls';

export interface ThreadedComment extends CommentType {
  replies: ThreadedComment[];
}

interface CommentItemProps {
  comment: ThreadedComment;
  depth: number;
  isLocked: boolean;
  onReplyAdded: (newComment: CommentType) => void;
  onCommentUpdated: (updated: CommentType) => void;
  onCommentDeleted: (commentId: string, softDeleted: boolean, replacement?: CommentType) => void;
}

const MAX_NESTING_LEVEL = 3; // depths: 0, 1, 2

export function CommentItem({
  comment,
  depth,
  isLocked,
  onReplyAdded,
  onCommentUpdated,
  onCommentDeleted,
}: CommentItemProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [collapsed, setCollapsed] = useState(false);
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyLoading, setReplyLoading] = useState(false);

  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(comment.content);
  const [editLoading, setEditLoading] = useState(false);

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const canModify =
    !comment.isDeleted && user && (user.id === comment.author.id || user.role === 'admin');
  const canReply = !isLocked && !comment.isDeleted && depth < MAX_NESTING_LEVEL - 1;

  async function handleVote(nextVote: VoteValue) {
    if (comment.isDeleted) return;
    const prev = comment;
    const delta = nextVote - comment.userVote;
    onCommentUpdated({ ...comment, userVote: nextVote, score: comment.score + delta });
    try {
      const result = await forumRepository.voteComment(comment.id, nextVote);
      onCommentUpdated({
        ...comment,
        score: result.score,
        upvotes: result.upvotes,
        downvotes: result.downvotes,
        userVote: result.userVote,
      });
    } catch (err) {
      onCommentUpdated(prev);
      showToast((err as Error).message || 'Could not update vote.', 'error');
    }
  }

  async function handleReplySubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = replyText.trim();
    if (!trimmed) return;
    setReplyLoading(true);
    try {
      const created = await forumRepository.createComment(comment.postId, trimmed, comment.id);
      setReplyText('');
      setReplyOpen(false);
      onReplyAdded(created);
    } catch (err) {
      showToast((err as Error).message || 'Failed to post reply.', 'error');
    } finally {
      setReplyLoading(false);
    }
  }

  async function handleEditSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = editText.trim();
    if (!trimmed) return;
    setEditLoading(true);
    try {
      const updated = await forumRepository.updateComment(comment.id, trimmed);
      setEditing(false);
      onCommentUpdated(updated);
      showToast('Comment updated.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Failed to update comment.', 'error');
    } finally {
      setEditLoading(false);
    }
  }

  async function handleDelete() {
    setDeleteLoading(true);
    try {
      const res = await forumRepository.deleteComment(comment.id);
      setConfirmDeleteOpen(false);
      onCommentDeleted(comment.id, res.softDeleted, res.comment);
      showToast('Comment removed.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Failed to remove comment.', 'error');
    } finally {
      setDeleteLoading(false);
    }
  }

  return (
    <div className={`${depth > 0 ? 'mt-3 border-l-2 border-[var(--th-border)] pl-3 sm:pl-4' : ''}`}>
      <div className="rounded-xl p-2 -mx-2 hover:bg-[var(--th-surface-soft)] transition">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--th-text-secondary)]">
            {comment.author.id === 'deleted-user' ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--th-text-secondary)]">
                <Avatar
                  name={comment.author.displayName}
                  color={comment.author.avatarColor}
                  imageUrl={null}
                  size="xs"
                />
                <span>{comment.author.displayName}</span>
              </span>
            ) : (
              <Link
                to={`/profile/${comment.author.username}`}
                className="inline-flex items-center gap-1.5 font-medium text-[var(--th-text-primary)] hover:text-[var(--th-accent)]"
              >
                <Avatar
                  name={comment.author.displayName}
                  color={comment.author.avatarColor}
                  imageUrl={comment.author.avatarUrl}
                  size="xs"
                />
                <span>{comment.author.displayName}</span>
              </Link>
            )}

            {comment.author.role === 'admin' && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--th-badge-bg)] border border-[var(--th-border)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--th-text-primary)]">
                <Shield className="h-2.5 w-2.5 text-[var(--th-accent)]" />
                Admin
              </span>
            )}

            {comment.isDemo && (
              <span className="rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-1.5 py-0.5 text-[10px] text-[var(--th-text-secondary)]">
                Demo
              </span>
            )}

            <span>·</span>
            <time dateTime={comment.createdAt} title={formatFullDate(comment.createdAt)}>
              {formatRelativeTime(comment.createdAt)}
            </time>
            {comment.updatedAt !== comment.createdAt && !comment.isDeleted && (
              <span className="text-[11px] italic text-[var(--th-text-muted)]">(edited)</span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            className="text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
            title={collapsed ? 'Expand thread' : 'Collapse thread'}
            aria-label={collapsed ? 'Expand thread' : 'Collapse thread'}
          >
            {collapsed ? <PlusSquare className="h-3.5 w-3.5" /> : <MinusSquare className="h-3.5 w-3.5" />}
          </button>
        </div>

        {!collapsed && (
          <>
            {/* Content or Edit Form */}
            {editing ? (
              <form onSubmit={handleEditSubmit} className="mt-2 space-y-2">
                <textarea
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  rows={3}
                  maxLength={3000}
                  className="w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] p-2.5 text-sm text-[var(--th-text-primary)] focus:border-[var(--th-accent)] focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(false);
                      setEditText(comment.content);
                    }}
                    className="rounded-lg border border-[var(--th-border)] px-3 py-1 text-xs text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={editLoading || !editText.trim()}
                    className="rounded-lg bg-[var(--th-btn-primary-bg)] px-3 py-1 text-xs font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)] disabled:opacity-50"
                  >
                    {editLoading ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </form>
            ) : (
              <p
                className={`mt-1.5 whitespace-pre-line text-sm leading-relaxed ${
                  comment.isDeleted ? 'italic text-[var(--th-text-secondary)]' : 'text-[var(--th-text-primary)]'
                }`}
              >
                {comment.content}
              </p>
            )}

            {/* Comment Actions */}
            {!comment.isDeleted && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <VoteControls
                  compact
                  score={comment.score}
                  userVote={comment.userVote}
                  onVote={handleVote}
                />

                {canReply && (
                  <button
                    type="button"
                    onClick={() => setReplyOpen((prev) => !prev)}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]"
                  >
                    <CornerDownRight className="h-3.5 w-3.5" />
                    Reply
                  </button>
                )}

                {canModify && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditText(comment.content);
                        setEditing(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]"
                    >
                      <Edit3 className="h-3 w-3" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteOpen(true)}
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[var(--th-danger-btn)] hover:bg-[var(--th-surface-hover)]"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]"
                >
                  <Flag className="h-3 w-3" />
                  Report
                </button>
              </div>
            )}

            {/* Inline Reply Box */}
            {replyOpen && (
              <form onSubmit={handleReplySubmit} className="mt-3 space-y-2">
                <textarea
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  rows={3}
                  maxLength={3000}
                  placeholder={`Reply to ${comment.author.displayName}...`}
                  className="w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] p-3 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setReplyOpen(false)}
                    className="rounded-lg border border-[var(--th-border)] px-3 py-1.5 text-xs font-medium text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={replyLoading || !replyText.trim()}
                    className="rounded-lg bg-[var(--th-btn-primary-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)] disabled:opacity-50"
                  >
                    {replyLoading ? 'Posting...' : 'Reply'}
                  </button>
                </div>
              </form>
            )}

            {/* Nested Replies */}
            {comment.replies.length > 0 && (
              <div className="mt-2">
                {comment.replies.map((reply) => (
                  <CommentItem
                    key={reply.id}
                    comment={reply}
                    depth={depth + 1}
                    isLocked={isLocked}
                    onReplyAdded={onReplyAdded}
                    onCommentUpdated={onCommentUpdated}
                    onCommentDeleted={onCommentDeleted}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete comment?"
        description="Are you sure you want to remove this comment?"
        confirmLabel="Remove Comment"
        loading={deleteLoading}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />

      <ReportModal
        open={reportOpen}
        targetLabel="comment"
        onClose={() => setReportOpen(false)}
        onSubmit={async (reason) => {
          await forumRepository.reportComment(comment.id, reason);
          showToast('Comment report submitted.', 'success');
        }}
      />
    </div>
  );
}
