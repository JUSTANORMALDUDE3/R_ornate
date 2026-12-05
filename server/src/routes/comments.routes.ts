import crypto from 'node:crypto';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { requireAuth } from '../middleware/auth.js';

export const commentsRouter = Router();

commentsRouter.use(requireAuth);

interface RawCommentRow {
  id: string;
  post_id: string;
  author_id: string;
  parent_comment_id: string | null;
  content: string;
  is_deleted: number;
  is_demo: number;
  created_at: string;
  updated_at: string;
  author_username: string;
  author_display_name: string;
  author_avatar_url: string | null;
  author_avatar_color: string;
  author_role: 'admin' | 'member';
  author_is_demo: number;
  upvotes: number;
  downvotes: number;
  score: number;
  user_vote: number;
}

function getCommentDepth(db: DatabaseSync, parentId: string | null): number {
  let depth = 0;
  let currentId = parentId;
  while (currentId && depth < 10) {
    depth += 1;
    const row = db
      .prepare('SELECT parent_comment_id FROM comments WHERE id = ?')
      .get(currentId) as { parent_comment_id: string | null } | undefined;
    currentId = row ? row.parent_comment_id : null;
  }
  return depth;
}

function mapComment(row: RawCommentRow) {
  return {
    id: row.id,
    postId: row.post_id,
    parentCommentId: row.parent_comment_id,
    content: row.is_deleted ? '[Comment removed]' : row.content,
    isDeleted: Boolean(row.is_deleted),
    isDemo: Boolean(row.is_demo),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    author: {
      id: row.author_id,
      username: row.author_username,
      displayName: row.author_display_name,
      avatarUrl: row.author_avatar_url,
      avatarColor: row.author_avatar_color,
      role: row.author_role,
      isDemo: Boolean(row.author_is_demo),
    },
    upvotes: row.upvotes,
    downvotes: row.downvotes,
    score: row.score,
    userVote: (row.user_vote === 1 ? 1 : row.user_vote === -1 ? -1 : 0) as -1 | 0 | 1,
  };
}

function fetchCommentById(db: DatabaseSync, commentId: string, currentUserId: string) {
  const row = db
    .prepare(
      `SELECT
         cm.*,
         u.username AS author_username,
         u.display_name AS author_display_name,
         u.avatar_url AS author_avatar_url,
         u.avatar_color AS author_avatar_color,
         u.role AS author_role,
         u.is_demo AS author_is_demo,
         COALESCE((SELECT COUNT(*) FROM votes v WHERE v.target_type = 'comment' AND v.target_id = cm.id AND v.vote_type = 1), 0) AS upvotes,
         COALESCE((SELECT COUNT(*) FROM votes v WHERE v.target_type = 'comment' AND v.target_id = cm.id AND v.vote_type = -1), 0) AS downvotes,
         COALESCE((SELECT SUM(v.vote_type) FROM votes v WHERE v.target_type = 'comment' AND v.target_id = cm.id), 0) AS score,
         COALESCE((SELECT v.vote_type FROM votes v WHERE v.target_type = 'comment' AND v.target_id = cm.id AND v.user_id = ?), 0) AS user_vote
       FROM comments cm
       JOIN profiles u ON u.id = cm.author_id
       WHERE cm.id = ?`
    )
    .get(currentUserId, commentId) as RawCommentRow | undefined;

  return row ? mapComment(row) : null;
}

commentsRouter.get('/posts/:postId/comments', (req, res) => {
  const post = req.db
    .prepare('SELECT id, is_draft, author_id FROM posts WHERE id = ?')
    .get(req.params.postId) as { id: string; is_draft: number; author_id: string } | undefined;

  if (!post || (post.is_draft && post.author_id !== req.user!.id && req.user!.role !== 'admin')) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }

  const rows = req.db
    .prepare(
      `SELECT
         cm.*,
         u.username AS author_username,
         u.display_name AS author_display_name,
         u.avatar_url AS author_avatar_url,
         u.avatar_color AS author_avatar_color,
         u.role AS author_role,
         u.is_demo AS author_is_demo,
         COALESCE((SELECT COUNT(*) FROM votes v WHERE v.target_type = 'comment' AND v.target_id = cm.id AND v.vote_type = 1), 0) AS upvotes,
         COALESCE((SELECT COUNT(*) FROM votes v WHERE v.target_type = 'comment' AND v.target_id = cm.id AND v.vote_type = -1), 0) AS downvotes,
         COALESCE((SELECT SUM(v.vote_type) FROM votes v WHERE v.target_type = 'comment' AND v.target_id = cm.id), 0) AS score,
         COALESCE((SELECT v.vote_type FROM votes v WHERE v.target_type = 'comment' AND v.target_id = cm.id AND v.user_id = ?), 0) AS user_vote
       FROM comments cm
       JOIN profiles u ON u.id = cm.author_id
       WHERE cm.post_id = ?
       ORDER BY cm.created_at ASC`
    )
    .all(req.user!.id, post.id) as unknown as RawCommentRow[];

  res.json({ comments: rows.map(mapComment) });
});

commentsRouter.post('/posts/:postId/comments', (req, res) => {
  const post = req.db
    .prepare('SELECT id, author_id, title, is_locked, is_draft FROM posts WHERE id = ?')
    .get(req.params.postId) as
    | { id: string; author_id: string; title: string; is_locked: number; is_draft: number }
    | undefined;

  if (!post || post.is_draft) {
    res.status(404).json({ error: 'Post not found.' });
    return;
  }

  if (post.is_locked) {
    res.status(403).json({ error: 'This discussion is locked and no longer accepts new replies.' });
    return;
  }

  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
  const parentCommentId =
    typeof req.body?.parentCommentId === 'string' && req.body.parentCommentId.trim()
      ? req.body.parentCommentId.trim()
      : null;

  if (!content || content.length > 3000) {
    res.status(400).json({ error: 'Comment must be between 1 and 3,000 characters.' });
    return;
  }

  let parentAuthorId: string | null = null;
  if (parentCommentId) {
    const parent = req.db
      .prepare('SELECT id, post_id, author_id FROM comments WHERE id = ?')
      .get(parentCommentId) as { id: string; post_id: string; author_id: string } | undefined;

    if (!parent || parent.post_id !== post.id) {
      res.status(400).json({ error: 'Parent comment not found in this discussion.' });
      return;
    }

    const depth = getCommentDepth(req.db, parentCommentId);
    if (depth >= 3) {
      res.status(400).json({ error: 'Replies are limited to 3 nesting levels.' });
      return;
    }
    parentAuthorId = parent.author_id;
  }

  const id = `cmt-${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  req.db
    .prepare(
      `INSERT INTO comments (id, post_id, author_id, parent_comment_id, content, is_deleted, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?)`
    )
    .run(id, post.id, req.user!.id, parentCommentId, content, now, now);

  // Create notifications
  if (parentCommentId && parentAuthorId && parentAuthorId !== req.user!.id) {
    req.db
      .prepare(
        `INSERT INTO notifications (id, recipient_id, actor_id, type, reference_id, message, is_read, created_at)
         VALUES (?, ?, ?, 'reply_comment', ?, ?, 0, ?)`
      )
      .run(
        crypto.randomUUID(),
        parentAuthorId,
        req.user!.id,
        post.id,
        `${req.user!.display_name} replied to your comment on "${post.title}"`,
        now
      );
  } else if (!parentCommentId && post.author_id !== req.user!.id) {
    req.db
      .prepare(
        `INSERT INTO notifications (id, recipient_id, actor_id, type, reference_id, message, is_read, created_at)
         VALUES (?, ?, ?, 'reply_post', ?, ?, 0, ?)`
      )
      .run(
        crypto.randomUUID(),
        post.author_id,
        req.user!.id,
        post.id,
        `${req.user!.display_name} commented on "${post.title}"`,
        now
      );
  }

  const created = fetchCommentById(req.db, id, req.user!.id);
  res.status(201).json({ comment: created });
});

commentsRouter.patch('/comments/:id', (req, res) => {
  const existing = req.db
    .prepare('SELECT id, author_id, is_deleted FROM comments WHERE id = ?')
    .get(req.params.id) as { id: string; author_id: string; is_deleted: number } | undefined;

  if (!existing || existing.is_deleted) {
    res.status(404).json({ error: 'Comment not found.' });
    return;
  }

  if (existing.author_id !== req.user!.id && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'You do not have permission to edit this comment.' });
    return;
  }

  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
  if (!content || content.length > 3000) {
    res.status(400).json({ error: 'Comment must be between 1 and 3,000 characters.' });
    return;
  }

  const now = new Date().toISOString();
  req.db
    .prepare('UPDATE comments SET content = ?, updated_at = ? WHERE id = ?')
    .run(content, now, existing.id);

  res.json({ comment: fetchCommentById(req.db, existing.id, req.user!.id) });
});

commentsRouter.delete('/comments/:id', (req, res) => {
  const existing = req.db
    .prepare('SELECT id, author_id FROM comments WHERE id = ?')
    .get(req.params.id) as { id: string; author_id: string } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Comment not found.' });
    return;
  }

  if (existing.author_id !== req.user!.id && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'You do not have permission to delete this comment.' });
    return;
  }

  const childCountRow = req.db
    .prepare('SELECT COUNT(*) as count FROM comments WHERE parent_comment_id = ?')
    .get(existing.id) as { count: number };

  if (childCountRow.count > 0) {
    req.db
      .prepare("UPDATE comments SET is_deleted = 1, content = '[Comment removed]', updated_at = ? WHERE id = ?")
      .run(new Date().toISOString(), existing.id);
    res.json({ softDeleted: true, comment: fetchCommentById(req.db, existing.id, req.user!.id) });
  } else {
    req.db.prepare("DELETE FROM votes WHERE target_type = 'comment' AND target_id = ?").run(existing.id);
    req.db.prepare('DELETE FROM comments WHERE id = ?').run(existing.id);
    res.json({ softDeleted: false });
  }
});

commentsRouter.post('/comments/:id/vote', (req, res) => {
  const voteType = req.body?.voteType;
  if (voteType !== 1 && voteType !== -1 && voteType !== 0) {
    res.status(400).json({ error: 'voteType must be 1, -1, or 0.' });
    return;
  }

  const existing = req.db
    .prepare('SELECT id, is_deleted FROM comments WHERE id = ?')
    .get(req.params.id) as { id: string; is_deleted: number } | undefined;

  if (!existing || existing.is_deleted) {
    res.status(404).json({ error: 'Comment not found.' });
    return;
  }

  const existingVote = req.db
    .prepare("SELECT id FROM votes WHERE user_id = ? AND target_type = 'comment' AND target_id = ?")
    .get(req.user!.id, existing.id) as { id: string } | undefined;

  if (voteType === 0) {
    if (existingVote) {
      req.db.prepare('DELETE FROM votes WHERE id = ?').run(existingVote.id);
    }
  } else if (existingVote) {
    req.db.prepare('UPDATE votes SET vote_type = ? WHERE id = ?').run(voteType, existingVote.id);
  } else {
    req.db
      .prepare(
        `INSERT INTO votes (id, user_id, target_type, target_id, vote_type, created_at)
         VALUES (?, ?, 'comment', ?, ?, ?)`
      )
      .run(crypto.randomUUID(), req.user!.id, existing.id, voteType, new Date().toISOString());
  }

  const updated = fetchCommentById(req.db, existing.id, req.user!.id);
  res.json({
    score: updated?.score ?? 0,
    upvotes: updated?.upvotes ?? 0,
    downvotes: updated?.downvotes ?? 0,
    userVote: updated?.userVote ?? 0,
  });
});

commentsRouter.post('/comments/:id/report', (req, res) => {
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (reason.length < 5 || reason.length > 500) {
    res.status(400).json({ error: 'Please provide a report reason (5 to 500 characters).' });
    return;
  }

  const existing = req.db
    .prepare('SELECT id FROM comments WHERE id = ?')
    .get(req.params.id) as { id: string } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Comment not found.' });
    return;
  }

  req.db
    .prepare(
      `INSERT INTO reports (id, reporter_id, target_type, target_id, reason, status, created_at)
       VALUES (?, ?, 'comment', ?, ?, 'open', ?)`
    )
    .run(crypto.randomUUID(), req.user!.id, existing.id, reason, new Date().toISOString());

  res.status(201).json({ ok: true });
});
