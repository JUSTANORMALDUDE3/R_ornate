import crypto from 'node:crypto';
import { Router } from 'express';
import { fetchPostById, queryPosts } from '../db/queries.js';
import { requireAuth } from '../middleware/auth.js';

export const postsRouter = Router();

postsRouter.use(requireAuth);

function validateImageUrl(value: unknown): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new Error('Image URL must be a string.');
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 500) {
    throw new Error('Image URL is too long.');
  }
  if (
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://')
  ) {
    return trimmed;
  }
  throw new Error('Image URL must start with http://, https://, or be an uploaded image.');
}

function validateExternalLinkUrl(value: unknown): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new Error('Link URL must be a string.');
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 500) {
    throw new Error('Link URL is too long.');
  }
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  throw new Error('Link URL must start with http:// or https://.');
}

function validatePostPayload(body: Record<string, unknown>) {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  const categoryId = typeof body.categoryId === 'string' ? body.categoryId.trim() : '';
  const isDraft = Boolean(body.isDraft);

  const errors: Record<string, string> = {};
  if (!title) {
    errors.title = 'Post title is required.';
  } else if (title.length < 3 || title.length > 180) {
    errors.title = 'Post title must be between 3 and 180 characters.';
  }

  if (content.length > 10000) {
    errors.content = 'Post body must be 10,000 characters or fewer.';
  }

  if (!categoryId) {
    errors.categoryId = 'Please select a category.';
  }

  let tags: string[] = [];
  if (Array.isArray(body.tags)) {
    tags = body.tags
      .filter((t): t is string => typeof t === 'string')
      .map((t) => t.trim().toLowerCase())
      .filter((t) => t.length > 0 && t.length <= 24);
    tags = Array.from(new Set(tags)).slice(0, 5);
  }

  let imageUrl: string | null = null;
  try {
    imageUrl = validateImageUrl(body.imageUrl);
  } catch (err) {
    errors.imageUrl = (err as Error).message;
  }

  let linkUrl: string | null = null;
  try {
    linkUrl = validateExternalLinkUrl(body.linkUrl);
  } catch (err) {
    errors.linkUrl = (err as Error).message;
  }

  return { title, content, categoryId, tags, imageUrl, linkUrl, isDraft, errors };
}

postsRouter.get('/', (req, res) => {
  const sort = typeof req.query.sort === 'string' ? req.query.sort : 'latest';
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  const filter = typeof req.query.filter === 'string' ? req.query.filter : undefined;

  const posts = queryPosts(req.db, req.user!.id, { sort, category, q, filter });
  res.json({ posts });
});

postsRouter.get('/:id', (req, res) => {
  const post = fetchPostById(req.db, req.params.id, req.user!.id);
  if (!post) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  if (post.isDraft && post.author.id !== req.user!.id && req.user!.role !== 'admin') {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }
  res.json({ post });
});

postsRouter.post('/', (req, res) => {
  const { title, content, categoryId, tags, imageUrl, linkUrl, isDraft, errors } = validatePostPayload(
    (req.body ?? {}) as Record<string, unknown>
  );

  if (Object.keys(errors).length > 0) {
    res.status(400).json({ error: Object.values(errors)[0], errors });
    return;
  }

  const category = req.db
    .prepare('SELECT id FROM categories WHERE id = ?')
    .get(categoryId) as { id: string } | undefined;

  if (!category) {
    res.status(400).json({ error: 'Selected category does not exist.', errors: { categoryId: 'Invalid category.' } });
    return;
  }

  const id = `post-${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  req.db
    .prepare(
      `INSERT INTO posts (id, author_id, category_id, title, content, tags, image_url, link_url, is_pinned, is_locked, is_draft, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 0, ?, ?)`
    )
    .run(id, req.user!.id, category.id, title, content, JSON.stringify(tags), imageUrl, linkUrl, isDraft ? 1 : 0, now, now);

  const created = fetchPostById(req.db, id, req.user!.id);
  res.status(201).json({ post: created });
});

postsRouter.patch('/:id', (req, res) => {
  const existing = req.db
    .prepare('SELECT id, author_id FROM posts WHERE id = ?')
    .get(req.params.id) as { id: string; author_id: string } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }

  if (existing.author_id !== req.user!.id && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'You do not have permission to edit this post.' });
    return;
  }

  const { title, content, categoryId, tags, imageUrl, linkUrl, isDraft, errors } = validatePostPayload(
    (req.body ?? {}) as Record<string, unknown>
  );

  if (Object.keys(errors).length > 0) {
    res.status(400).json({ error: Object.values(errors)[0], errors });
    return;
  }

  const category = req.db
    .prepare('SELECT id FROM categories WHERE id = ?')
    .get(categoryId) as { id: string } | undefined;

  if (!category) {
    res.status(400).json({ error: 'Selected category does not exist.' });
    return;
  }

  const now = new Date().toISOString();
  req.db
    .prepare(
      `UPDATE posts
       SET title = ?, content = ?, category_id = ?, tags = ?, image_url = ?, link_url = ?, is_draft = ?, updated_at = ?
       WHERE id = ?`
    )
    .run(title, content, category.id, JSON.stringify(tags), imageUrl, linkUrl, isDraft ? 1 : 0, now, existing.id);

  const updated = fetchPostById(req.db, existing.id, req.user!.id);
  res.json({ post: updated });
});

postsRouter.delete('/:id', (req, res) => {
  const existing = req.db
    .prepare('SELECT id, author_id FROM posts WHERE id = ?')
    .get(req.params.id) as { id: string; author_id: string } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }

  if (existing.author_id !== req.user!.id && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'You do not have permission to delete this post.' });
    return;
  }

  req.db.prepare("DELETE FROM votes WHERE target_type = 'post' AND target_id = ?").run(existing.id);
  req.db.prepare('DELETE FROM posts WHERE id = ?').run(existing.id);
  res.json({ ok: true });
});

postsRouter.post('/:id/vote', (req, res) => {
  const voteType = req.body?.voteType;
  if (voteType !== 1 && voteType !== -1 && voteType !== 0) {
    res.status(400).json({ error: 'voteType must be 1, -1, or 0.' });
    return;
  }

  const post = req.db
    .prepare('SELECT id, author_id, title, is_draft FROM posts WHERE id = ?')
    .get(req.params.id) as { id: string; author_id: string; title: string; is_draft: number } | undefined;

  if (!post || post.is_draft) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }

  const existingVote = req.db
    .prepare("SELECT id, vote_type FROM votes WHERE user_id = ? AND target_type = 'post' AND target_id = ?")
    .get(req.user!.id, post.id) as { id: string; vote_type: number } | undefined;

  if (voteType === 0) {
    if (existingVote) {
      req.db.prepare('DELETE FROM votes WHERE id = ?').run(existingVote.id);
    }
  } else if (existingVote) {
    req.db
      .prepare('UPDATE votes SET vote_type = ? WHERE id = ?')
      .run(voteType, existingVote.id);
  } else {
    req.db
      .prepare(
        `INSERT INTO votes (id, user_id, target_type, target_id, vote_type, created_at)
         VALUES (?, ?, 'post', ?, ?, ?)`
      )
      .run(crypto.randomUUID(), req.user!.id, post.id, voteType, new Date().toISOString());

    if (voteType === 1 && post.author_id !== req.user!.id) {
      req.db
        .prepare(
          `INSERT INTO notifications (id, recipient_id, actor_id, type, reference_id, message, is_read, created_at)
           VALUES (?, ?, ?, 'post_interaction', ?, ?, 0, ?)`
        )
        .run(
          crypto.randomUUID(),
          post.author_id,
          req.user!.id,
          post.id,
          `${req.user!.display_name} upvoted "${post.title}"`,
          new Date().toISOString()
        );
    }
  }

  const updated = fetchPostById(req.db, post.id, req.user!.id);
  res.json({
    score: updated?.score ?? 0,
    upvotes: updated?.upvotes ?? 0,
    downvotes: updated?.downvotes ?? 0,
    userVote: updated?.userVote ?? 0,
  });
});

postsRouter.post('/:id/bookmark', (req, res) => {
  const post = req.db
    .prepare('SELECT id, is_draft FROM posts WHERE id = ?')
    .get(req.params.id) as { id: string; is_draft: number } | undefined;

  if (!post || post.is_draft) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }

  const existing = req.db
    .prepare('SELECT id FROM bookmarks WHERE user_id = ? AND post_id = ?')
    .get(req.user!.id, post.id) as { id: string } | undefined;

  let isBookmarked = false;
  if (existing) {
    req.db.prepare('DELETE FROM bookmarks WHERE id = ?').run(existing.id);
    isBookmarked = false;
  } else {
    req.db
      .prepare('INSERT INTO bookmarks (id, user_id, post_id, created_at) VALUES (?, ?, ?, ?)')
      .run(crypto.randomUUID(), req.user!.id, post.id, new Date().toISOString());
    isBookmarked = true;
  }

  res.json({ isBookmarked });
});

postsRouter.post('/:id/report', (req, res) => {
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (reason.length < 5 || reason.length > 500) {
    res.status(400).json({ error: 'Please provide a report reason (5 to 500 characters).' });
    return;
  }

  const post = req.db.prepare('SELECT id FROM posts WHERE id = ?').get(req.params.id) as { id: string } | undefined;
  if (!post) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }

  req.db
    .prepare(
      `INSERT INTO reports (id, reporter_id, target_type, target_id, reason, status, created_at)
       VALUES (?, ?, 'post', ?, ?, 'open', ?)`
    )
    .run(crypto.randomUUID(), req.user!.id, post.id, reason, new Date().toISOString());

  res.status(201).json({ ok: true });
});
