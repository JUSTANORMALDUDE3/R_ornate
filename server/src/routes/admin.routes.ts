import crypto from 'node:crypto';
import { Router } from 'express';
import { queryPosts } from '../db/queries.js';
import { requireAdmin } from '../middleware/auth.js';

export const adminRouter = Router();

adminRouter.use(requireAdmin);

adminRouter.get('/overview', (req, res) => {
  const counts = req.db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM profiles WHERE status = 'active') AS totalMembers,
         (SELECT COUNT(*) FROM posts WHERE is_draft = 0) AS totalPosts,
         (SELECT COUNT(*) FROM comments WHERE is_deleted = 0) AS totalComments,
         (SELECT COUNT(*) FROM reports) AS totalReports,
         (SELECT COUNT(*) FROM reports WHERE status = 'open') AS openReports`
    )
    .get() as {
    totalMembers: number;
    totalPosts: number;
    totalComments: number;
    totalReports: number;
    openReports: number;
  };

  const posts = queryPosts(req.db, req.user!.id, { sort: 'latest' });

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

  const reports = req.db
    .prepare(
      `SELECT
         r.id,
         r.target_type AS targetType,
         r.target_id AS targetId,
         r.reason,
         r.status,
         r.created_at AS createdAt,
         u.username AS reporterUsername,
         u.display_name AS reporterDisplayName,
         CASE
           WHEN r.target_type = 'post' THEN (SELECT title FROM posts WHERE id = r.target_id)
           ELSE (SELECT content FROM comments WHERE id = r.target_id)
         END AS targetPreview,
         CASE
           WHEN r.target_type = 'post' THEN r.target_id
           ELSE (SELECT post_id FROM comments WHERE id = r.target_id)
         END AS postId
       FROM reports r
       JOIN profiles u ON u.id = r.reporter_id
       ORDER BY CASE WHEN r.status = 'open' THEN 0 ELSE 1 END, r.created_at DESC`
    )
    .all();

  const noticeRow = req.db
    .prepare("SELECT value FROM forum_settings WHERE key = 'community_notice'")
    .get() as { value: string } | undefined;

  res.json({
    counts,
    posts,
    categories,
    reports,
    communityNotice: noticeRow?.value || '',
  });
});

adminRouter.patch('/posts/:id/pin', (req, res) => {
  const post = req.db
    .prepare('SELECT id, is_pinned FROM posts WHERE id = ?')
    .get(req.params.id) as { id: string; is_pinned: number } | undefined;

  if (!post) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }

  const nextPinned =
    typeof req.body?.isPinned === 'boolean' ? (req.body.isPinned ? 1 : 0) : post.is_pinned ? 0 : 1;

  req.db
    .prepare('UPDATE posts SET is_pinned = ?, updated_at = ? WHERE id = ?')
    .run(nextPinned, new Date().toISOString(), post.id);

  res.json({ isPinned: Boolean(nextPinned) });
});

adminRouter.patch('/posts/:id/lock', (req, res) => {
  const post = req.db
    .prepare('SELECT id, is_locked FROM posts WHERE id = ?')
    .get(req.params.id) as { id: string; is_locked: number } | undefined;

  if (!post) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }

  const nextLocked =
    typeof req.body?.isLocked === 'boolean' ? (req.body.isLocked ? 1 : 0) : post.is_locked ? 0 : 1;

  req.db
    .prepare('UPDATE posts SET is_locked = ?, updated_at = ? WHERE id = ?')
    .run(nextLocked, new Date().toISOString(), post.id);

  res.json({ isLocked: Boolean(nextLocked) });
});

adminRouter.post('/categories', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';

  if (name.length < 2 || name.length > 40) {
    res.status(400).json({ error: 'Category name must be between 2 and 40 characters.' });
    return;
  }

  const slug = name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  if (!slug) {
    res.status(400).json({ error: 'Invalid category name.' });
    return;
  }

  const exists = req.db
    .prepare('SELECT id FROM categories WHERE slug = ? OR LOWER(name) = LOWER(?)')
    .get(slug, name) as { id: string } | undefined;

  if (exists) {
    res.status(409).json({ error: 'A category with that name already exists.' });
    return;
  }

  const maxSort = req.db
    .prepare('SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM categories')
    .get() as { max_order: number };

  const id = `cat-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  req.db
    .prepare(
      `INSERT INTO categories (id, slug, name, description, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(id, slug, name, description, maxSort.max_order + 1, now);

  const created = req.db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  res.status(201).json({ category: created });
});

adminRouter.patch('/categories/:id', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';

  if (name.length < 2 || name.length > 40) {
    res.status(400).json({ error: 'Category name must be between 2 and 40 characters.' });
    return;
  }

  const existing = req.db
    .prepare('SELECT id FROM categories WHERE id = ?')
    .get(req.params.id) as { id: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Category not found.' });
    return;
  }

  req.db
    .prepare('UPDATE categories SET name = ?, description = ? WHERE id = ?')
    .run(name, description, existing.id);

  res.json({ category: req.db.prepare('SELECT * FROM categories WHERE id = ?').get(existing.id) });
});

adminRouter.delete('/categories/:id', (req, res) => {
  const usage = req.db
    .prepare('SELECT COUNT(*) AS count FROM posts WHERE category_id = ?')
    .get(req.params.id) as { count: number };

  if (usage.count > 0) {
    res.status(409).json({
      error: `Cannot delete this category because ${usage.count} post(s) currently use it.`,
    });
    return;
  }

  req.db.prepare('DELETE FROM categories WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

adminRouter.patch('/reports/:id', (req, res) => {
  const status = req.body?.status;
  if (status !== 'resolved' && status !== 'dismissed' && status !== 'open') {
    res.status(400).json({ error: 'Invalid report status.' });
    return;
  }

  const existing = req.db
    .prepare('SELECT id FROM reports WHERE id = ?')
    .get(req.params.id) as { id: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }

  req.db.prepare('UPDATE reports SET status = ? WHERE id = ?').run(status, existing.id);
  res.json({ ok: true, status });
});

adminRouter.put('/notice', (req, res) => {
  const notice = typeof req.body?.notice === 'string' ? req.body.notice.trim() : '';
  if (notice.length > 500) {
    res.status(400).json({ error: 'Community notice must be 500 characters or fewer.' });
    return;
  }

  req.db
    .prepare(
      `INSERT INTO forum_settings (key, value) VALUES ('community_notice', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .run(notice);

  res.json({ communityNotice: notice });
});

adminRouter.post('/announcements', (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';

  if (title.length < 3 || title.length > 180) {
    res.status(400).json({ error: 'Announcement title must be between 3 and 180 characters.' });
    return;
  }
  if (content.length < 5 || content.length > 10000) {
    res.status(400).json({ error: 'Announcement content must be between 5 and 10,000 characters.' });
    return;
  }

  const annCategory = req.db
    .prepare("SELECT id FROM categories WHERE slug = 'announcements' LIMIT 1")
    .get() as { id: string } | undefined;

  const fallbackCategory = req.db
    .prepare('SELECT id FROM categories ORDER BY sort_order ASC LIMIT 1')
    .get() as { id: string } | undefined;

  const categoryId = annCategory?.id || fallbackCategory?.id;
  if (!categoryId) {
    res.status(400).json({ error: 'No categories exist.' });
    return;
  }

  const id = `post-${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  req.db
    .prepare(
      `INSERT INTO posts (id, author_id, category_id, title, content, tags, image_url, is_pinned, is_locked, is_draft, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, '["announcement"]', NULL, 1, 0, 0, 0, ?, ?)`
    )
    .run(id, req.user!.id, categoryId, title, content, now, now);

  // Notify active non-demo users
  const members = req.db
    .prepare("SELECT id FROM profiles WHERE status = 'active' AND is_demo = 0 AND id != ?")
    .all(req.user!.id) as Array<{ id: string }>;

  const insertNotif = req.db.prepare(
    `INSERT INTO notifications (id, recipient_id, actor_id, type, reference_id, message, is_read, created_at)
     VALUES (?, ?, ?, 'announcement', ?, ?, 0, ?)`
  );
  for (const m of members) {
    insertNotif.run(crypto.randomUUID(), m.id, req.user!.id, id, `Announcement: ${title}`, now);
  }

  res.status(201).json({ postId: id });
});
