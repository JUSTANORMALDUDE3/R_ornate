import { memo } from 'react';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { Clock, Flame, MessageSquareText, X } from 'lucide-react';
import { JELLY_SPRING, REDUCED_FADE_TRANSITION, getButtonTapProps } from '../../animations';
import type { Category, FeedSort } from '../../types/forum';

interface FeedControlsProps {
  sort: FeedSort;
  onSortChange: (sort: FeedSort) => void;
  categories: Category[];
  selectedCategory: string;
  onCategoryChange: (slug: string) => void;
  searchQuery: string;
  onClearSearch: () => void;
}

export const FeedControls = memo(function FeedControls({
  sort,
  onSortChange,
  categories,
  selectedCategory,
  onCategoryChange,
  searchQuery,
  onClearSearch,
}: FeedControlsProps) {
  const reducedMotion = useReducedMotion();
  const tapProps = getButtonTapProps(reducedMotion);
  const pillTransition = reducedMotion ? REDUCED_FADE_TRANSITION : JELLY_SPRING;

  const sortButtons: Array<{ id: FeedSort; label: string; icon: typeof Clock }> = [
    { id: 'latest', label: 'Latest', icon: Clock },
    { id: 'popular', label: 'Popular', icon: Flame },
    { id: 'discussed', label: 'Most Discussed', icon: MessageSquareText },
  ];

  return (
    <div className="space-y-3">
      {/* Sort tabs + active filter summary */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] px-3 py-2.5">
        <LayoutGroup id="feed-sort-tabs">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Sort discussions">
            {sortButtons.map(({ id, label, icon: Icon }) => {
              const active = sort === id;
              return (
                <motion.button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSortChange(id)}
                  whileTap={reducedMotion ? undefined : { scale: 0.965 }}
                  className={`relative inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors ${active
                    ? 'text-[var(--th-selected-text)]'
                    : 'text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]'
                    }`}
                >
                  {active && (
                    <motion.span
                      layoutId="feed-sort-pill"
                      transition={pillTransition}
                      className="absolute inset-0 rounded-xl bg-[var(--th-selected-bg)]"
                      aria-hidden="true"
                    />
                  )}
                  <motion.span
                    animate={reducedMotion ? undefined : { scale: active ? 1.02 : 1 }}
                    transition={pillTransition}
                    className="relative z-10 inline-flex items-center gap-1.5"
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </motion.span>
                </motion.button>
              );
            })}
          </div>
        </LayoutGroup>

        {searchQuery && (
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--th-border-strong)] bg-[var(--th-surface-elevated)] px-3 py-1 text-xs text-[var(--th-text-primary)]">
            <span>
              Search: <strong className="text-[var(--th-text-secondary)]">&ldquo;{searchQuery}&rdquo;</strong>
            </span>
            <motion.button
              type="button"
              onClick={onClearSearch}
              {...tapProps}
              className="rounded-full p-0.5 text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
              aria-label="Clear search filter"
            >
              <X className="h-3.5 w-3.5" />
            </motion.button>
          </div>
        )}
      </div>

      {/* Category filter strip */}
      <LayoutGroup id="feed-category-pills">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <motion.button
            type="button"
            onClick={() => onCategoryChange('all')}
            whileTap={reducedMotion ? undefined : { scale: 0.965 }}
            className={`relative shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${selectedCategory === 'all'
              ? 'border-transparent text-[var(--th-selected-text)]'
              : 'border-[var(--th-border)] bg-transparent text-[var(--th-text-secondary)] hover:border-[var(--th-border-strong)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]'
              }`}
          >
            {selectedCategory === 'all' && (
              <motion.span
                layoutId="feed-category-pill"
                transition={pillTransition}
                className="absolute inset-0 rounded-full bg-[var(--th-selected-bg)]"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10">All Topics</span>
          </motion.button>

          {categories.map((cat) => {
            const active = selectedCategory === cat.slug;
            return (
              <motion.button
                key={cat.id}
                type="button"
                onClick={() => onCategoryChange(cat.slug)}
                whileTap={reducedMotion ? undefined : { scale: 0.965 }}
                className={`relative shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${active
                  ? 'border-transparent text-[var(--th-selected-text)]'
                  : 'border-[var(--th-border)] bg-transparent text-[var(--th-text-secondary)] hover:border-[var(--th-border-strong)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]'
                  }`}
              >
                {active && (
                  <motion.span
                    layoutId="feed-category-pill"
                    transition={pillTransition}
                    className="absolute inset-0 rounded-full bg-[var(--th-selected-bg)]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{cat.name}</span>
              </motion.button>
            );
          })}
        </div>
      </LayoutGroup>
    </div>
  );
});
