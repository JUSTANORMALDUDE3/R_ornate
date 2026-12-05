import { memo } from 'react';
import { CalendarDays, Flame, MessageSquare, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useForumMeta } from '../../hooks/useForumMeta';
import { formatRelativeTime } from '../../utils/time';

export const RightSidebar = memo(function RightSidebar() {
  const { stats, popularPosts, recentPosts } = useForumMeta();

  const createdDate = stats?.communityCreatedAt
    ? new Date(stats.communityCreatedAt).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : 'Recently';

  return (
    <aside className="hidden xl:block w-80 shrink-0">
      <div className="sticky top-20 space-y-4">
        {/* About R/ornate */}
        <section className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--th-text-primary)]">
            <Sparkles className="h-4 w-4 text-[var(--th-accent)]" />
            <h2>About R/ornate</h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[var(--th-text-secondary)]">
            A private neighborhood &amp; friends forum for everyday questions, announcements, local
            recommendations, events, and helpful conversations in one shared space.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-[var(--th-border)] pt-3.5">
            <div className="rounded-xl bg-[var(--th-surface-soft)] p-2.5 border border-[var(--th-border)]">
              <div className="flex items-center gap-1.5 text-xs text-[var(--th-text-secondary)]">
                <Users className="h-3.5 w-3.5 text-[var(--th-accent)]" />
                <span>Members</span>
              </div>
              <p className="mt-1 text-base font-bold text-[var(--th-text-primary)]">
                {stats?.totalMembers ?? '—'}
              </p>
            </div>
            <div className="rounded-xl bg-[var(--th-surface-soft)] p-2.5 border border-[var(--th-border)]">
              <div className="flex items-center gap-1.5 text-xs text-[var(--th-text-secondary)]">
                <MessageSquare className="h-3.5 w-3.5 text-[var(--th-accent)]" />
                <span>Total Posts</span>
              </div>
              <p className="mt-1 text-base font-bold text-[var(--th-text-primary)]">
                {stats?.totalPosts ?? '—'}
              </p>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-1.5 text-xs text-[var(--th-text-secondary)]">
            <CalendarDays className="h-3.5 w-3.5" />
            <span>Community created {createdDate}</span>
          </div>
        </section>

        {/* Community Information & Important Notices */}
        <section className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--th-text-primary)]">
            <ShieldCheck className="h-4 w-4 text-[var(--th-accent)]" />
            <h2>Community Info</h2>
          </div>

          {stats?.communityNotice && (
            <div className="mt-3 rounded-xl border border-[var(--th-border-strong)] bg-[var(--th-surface-elevated)] p-3">
              <p className="text-[11px] font-semibold tracking-wider text-[var(--th-text-primary)] uppercase">
                Important Notice
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--th-text-secondary)]">
                {stats.communityNotice}
              </p>
            </div>
          )}

          <ul className="mt-3 space-y-2 text-xs text-[var(--th-text-secondary)]">
            <li className="flex gap-2">
              <span className="text-[var(--th-accent)] font-bold">1.</span>
              <span>Be neighborly, respectful, and constructive.</span>
            </li>
            <li className="flex gap-2">
              <span className="text-[var(--th-accent)] font-bold">2.</span>
              <span>Choose the clearest category so neighbors can filter easily.</span>
            </li>
            <li className="flex gap-2">
              <span className="text-[var(--th-accent)] font-bold">3.</span>
              <span>Protect privacy — avoid posting sensitive personal info.</span>
            </li>
          </ul>
          <Link
            to="/info/guidelines"
            className="mt-3 inline-block text-xs font-semibold text-[var(--th-accent)] hover:underline"
          >
            Read full community guidelines →
          </Link>
        </section>

        {/* Popular Discussions */}
        <section className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--th-text-primary)]">
            <Flame className="h-4 w-4 text-[var(--th-accent)]" />
            <h2>Popular Discussions</h2>
          </div>
          <div className="mt-3 space-y-2.5">
            {popularPosts.length === 0 ? (
              <p className="text-xs text-[var(--th-text-secondary)]">No trending threads yet.</p>
            ) : (
              popularPosts.map((post) => (
                <Link
                  key={post.id}
                  to={`/post/${post.id}`}
                  className="block rounded-xl border border-transparent p-2 -mx-2 transition hover:border-[var(--th-border)] hover:bg-[var(--th-surface-hover)]"
                >
                  <p className="line-clamp-2 text-xs font-medium text-[var(--th-text-primary)]">
                    {post.title}
                  </p>
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--th-text-secondary)]">
                    <span className="font-medium text-[var(--th-accent)]">{post.category_name}</span>
                    <span>·</span>
                    <span>{post.score ?? 0} votes</span>
                    <span>·</span>
                    <span>{post.comment_count} comments</span>
                  </div>
                </Link>
              ))
            )}
          </div>
        </section>

        {/* Recent Activity */}
        <section className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-4">
          <h2 className="text-sm font-semibold text-[var(--th-text-primary)]">Recent Activity</h2>
          <div className="mt-3 space-y-2.5">
            {recentPosts.length === 0 ? (
              <p className="text-xs text-[var(--th-text-secondary)]">No recent activity yet.</p>
            ) : (
              recentPosts.map((post) => (
                <Link
                  key={post.id}
                  to={`/post/${post.id}`}
                  className="block rounded-xl border border-transparent p-2 -mx-2 transition hover:border-[var(--th-border)] hover:bg-[var(--th-surface-hover)]"
                >
                  <p className="line-clamp-1 text-xs font-medium text-[var(--th-text-primary)]">
                    {post.title}
                  </p>
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--th-text-secondary)]">
                    <span>{post.category_name}</span>
                    <span>·</span>
                    <span>
                      {post.last_activity_at ? formatRelativeTime(post.last_activity_at) : ''}
                    </span>
                  </div>
                </Link>
              ))
            )}
          </div>
        </section>
      </div>
    </aside>
  );
});
