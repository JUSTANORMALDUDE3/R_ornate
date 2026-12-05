import { Router } from 'express';
import { queryPosts } from '../db/queries.js';
import { requireAuth } from '../middleware/auth.js';

export const profilesRouter = Router();

profilesRouter.use(requireAuth);

profilesRouter.patch('/me', (req, res) => {
  const displayName =
    typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
  const bio = typeof req.body?.bio === 'string' ? req.body.bio.trim() : '';
  const avatarColor =
    typeof req.body?.avatarColor === 'string' ? req.body.avatarColor.trim() : '#FF6B35';

  if (displayName.length < 2 || displayName.length > 50) {
    res.status(400).json({ error: 'Display name must be between 2 and 50 characters.' });
    return;
  }
  if (bio.length > 300) {
    res.status(400).json({ error: 'Bio must be 300 characters or fewer.' });
    return;
  }
  if (!/^#[0-9A-Fa-f]{6}$/.test(avatarColor)) {
    res.status(400).json({ error: 'Avatar color must be a valid hex color.' });
    return;
  }

  req.db
    .prepare('UPDATE profiles SET display_name = ?, bio = ?, avatar_color = ? WHERE id = ?')
    .run(displayName, bio, avatarColor, req.user!.id);

  const updated = req.db
    .prepare(
      `SELECT id, username, display_name, avatar_url, avatar_color, bio, role, status, created_at
       FROM profiles WHERE id = ?`
    )
    .get(req.user!.id);

  res.json({ user: updated });
});

profilesRouter.get('/:username', (req, res) => {
  const profile = req.db
    .prepare(
      `SELECT id, username, display_name, avatar_url, avatar_color, bio, role, status, is_demo, created_at
       FROM profiles WHERE username = ?`
    )
    .get(req.params.username) as
    | {
        id: string;
        username: string;
        display_name: string;
        avatar_url: string | null;
        avatar_color: string;
        bio: string;
        role: 'admin' | 'member';
        status: 'active' | 'suspended';
        is_demo: number;
        created_at: string;
      }
    | undefined;

  if (!profile) {
    res.status(404).json({ error: 'User profile not found.' });
    return;
  }

  const stats = req.db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM posts WHERE author_id = ? AND is_draft = 0) AS total_posts,
         (SELECT COUNT(*) FROM comments WHERE author_id = ? AND is_deleted = 0) AS total_comments,
         (
           COALESCE((
             SELECT SUM(v.vote_type)
             FROM votes v
             JOIN posts p ON v.target_type = 'post' AND v.target_id = p.id
             WHERE p.author_id = ? AND p.is_draft = 0
           ), 0)
           +
           COALESCE((
             SELECT SUM(v.vote_type)
             FROM votes v
             JOIN comments c ON v.target_type = 'comment' AND v.target_id = c.id
             WHERE c.author_id = ? AND c.is_deleted = 0
           ), 0)
         ) AS karma_score`
    )
    .get(profile.id, profile.id, profile.id, profile.id) as {
    total_posts: number;
    total_comments: number;
    karma_score: number;
  };

  const recentPosts = queryPosts(req.db, req.user!.id, {
    authorId: profile.id,
    sort: 'latest_unpinned',
  }).slice(0, 10);

  const recentComments = req.db
    .prepare(
      `SELECT
         cm.id,
         cm.post_id AS postId,
         p.title AS postTitle,
         cm.content,
         cm.created_at AS createdAt
       FROM comments cm
       JOIN posts p ON p.id = cm.post_id
       WHERE cm.author_id = ? AND cm.is_deleted = 0 AND p.is_draft = 0
       ORDER BY cm.created_at DESC
       LIMIT 10`
    )
    .all(profile.id);

  res.json({
    profile: {
      id: profile.id,
      username: profile.username,
      displayName: profile.display_name,
      avatarUrl: profile.avatar_url,
      avatarColor: profile.avatar_color,
      bio: profile.bio,
      role: profile.role,
      isDemo: Boolean(profile.is_demo),
      createdAt: profile.created_at,
      totalPosts: stats.total_posts,
      totalComments: stats.total_comments,
      karmaScore: stats.karma_score,
    },
    recentPosts,
    recentComments,
  });
});
