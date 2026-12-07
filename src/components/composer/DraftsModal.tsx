import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Edit3, FileText, Send, Trash2, X } from 'lucide-react';
import { backdropVariants, getModalVariants } from '../../animations';
import { useToast } from '../../hooks/useToast';
import { forumRepository } from '../../services/repository';
import type { Post } from '../../types/forum';
import { formatRelativeTime } from '../../utils/time';
import { ConfirmDialog } from '../common/ConfirmDialog';

interface DraftsModalProps {
  open: boolean;
  drafts: Post[];
  loading: boolean;
  onClose: () => void;
  onSelectDraft: (draft: Post) => void;
  onDraftPublished: (publishedId: string) => void;
  onDraftDeleted: (draftId: string) => void;
}

export function DraftsModal({
  open,
  drafts,
  loading,
  onClose,
  onSelectDraft,
  onDraftPublished,
  onDraftDeleted,
}: DraftsModalProps) {
  const { showToast } = useToast();
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [draftToDelete, setDraftToDelete] = useState<Post | null>(null);
  const [deleting, setDeleting] = useState(false);
  const reducedMotion = useReducedMotion();
  const modalVariants = getModalVariants(reducedMotion);

  async function handlePublish(draft: Post) {
    setPublishingId(draft.id);
    try {
      await forumRepository.updatePost(draft.id, {
        title: draft.title,
        content: draft.content,
        contentFormat: draft.contentFormat,
        contentJson: draft.contentJson ?? null,
        categoryId: draft.category.id,
        tags: draft.tags,
        imageUrl: draft.imageUrl,
        linkUrl: draft.linkUrl,
        isDraft: false,
      });
      showToast('Draft published!', 'success');
      onDraftPublished(draft.id);
    } catch (err) {
      showToast((err as Error).message || 'Could not publish draft.', 'error');
    } finally {
      setPublishingId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!draftToDelete) return;
    setDeleting(true);
    try {
      await forumRepository.deletePost(draftToDelete.id);
      onDraftDeleted(draftToDelete.id);
      setDraftToDelete(null);
      showToast('Draft deleted.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Could not delete draft.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <AnimatePresence>
        {open && (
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
              className="flex max-h-[80vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface-elevated)] shadow-xl"
            >
              <div className="flex items-center justify-between border-b border-[var(--th-border)] px-5 py-4">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-[var(--th-accent)]" />
                  <h2 className="text-base font-semibold text-[var(--th-text-primary)]">
                    Saved Drafts ({drafts.length})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg p-1 text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]"
                  aria-label="Close drafts"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-[var(--th-border)]">
                {loading ? (
                  <div className="p-6 space-y-3">
                    <div className="h-16 animate-pulse rounded-xl bg-[var(--th-surface-soft)]" />
                    <div className="h-16 animate-pulse rounded-xl bg-[var(--th-surface-soft)]" />
                  </div>
                ) : drafts.length === 0 ? (
                  <div className="px-6 py-12 text-center">
                    <FileText className="mx-auto h-7 w-7 text-[var(--th-text-muted)]" />
                    <p className="mt-2 text-sm font-medium text-[var(--th-text-primary)]">No saved drafts</p>
                    <p className="mt-1 text-xs text-[var(--th-text-secondary)]">
                      Use &ldquo;Save Draft&rdquo; while writing to keep a post here for later.
                    </p>
                  </div>
                ) : (
                  drafts.map((draft) => (
                    <div
                      key={draft.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 hover:bg-[var(--th-surface-hover)]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-[11px] text-[var(--th-text-secondary)]">
                          <span className="rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-2 py-0.5 text-[var(--th-text-primary)]">
                            {draft.category.name}
                          </span>
                          <span>Updated {formatRelativeTime(draft.updatedAt)}</span>
                        </div>
                        <p className="mt-1 truncate text-sm font-semibold text-[var(--th-text-primary)]">
                          {draft.title}
                        </p>
                        {draft.content && (
                          <p className="mt-0.5 line-clamp-1 text-xs text-[var(--th-text-secondary)]">
                            {draft.content}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectDraft(draft)}
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--th-border)] bg-[var(--th-surface)] px-3 py-1.5 text-xs font-medium text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={publishingId === draft.id}
                          onClick={() => void handlePublish(draft)}
                          className="inline-flex items-center gap-1 rounded-full bg-[var(--th-btn-primary-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)] disabled:opacity-50"
                        >
                          <Send className="h-3 w-3" />
                          {publishingId === draft.id ? '...' : 'Post'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDraftToDelete(draft)}
                          className="rounded-full p-1.5 text-[var(--th-danger-btn)] hover:bg-[var(--th-surface-hover)]"
                          aria-label={`Delete draft ${draft.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={Boolean(draftToDelete)}
        title="Delete draft?"
        description="This permanently removes this saved draft."
        confirmLabel="Delete Draft"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDraftToDelete(null)}
      />
    </>
  );
}
