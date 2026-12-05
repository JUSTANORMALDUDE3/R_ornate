import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';

export const forumRouter = Router();

forumRouter.use(requireAuth);

forumRouter.get('/meta', (req, res) => {
  const categories = req.db
    .prepare(
      `SELECT
         c.id,
         c.slug,
         c.name,
         c.description,
         c.sort_order,
         c.created_at,
         COUNT(CASE WHEN p.is_draft = 0 THEN p.id END) AS post_count
       FROM categories c
       LEFT JOIN posts p ON p.category_id = c.id
       GROUP BY c.id
       ORDER BY c.sort_order ASC, c.name ASC`
    )
    .all();

  const statsRow = req.db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM profiles WHERE status = 'active') AS total_members,
         (SELECT COUNT(*) FROM profiles WHERE status = 'active' AND is_demo = 0) AS active_accounts,
         (SELECT COUNT(*) FROM posts WHERE is_draft = 0) AS total_posts,
         (SELECT COUNT(*) FROM comments WHERE is_deleted = 0) AS total_comments`
    )
    .get() as {
    total_members: number;
    active_accounts: number;
    total_posts: number;
    total_comments: number;
  };

  const settingsRows = req.db
    .prepare('SELECT key, value FROM forum_settings')
    .all() as Array<{ key: string; value: string }>;
  const settings = Object.fromEntries(settingsRows.map((r) => [r.key, r.value]));

  const popularPosts = req.db
    .prepare(
      `SELECT
         p.id,
         p.title,
         c.name AS category_name,
         c.slug AS category_slug,
         COALESCE((SELECT SUM(v.vote_type) FROM votes v WHERE v.target_type = 'post' AND v.target_id = p.id), 0) AS score,
         (SELECT COUNT(*) FROM comments cm WHERE cm.post_id = p.id AND cm.is_deleted = 0) AS comment_count
       FROM posts p
       JOIN categories c ON c.id = p.category_id
       WHERE p.is_draft = 0
       ORDER BY score DESC, comment_count DESC, p.created_at DESC
       LIMIT 4`
    )
    .all();

  const recentPosts = req.db
    .prepare(
      `SELECT
         p.id,
         p.title,
         c.name AS category_name,
         c.slug AS category_slug,
         COALESCE(
           (SELECT MAX(cm.created_at) FROM comments cm WHERE cm.post_id = p.id AND cm.is_deleted = 0),
           p.created_at
         ) AS last_activity_at,
         (SELECT COUNT(*) FROM comments cm WHERE cm.post_id = p.id AND cm.is_deleted = 0) AS comment_count
       FROM posts p
       JOIN categories c ON c.id = p.category_id
       WHERE p.is_draft = 0
       ORDER BY last_activity_at DESC
       LIMIT 4`
    )
    .all();

  res.json({
    categories,
    stats: {
      totalMembers: statsRow.total_members,
      activeAccounts: statsRow.active_accounts,
      totalPosts: statsRow.total_posts,
      totalComments: statsRow.total_comments,
      communityCreatedAt: settings.community_created_at || new Date().toISOString(),
      communityNotice: settings.community_notice || '',
    },
    popularPosts,
    recentPosts,
  });
});
