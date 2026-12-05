import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { MessageSquarePlus, SearchX, Sparkles } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { getButtonTapProps, getDirectionalFeedVariants } from '../animations';
import { Avatar } from '../components/common/Avatar';
import { EmptyState } from '../components/common/EmptyState';
import { FeedControls } from '../components/feed/FeedControls';
import { PostCard } from '../components/feed/PostCard';
import { useAuth } from '../hooks/useAuth';
import { useForumMeta } from '../hooks/useForumMeta';
import { forumRepository } from '../services/localApiRepository';
import type { FeedSort, Post } from '../types/forum';

const SORT_ORDER: Record<FeedSort, number> = {
  latest: 0,
  popular: 1,
  discussed: 2,
};

export function FeedPage() {
  const { user } = useAuth();
  const { categories, refreshMeta } = useForumMeta();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();

  const sortParam = (searchParams.get('sort') as FeedSort) || 'latest';
  const sort: FeedSort =
    sortParam === 'popular' || sortParam === 'discussed' ? sortParam : 'latest';
  const category = searchParams.get('category') || 'all';
  const searchQuery = searchParams.get('q') || '';

  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [error, setError] = useState('');

  // Track directional transitions for sort tabs & category pills
  const prevSortRef = useRef<FeedSort>(sort);
  const prevCategoryRef = useRef<string>(category);
  const directionRef = useRef<number>(1);
  const requestIdRef = useRef<number>(0);

  const categoryIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    map.set('all', 0);
    categories.forEach((c, idx) => map.set(c.slug, idx + 1));
    return map;
  }, [categories]);

  if (prevSortRef.current !== sort) {
    directionRef.current = SORT_ORDER[sort] >= SORT_ORDER[prevSortRef.current] ? 1 : -1;
    prevSortRef.current = sort;
  } else if (prevCategoryRef.current !== category) {
    const prevIdx = categoryIndexMap.get(prevCategoryRef.current) ?? 0;
    const nextIdx = categoryIndexMap.get(category) ?? 0;
    directionRef.current = nextIdx >= prevIdx ? 1 : -1;
    prevCategoryRef.current = category;
  }

  const loadPosts = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    setError('');

    const skeletonTimer = setTimeout(() => {
      if (reqId === requestIdRef.current) {
        setShowSkeleton(true);
      }
    }, 120);

    try {
      const items = await forumRepository.getPosts({
        sort,
        category,
        q: searchQuery || undefined,
      });
      clearTimeout(skeletonTimer);
      if (reqId !== requestIdRef.current) return;
      setPosts(items);
      setShowSkeleton(false);
    } catch (err) {
      clearTimeout(skeletonTimer);
      if (reqId !== requestIdRef.current) return;
      setError((err as Error).message || 'Failed to load discussions.');
      setShowSkeleton(false);
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [sort, category, searchQuery]);

  useEffect(() => {
    void loadPosts();
  }, [loadPosts]);

  function updateParams(updates: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(updates)) {
      if (!v || v === 'all') {
        next.delete(k);
      } else {
        next.set(k, v);
      }
    }
    setSearchParams(next);
  }

  const activeCategoryObj = categories.find((c) => c.slug === category);
  const feedKey = `${sort}::${category}::${searchQuery}`;
  const feedVariants = useMemo(() => getDirectionalFeedVariants(reducedMotion), [reducedMotion]);
  const tapProps = getButtonTapProps(reducedMotion);

  return (
    <div className="space-y-4">
      {/* Stationary Welcome Header (selectively uses #8E5E53 elevated surface) */}
      <section className="rounded-2xl border border-[var(--th-border-strong)] bg-[var(--th-surface-elevated)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--th-accent)]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>
                {activeCategoryObj ? `Category · ${activeCategoryObj.name}` : 'Central Forum'}
              </span>
            </div>
            <h1 className="mt-1 font-[var(--font-display)] text-lg sm:text-xl font-bold text-[var(--th-text-primary)]">
              {activeCategoryObj ? activeCategoryObj.name : 'Welcome to R/ornate'}
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm text-[var(--th-text-secondary)]">
              {activeCategoryObj?.description ||
                'One shared community feed for neighbors, friends, questions, recommendations, and events.'}
            </p>
          </div>
        </div>
      </section>

      {/* Stationary Quick Create Post Bar */}
      {user && (
        <div className="flex items-center gap-3 rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-3">
          <Avatar
            name={user.display_name}
            color={user.avatar_color}
            imageUrl={user.avatar_url}
            size="sm"
          />
          <motion.button
            type="button"
            onClick={() => navigate('/create')}
            whileTap={reducedMotion ? undefined : { scale: 0.992 }}
            className="flex h-10 flex-1 items-center rounded-full border border-[var(--th-border)] bg-[var(--th-input-bg)] px-4 text-left text-sm text-[var(--th-text-secondary)] transition hover:border-[var(--th-accent)] hover:text-[var(--th-text-primary)]"
          >
            Start a discussion with your neighbors...
          </motion.button>
          <motion.div {...tapProps}>
            <Link
              to="/create"
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--th-btn-primary-bg)] px-3.5 text-xs font-semibold text-[var(--th-btn-primary-text)] transition hover:bg-[var(--th-btn-primary-hover)]"
            >
              <MessageSquarePlus className="h-4 w-4" />
              <span className="hidden sm:inline">New Post</span>
            </Link>
          </motion.div>
        </div>
      )}

      {/* Stationary Sort & Category Controls (animated internal indicators) */}
      <FeedControls
        sort={sort}
        onSortChange={(nextSort) => updateParams({ sort: nextSort === 'latest' ? null : nextSort })}
        categories={categories}
        selectedCategory={category}
        onCategoryChange={(slug) => updateParams({ category: slug === 'all' ? null : slug })}
        searchQuery={searchQuery}
        onClearSearch={() => updateParams({ q: null })}
      />

      {/* Isolated Directional Animated Central Feed Container */}
      <div
        className="relative isolate overflow-x-clip min-h-[240px]"
        style={{ contain: 'layout style' }}
      >
        <AnimatePresence initial={false} custom={directionRef.current}>
          <motion.div
            key={feedKey}
            custom={directionRef.current}
            variants={feedVariants}
            initial="enter"
            animate="center"
            exit="exit"
            className="w-full will-change-transform"
          >
            {loading && showSkeleton ? (
              <div className="space-y-3">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-40 animate-pulse rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)]/70"
                  />
                ))}
              </div>
            ) : loading ? (
              <div className="min-h-[360px]" />
            ) : error ? (
              <div className="rounded-2xl border border-[var(--th-danger-border)] bg-[var(--th-danger-bg)] p-5 text-sm text-[var(--th-text-primary)]">
                <p>{error}</p>
                <motion.button
                  type="button"
                  onClick={() => void loadPosts()}
                  {...tapProps}
                  className="mt-3 rounded-xl bg-[var(--th-btn-primary-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)]"
                >
                  Retry
                </motion.button>
              </div>
            ) : posts.length === 0 ? (
              <EmptyState
                icon={<SearchX className="h-6 w-6" />}
                title={
                  searchQuery || category !== 'all'
                    ? 'No matching discussions'
                    : 'No discussions yet'
                }
                description={
                  searchQuery
                    ? `Nothing matched "${searchQuery}". Try another keyword or clear your filters.`
                    : 'No posts in this category yet. Start the conversation!'
                }
                action={
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {(searchQuery || category !== 'all') && (
                      <motion.button
                        type="button"
                        onClick={() => setSearchParams({})}
                        {...tapProps}
                        className="rounded-full border border-[var(--th-border)] bg-[var(--th-surface)] px-4 py-2 text-xs font-semibold text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
                      >
                        Reset Filters
                      </motion.button>
                    )}
                    <motion.div {...tapProps}>
                      <Link
                        to="/create"
                        className="inline-block rounded-full bg-[var(--th-btn-primary-bg)] px-4 py-2 text-xs font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)]"
                      >
                        Create Post
                      </Link>
                    </motion.div>
                  </div>
                }
              />
            ) : (
              <div className="space-y-3.5">
                <AnimatePresence initial={false}>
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
                </AnimatePresence>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
