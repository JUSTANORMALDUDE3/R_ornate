import { useCallback, useEffect, useState } from 'react';
import { Bookmark } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../components/common/EmptyState';
import { PostCard } from '../components/feed/PostCard';
import { useForumMeta } from '../hooks/useForumMeta';
import { forumRepository } from '../services/localApiRepository';
import type { Post } from '../types/forum';

export function SavedPage() {
  const { refreshMeta } = useForumMeta();
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);

  const loadSaved = useCallback(async () => {
    setLoading(true);
    try {
      const items = await forumRepository.getPosts({ filter: 'saved', sort: 'latest' });
      setPosts(items);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSaved();
  }, [loadSaved]);

  return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-5">
          <div className="flex items-center gap-2.5">
            <Bookmark className="h-5 w-5 text-[var(--th-accent)]" />
            <h1 className="font-[var(--font-display)] text-xl font-bold text-[var(--th-text-primary)]">
              Saved Posts
            </h1>
          </div>
          <p className="mt-1 text-sm text-[var(--th-text-secondary)]">
            Discussions you bookmarked for quick reference.
          </p>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-36 animate-pulse rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)]/70"
              />
            ))}
          </div>
        ) : posts.length === 0 ? (
          <EmptyState
            icon={<Bookmark className="h-6 w-6" />}
            title="No saved posts yet"
            description="Bookmark helpful recommendations, notices, or threads from the feed to find them here later."
            action={
              <Link
                to="/"
                className="rounded-full bg-[var(--th-btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)]"
              >
                Browse Discussions
              </Link>
            }
          />
        ) : (
          <div className="space-y-3.5">
            {posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                onPostUpdated={(updated) => {
                  if (!updated.isBookmarked) {
                    setPosts((prev) => prev.filter((p) => p.id !== updated.id));
                  } else {
                    setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
                  }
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
  );
}
