import type { DatabaseSync, SQLInputValue } from 'node:sqlite';

export interface PostRow {
  id: string;
  author_id: string;
  category_id: string;
  title: string;
  content: string;
  tags: string;
  image_url: string | null;
  link_url: string | null;
  is_pinned: number;
  is_locked: number;
  is_draft: number;
  is_demo: number;
  created_at: string;
  updated_at: string;
  author_username: string;
  author_display_name: string;
  author_avatar_url: string | null;
  author_avatar_color: string;
  author_role: 'admin' | 'member';
  author_is_demo: number;
  category_name: string;
  category_slug: string;
  upvotes: number;
  downvotes: number;
  score: number;
  user_vote: number;
  comment_count: number;
  is_bookmarked: number;
}

export function mapPostRow(row: PostRow) {
  let parsedTags: string[] = [];
  try {
    const raw = JSON.parse(row.tags);
    if (Array.isArray(raw)) {
      parsedTags = raw.filter((t): t is string => typeof t === 'string');
    }
  } catch {
    parsedTags = [];
  }

  return {
    id: row.id,
    title: row.title,
    content: row.content,
    tags: parsedTags,
    imageUrl: row.image_url,
    linkUrl: row.link_url ?? null,
    isPinned: Boolean(row.is_pinned),
    isLocked: Boolean(row.is_locked),
    isDraft: Boolean(row.is_draft),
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
    category: {
      id: row.category_id,
      name: row.category_name,
      slug: row.category_slug,
    },
    upvotes: row.upvotes,
    downvotes: row.downvotes,
    score: row.score,
    userVote: (row.user_vote === 1 ? 1 : row.user_vote === -1 ? -1 : 0) as -1 | 0 | 1,
    commentCount: row.comment_count,
    isBookmarked: Boolean(row.is_bookmarked),
  };
}

export function buildPostSelectSql(whereClause: string, orderByClause: string): string {
  return `
    SELECT
      p.id,
      p.author_id,
      p.category_id,
      p.title,
      p.content,
      p.tags,
      p.image_url,
      p.link_url,
      p.is_pinned,
      p.is_locked,
      p.is_draft,
      p.is_demo,
      p.created_at,
      p.updated_at,
      u.username AS author_username,
      u.display_name AS author_display_name,
      u.avatar_url AS author_avatar_url,
      u.avatar_color AS author_avatar_color,
      u.role AS author_role,
      u.is_demo AS author_is_demo,
      c.name AS category_name,
      c.slug AS category_slug,
      COALESCE((SELECT COUNT(*) FROM votes v WHERE v.target_type = 'post' AND v.target_id = p.id AND v.vote_type = 1), 0) AS upvotes,
      COALESCE((SELECT COUNT(*) FROM votes v WHERE v.target_type = 'post' AND v.target_id = p.id AND v.vote_type = -1), 0) AS downvotes,
      COALESCE((SELECT SUM(v.vote_type) FROM votes v WHERE v.target_type = 'post' AND v.target_id = p.id), 0) AS score,
      COALESCE((SELECT v.vote_type FROM votes v WHERE v.target_type = 'post' AND v.target_id = p.id AND v.user_id = ?), 0) AS user_vote,
      (SELECT COUNT(*) FROM comments cm WHERE cm.post_id = p.id AND cm.is_deleted = 0) AS comment_count,
      EXISTS(SELECT 1 FROM bookmarks b WHERE b.post_id = p.id AND b.user_id = ?) AS is_bookmarked
    FROM posts p
    JOIN profiles u ON u.id = p.author_id
    JOIN categories c ON c.id = p.category_id
    WHERE ${whereClause}
    ORDER BY ${orderByClause}
  `;
}

export function fetchPostById(db: DatabaseSync, postId: string, currentUserId: string) {
  const sql = buildPostSelectSql('p.id = ?', 'p.created_at DESC');
  const row = db.prepare(sql).get(currentUserId, currentUserId, postId) as PostRow | undefined;
  return row ? mapPostRow(row) : null;
}

export function queryPosts(
  db: DatabaseSync,
  currentUserId: string,
  options: {
    sort?: string;
    category?: string;
    q?: string;
    filter?: string;
    authorId?: string;
  }
) {
  const conditions: string[] = [];
  const params: SQLInputValue[] = [currentUserId, currentUserId];

  if (options.filter === 'drafts') {
    conditions.push('p.is_draft = 1');
    conditions.push('p.author_id = ?');
    params.push(currentUserId);
  } else {
    conditions.push('p.is_draft = 0');
  }

  if (options.filter === 'saved') {
    conditions.push('EXISTS(SELECT 1 FROM bookmarks b2 WHERE b2.post_id = p.id AND b2.user_id = ?)');
    params.push(currentUserId);
  }

  if (options.filter === 'mine') {
    conditions.push('p.author_id = ?');
    params.push(currentUserId);
  }

  if (options.authorId) {
    conditions.push('p.author_id = ?');
    params.push(options.authorId);
  }

  if (options.category && options.category !== 'all') {
    conditions.push('c.slug = ?');
    params.push(options.category);
  }

  if (options.q && options.q.trim().length > 0) {
    const term = `%${options.q.trim().toLowerCase()}%`;
    conditions.push(`(
      LOWER(p.title) LIKE ?
      OR LOWER(p.content) LIKE ?
      OR LOWER(u.username) LIKE ?
      OR LOWER(u.display_name) LIKE ?
      OR LOWER(c.name) LIKE ?
      OR LOWER(p.tags) LIKE ?
    )`);
    params.push(term, term, term, term, term, term);
  }

  let orderBy = 'p.is_pinned DESC, p.created_at DESC';
  if (options.sort === 'popular') {
    orderBy = 'score DESC, comment_count DESC, p.created_at DESC';
  } else if (options.sort === 'discussed') {
    orderBy = 'comment_count DESC, score DESC, p.created_at DESC';
  } else if (options.sort === 'latest_unpinned') {
    orderBy = 'p.created_at DESC';
  }

  const sql = buildPostSelectSql(conditions.join(' AND '), orderBy);
  const rows = db.prepare(sql).all(...params) as unknown as PostRow[];
  return rows.map(mapPostRow);
}
