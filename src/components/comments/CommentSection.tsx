import { useMemo, useState, type FormEvent } from 'react';
import { Lock, MessageSquare } from 'lucide-react';
import { useToast } from '../../hooks/useToast';
import { forumRepository } from '../../services/localApiRepository';
import type { CommentItem as CommentType } from '../../types/forum';
import { CommentItem, type ThreadedComment } from './CommentItem';

interface CommentSectionProps {
  postId: string;
  isLocked: boolean;
  comments: CommentType[];
  onCommentsChange: (nextComments: CommentType[]) => void;
}

function buildCommentTree(flat: CommentType[]): ThreadedComment[] {
  const map = new Map<string, ThreadedComment>();
  const roots: ThreadedComment[] = [];

  for (const item of flat) {
    map.set(item.id, { ...item, replies: [] });
  }

  for (const item of flat) {
    const node = map.get(item.id)!;
    if (item.parentCommentId && map.has(item.parentCommentId)) {
      map.get(item.parentCommentId)!.replies.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
}

export function CommentSection({
  postId,
  isLocked,
  comments,
  onCommentsChange,
}: CommentSectionProps) {
  const { showToast } = useToast();
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const tree = useMemo(() => buildCommentTree(comments), [comments]);
  const activeCommentCount = useMemo(
    () => comments.filter((c) => !c.isDeleted).length,
    [comments]
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed) return;

    setSubmitting(true);
    try {
      const created = await forumRepository.createComment(postId, trimmed, null);
      setContent('');
      onCommentsChange([...comments, created]);
      showToast('Comment posted.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Failed to post comment.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  function handleReplyAdded(created: CommentType) {
    onCommentsChange([...comments, created]);
  }

  function handleCommentUpdated(updated: CommentType) {
    onCommentsChange(comments.map((c) => (c.id === updated.id ? updated : c)));
  }

  function handleCommentDeleted(
    commentId: string,
    softDeleted: boolean,
    replacement?: CommentType
  ) {
    if (softDeleted && replacement) {
      onCommentsChange(comments.map((c) => (c.id === commentId ? replacement : c)));
    } else {
      onCommentsChange(comments.filter((c) => c.id !== commentId));
    }
  }

  return (
    <section
      id="comments"
      className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-4 sm:p-6"
    >
      <div className="flex items-center justify-between border-b border-[var(--th-border)] pb-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-[var(--th-accent)]" />
          <h2 className="text-base font-semibold text-[var(--th-text-primary)]">
            Discussion ({activeCommentCount})
          </h2>
        </div>
        <span className="text-xs text-[var(--th-text-secondary)]">Threaded replies up to 3 levels</span>
      </div>

      {/* New top-level comment composer */}
      {isLocked ? (
        <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-4 py-3 text-xs text-[var(--th-text-primary)]">
          <Lock className="h-4 w-4 shrink-0 text-[var(--th-accent)]" />
          <span>This discussion has been locked by an administrator. New replies are disabled.</span>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 space-y-2.5">
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={3}
            maxLength={3000}
            placeholder="Add a comment to this discussion..."
            className="w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] p-3.5 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
          />
          <div className="flex items-center justify-between">
            <span className="text-xs text-[var(--th-text-secondary)]">{content.length}/3000</span>
            <button
              type="submit"
              disabled={submitting || !content.trim()}
              className="rounded-full bg-[var(--th-btn-primary-bg)] px-4 py-2 text-xs sm:text-sm font-semibold text-[var(--th-btn-primary-text)] transition hover:bg-[var(--th-btn-primary-hover)] disabled:opacity-50"
            >
              {submitting ? 'Posting...' : 'Comment'}
            </button>
          </div>
        </form>
      )}

      {/* Comments list */}
      <div className="mt-6 space-y-4">
        {tree.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--th-text-secondary)]">
            No comments yet. Be the first neighbor to share a thought!
          </p>
        ) : (
          tree.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              depth={0}
              isLocked={isLocked}
              onReplyAdded={handleReplyAdded}
              onCommentUpdated={handleCommentUpdated}
              onCommentDeleted={handleCommentDeleted}
            />
          ))
        )}
      </div>
    </section>
  );
}
