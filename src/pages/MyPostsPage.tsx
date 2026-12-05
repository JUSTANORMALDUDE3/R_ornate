import { useCallback, useEffect, useState } from 'react';
import { Edit3, FileText, Plus, Trash2 } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { EmptyState } from '../components/common/EmptyState';
import { PostCard } from '../components/feed/PostCard';
import { useForumMeta } from '../hooks/useForumMeta';
import { useToast } from '../hooks/useToast';
import { forumRepository } from '../services/localApiRepository';
import type { Post } from '../types/forum';
import { formatRelativeTime } from '../utils/time';

export function MyPostsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'drafts' ? 'drafts' : 'published';

  const { refreshMeta } = useForumMeta();
  const { showToast } = useToast();

  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [draftToDelete, setDraftToDelete] = useState<Post | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadPosts = useCallback(async () => {
    setLoading(true);
    try {
      const items = await forumRepository.getPosts({
        filter: activeTab === 'drafts' ? 'drafts' : 'mine',
        sort: 'latest',
      });
      setPosts(items);
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    void loadPosts();
  }, [loadPosts]);

  async function handleDeleteDraft() {
    if (!draftToDelete) return;
    setDeleting(true);
    try {
      await forumRepository.deletePost(draftToDelete.id);
      setPosts((prev) => prev.filter((p) => p.id !== draftToDelete.id));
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
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-5">
          <div>
            <div className="flex items-center gap-2.5">
              <FileText className="h-5 w-5 text-[var(--th-accent)]" />
              <h1 className="font-[var(--font-display)] text-xl font-bold text-[var(--th-text-primary)]">
                My Posts &amp; Drafts
              </h1>
            </div>
            <p className="mt-1 text-sm text-[var(--th-text-secondary)]">
              Manage discussions you published or drafts saved for later.
            </p>
          </div>
          <Link
            to="/create"
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--th-btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)]"
          >
            <Plus className="h-4 w-4" />
            New Post
          </Link>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-2">
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className={`rounded-xl px-4 py-1.5 text-sm font-medium transition ${
              activeTab === 'published'
                ? 'bg-[var(--th-selected-bg)] text-[var(--th-selected-text)]'
                : 'text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]'
            }`}
          >
            Published
          </button>
          <button
            type="button"
            onClick={() => setSearchParams({ tab: 'drafts' })}
            className={`rounded-xl px-4 py-1.5 text-sm font-medium transition ${
              activeTab === 'drafts'
                ? 'bg-[var(--th-selected-bg)] text-[var(--th-selected-text)]'
                : 'text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]'
            }`}
          >
            Drafts
          </button>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-32 animate-pulse rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)]/70"
              />
            ))}
          </div>
        ) : posts.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-6 w-6" />}
            title={activeTab === 'drafts' ? 'No saved drafts' : 'You have not published any posts yet'}
            description={
              activeTab === 'drafts'
                ? 'When you save a draft while writing a post, it appears here so you can finish it later.'
                : 'Start a conversation with your neighbors anytime.'
            }
            action={
              <Link
                to="/create"
                className="rounded-full bg-[var(--th-btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)]"
              >
                Create Post
              </Link>
            }
          />
        ) : activeTab === 'drafts' ? (
          <div className="space-y-3">
            {posts.map((draft) => (
              <div
                key={draft.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-[var(--th-text-secondary)]">
                    <span className="rounded-full border border-[var(--th-border)] bg-[var(--th-badge-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--th-text-primary)]">
                      Draft
                    </span>
                    <span>{draft.category.name}</span>
                    <span>·</span>
                    <span>Updated {formatRelativeTime(draft.updatedAt)}</span>
                  </div>
                  <h3 className="mt-1.5 truncate text-base font-semibold text-[var(--th-text-primary)]">
                    {draft.title}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-sm text-[var(--th-text-secondary)]">{draft.content}</p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Link
                    to={`/edit/${draft.id}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--th-btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Continue Editing
                  </Link>
                  <button
                    type="button"
                    onClick={() => setDraftToDelete(draft)}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-3 py-2 text-xs font-medium text-[var(--th-danger-btn)] hover:bg-[var(--th-surface-hover)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-3.5">
            {posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                onPostUpdated={(updated) => {
                  setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
                }}
                onPostDeleted={(deletedId) => {
                  setPosts((prev) => prev.filter((p) => p.id !== deletedId));
                  void refreshMeta();
                }}
              />
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(draftToDelete)}
        title="Delete draft?"
        description="This permanently discards this saved draft."
        confirmLabel="Delete Draft"
        loading={deleting}
        onConfirm={handleDeleteDraft}
        onCancel={() => setDraftToDelete(null)}
      />
    </>
  );
}
