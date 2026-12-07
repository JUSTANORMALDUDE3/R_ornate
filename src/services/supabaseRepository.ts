import { getSupabaseClient, getSupabaseConfig } from '../lib/supabase';
import type { ForumRepository, PostQueryParams } from './forumRepository';
import type {
  AdminMemberItem,
  AdminMemberListParams,
  AdminMemberListResponse,
  AdminOverview,
  AuthUser,
  Category,
  CommentItem,
  DeletionJob,
  ForumMeta,
  MediaAttachment,
  NotificationItem,
  Post,
  PostInput,
  PublicProfileData,
  ReportItem,
  RichTextContentFormat,
  RichTextDoc,
  VoteValue,
} from '../types/forum';
import { sanitizeRichTextDoc } from '../utils/richText';

interface RawProfileRow {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  avatar_color: string;
  bio: string;
  role: 'admin' | 'member';
  status: 'active' | 'pending' | 'suspended';
  must_change_password?: boolean;
  created_at: string;
}

interface RawPostRow {
  id: string;
  author_id: string;
  category_id: string;
  title: string;
  content: string;
  content_format?: RichTextContentFormat | null;
  content_json?: RichTextDoc | null;
  tags: string[] | null;
  image_url: string | null;
  link_url: string | null;
  is_pinned: boolean;
  is_locked: boolean;
  status: 'draft' | 'published';
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  author: RawProfileRow | RawProfileRow[] | null;
  category: { id: string; name: string; slug: string } | Array<{ id: string; name: string; slug: string }> | null;
}

interface RawCommentRow {
  id: string;
  post_id: string;
  author_id: string | null;
  parent_comment_id: string | null;
  content: string;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  author: RawProfileRow | RawProfileRow[] | null;
}

function unwrapOne<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

function toAuthUser(row: RawProfileRow): AuthUser {
  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    avatar_color: row.avatar_color,
    bio: row.bio,
    role: row.role,
    status: row.status === 'suspended' ? 'suspended' : 'active',
    must_change_password: Boolean(row.must_change_password),
    created_at: row.created_at,
  };
}

async function fetchSelfProfileRow(userId: string): Promise<RawProfileRow | null> {
  const client = getSupabaseClient();
  const full = await client
    .from('profiles')
    .select(
      'id, username, display_name, avatar_url, avatar_color, bio, role, status, must_change_password, created_at'
    )
    .eq('id', userId)
    .maybeSingle();

  if (!full.error) {
    return (full.data as RawProfileRow | null) ?? null;
  }

  const fallback = await client
    .from('profiles')
    .select('id, username, display_name, avatar_url, avatar_color, bio, role, status, created_at')
    .eq('id', userId)
    .maybeSingle();

  if (fallback.error || !fallback.data) return null;
  return { ...(fallback.data as RawProfileRow), must_change_password: false };
}

function getSlugFromName(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

async function getValidAccessToken(forceRefresh = false): Promise<string | null> {
  const client = getSupabaseClient();
  const { data: sessionData, error } = await client.auth.getSession();
  if (error) {
    throw new Error(error.message);
  }

  let session = sessionData.session;
  const expiresAtMs = session?.expires_at ? session.expires_at * 1000 : 0;
  const needsRefresh =
    Boolean(session) && (forceRefresh || (expiresAtMs > 0 && expiresAtMs < Date.now() + 60_000));

  if (needsRefresh) {
    const { data: refreshed } = await client.auth.refreshSession();
    if (refreshed.session) {
      session = refreshed.session;
    }
  }

  return session?.access_token ?? null;
}

async function authorizedApiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  let token = await getValidAccessToken();
  if (!token) {
    throw new Error('Authentication required.');
  }

  const send = (accessToken: string) => {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${accessToken}`);
    return fetch(path, {
      ...init,
      credentials: 'include',
      headers,
    });
  };

  let res = await send(token);
  if (res.status === 401) {
    const refreshedToken = await getValidAccessToken(true);
    if (refreshedToken && refreshedToken !== token) {
      token = refreshedToken;
      res = await send(token);
    }
  }

  return res;
}

async function edgeFunctionFetch(
  functionName: 'admin-members' | 'account-actions' | 'media-drive',
  query = '',
  init: RequestInit = {}
): Promise<Response> {
  const { url, anonKey } = getSupabaseConfig();
  let token = await getValidAccessToken();
  if (!token) {
    throw new Error('Authentication required.');
  }

  const targetUrl = `${url}/functions/v1/${functionName}${query}`;
  const send = (accessToken: string) => {
    const headers = new Headers(init.headers);
    headers.set('apikey', anonKey);
    headers.set('Authorization', `Bearer ${accessToken}`);
    return fetch(targetUrl, {
      ...init,
      headers,
    });
  };

  let res = await send(token);
  if (res.status === 401) {
    const refreshedToken = await getValidAccessToken(true);
    if (refreshedToken && refreshedToken !== token) {
      token = refreshedToken;
      res = await send(token);
    }
  }

  return res;
}

async function requireActiveSessionUser(): Promise<AuthUser> {
  const client = getSupabaseClient();
  const token = await getValidAccessToken();
  if (!token) {
    throw new Error('Authentication required.');
  }

  const { data: userData, error: userErr } = await client.auth.getUser(token);
  if (userErr || !userData.user) {
    throw new Error('Authentication required.');
  }

  const { data: profile, error: profErr } = await client
    .from('profiles')
    .select('id, username, display_name, avatar_url, avatar_color, bio, role, status, created_at')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (profErr) throw new Error(profErr.message);
  if (!profile || profile.status !== 'active') {
    throw new Error('Your account is inactive or suspended. Contact a community administrator.');
  }

  return toAuthUser(profile as RawProfileRow);
}

async function hydratePosts(rawPosts: RawPostRow[], currentUserId: string): Promise<Post[]> {
  if (rawPosts.length === 0) return [];

  const client = getSupabaseClient();
  const postIds = rawPosts.map((p) => p.id);

  const [votesRes, commentsRes, bookmarksRes, mediaRes] = await Promise.all([
    client.from('votes').select('post_id, user_id, vote_type').in('post_id', postIds),
    client.from('comments').select('post_id').in('post_id', postIds).is('deleted_at', null),
    client
      .from('bookmarks')
      .select('post_id')
      .eq('user_id', currentUserId)
      .in('post_id', postIds),
    client
      .from('media_attachments')
      .select('id, post_id, public_url, media_kind, file_name, mime_type, file_size, sort_order')
      .in('post_id', postIds)
      .order('sort_order', { ascending: true }),
  ]);

  if (votesRes.error) throw new Error(votesRes.error.message);
  if (commentsRes.error) throw new Error(commentsRes.error.message);
  if (bookmarksRes.error) throw new Error(bookmarksRes.error.message);
  if (mediaRes.error) throw new Error(mediaRes.error.message);

  const voteStats = new Map<string, { upvotes: number; downvotes: number; score: number; userVote: VoteValue }>();
  for (const v of votesRes.data || []) {
    if (!v.post_id) continue;
    const entry = voteStats.get(v.post_id) || { upvotes: 0, downvotes: 0, score: 0, userVote: 0 as VoteValue };
    if (v.vote_type === 1) entry.upvotes += 1;
    if (v.vote_type === -1) entry.downvotes += 1;
    entry.score += v.vote_type;
    if (v.user_id === currentUserId) {
      entry.userVote = (v.vote_type === 1 ? 1 : -1) as VoteValue;
    }
    voteStats.set(v.post_id, entry);
  }

  const commentCounts = new Map<string, number>();
  for (const c of commentsRes.data || []) {
    commentCounts.set(c.post_id, (commentCounts.get(c.post_id) || 0) + 1);
  }

  const bookmarkedSet = new Set<string>((bookmarksRes.data || []).map((b) => b.post_id));

  const mediaByPost = new Map<string, MediaAttachment[]>();
  for (const m of mediaRes.data || []) {
    if (!m.post_id) continue;
    const list = mediaByPost.get(m.post_id) || [];
    list.push({
      id: m.id,
      url: m.public_url,
      mediaKind: m.media_kind,
      fileName: m.file_name,
      mimeType: m.mime_type,
      fileSize: Number(m.file_size),
    });
    mediaByPost.set(m.post_id, list);
  }

  return rawPosts.map((row) => {
    const author = unwrapOne(row.author);
    const category = unwrapOne(row.category);
    const votes = voteStats.get(row.id) || { upvotes: 0, downvotes: 0, score: 0, userVote: 0 as VoteValue };
    const media = mediaByPost.get(row.id) || [];
    const primaryImage = media.find((m) => m.mediaKind === 'image')?.url || null;

    const sanitizedJson = row.content_json ? sanitizeRichTextDoc(row.content_json) : null;

    return {
      id: row.id,
      title: row.title,
      content: row.content,
      contentFormat: row.content_format || (sanitizedJson ? 'rich_json' : 'markdown'),
      contentJson: sanitizedJson,
      tags: Array.isArray(row.tags) ? row.tags : [],
      imageUrl: row.image_url || primaryImage,
      linkUrl: row.link_url,
      media,
      isPinned: row.is_pinned,
      isLocked: row.is_locked,
      isDraft: row.status === 'draft',
      isDemo: false,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      author: {
        id: row.author_id,
        username: author?.username || 'member',
        displayName: author?.display_name || 'Community Member',
        avatarUrl: author?.avatar_url || null,
        avatarColor: author?.avatar_color || '#8E5E53',
        role: author?.role || 'member',
        isDemo: false,
      },
      category: {
        id: row.category_id,
        name: category?.name || 'General',
        slug: category?.slug || 'general',
      },
      upvotes: votes.upvotes,
      downvotes: votes.downvotes,
      score: votes.score,
      userVote: votes.userVote,
      commentCount: commentCounts.get(row.id) || 0,
      isBookmarked: bookmarkedSet.has(row.id),
    };
  });
}

async function hydrateComments(rawComments: RawCommentRow[], currentUserId: string): Promise<CommentItem[]> {
  if (rawComments.length === 0) return [];

  const client = getSupabaseClient();
  const commentIds = rawComments.map((c) => c.id);

  const { data: voteRows, error } = await client
    .from('votes')
    .select('comment_id, user_id, vote_type')
    .in('comment_id', commentIds);

  if (error) throw new Error(error.message);

  const voteStats = new Map<string, { upvotes: number; downvotes: number; score: number; userVote: VoteValue }>();
  for (const v of voteRows || []) {
    if (!v.comment_id) continue;
    const entry = voteStats.get(v.comment_id) || { upvotes: 0, downvotes: 0, score: 0, userVote: 0 as VoteValue };
    if (v.vote_type === 1) entry.upvotes += 1;
    if (v.vote_type === -1) entry.downvotes += 1;
    entry.score += v.vote_type;
    if (v.user_id === currentUserId) {
      entry.userVote = (v.vote_type === 1 ? 1 : -1) as VoteValue;
    }
    voteStats.set(v.comment_id, entry);
  }

  const childrenByParent = new Set<string>();
  for (const c of rawComments) {
    if (c.parent_comment_id) {
      childrenByParent.add(c.parent_comment_id);
    }
  }

  // Hide soft-deleted leaf comments, preserve soft-deleted parent placeholders to retain reply threading
  const visibleRows = rawComments.filter(
    (c) => !c.deleted_at || childrenByParent.has(c.id)
  );

  return visibleRows.map((row) => {
    const author = unwrapOne(row.author);
    const votes = voteStats.get(row.id) || { upvotes: 0, downvotes: 0, score: 0, userVote: 0 as VoteValue };
    const isDeleted = Boolean(row.deleted_at);
    const isDeletedAccount = !row.author_id || !author;

    return {
      id: row.id,
      postId: row.post_id,
      parentCommentId: row.parent_comment_id,
      content: isDeleted
        ? row.content.includes('deleted user')
          ? row.content
          : '[Comment removed]'
        : row.content,
      isDeleted,
      isDemo: false,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      author: {
        id: isDeletedAccount ? 'deleted-user' : (row.author_id as string),
        username: isDeletedAccount ? 'deleted' : author.username,
        displayName: isDeletedAccount ? 'Deleted Member' : author.display_name,
        avatarUrl: isDeletedAccount ? null : author.avatar_url,
        avatarColor: isDeletedAccount ? '#8E5E53' : author.avatar_color,
        role: isDeletedAccount ? 'member' : author.role,
        isDemo: false,
      },
      upvotes: votes.upvotes,
      downvotes: votes.downvotes,
      score: votes.score,
      userVote: votes.userVote,
    };
  });
}

const POST_SELECT = `
  id, author_id, category_id, title, content, content_format, content_json, tags, image_url, link_url,
  is_pinned, is_locked, status, deleted_at, created_at, updated_at,
  author:profiles!posts_author_id_fkey(id, username, display_name, avatar_url, avatar_color, role, status, bio, created_at),
  category:categories!posts_category_id_fkey(id, name, slug)
`;

const COMMENT_SELECT = `
  id, post_id, author_id, parent_comment_id, content, deleted_at, created_at, updated_at,
  author:profiles!comments_author_id_fkey(id, username, display_name, avatar_url, avatar_color, role, status, bio, created_at)
`;

export class SupabaseForumRepository implements ForumRepository {
  async login(email: string, password: string): Promise<AuthUser> {
    const client = getSupabaseClient();
    const { data, error } = await client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error || !data.user) {
      throw new Error(error?.message || 'Invalid email or password.');
    }

    const profile = await fetchSelfProfileRow(data.user.id);
    if (!profile) {
      await client.auth.signOut();
      throw new Error('Member profile was not found. Contact a community administrator.');
    }

    if (profile.status !== 'active') {
      await client.auth.signOut();
      throw new Error('Your account is suspended or pending approval. Contact a community administrator.');
    }

    return toAuthUser(profile);
  }

  async logout(): Promise<void> {
    const client = getSupabaseClient();
    const { error } = await client.auth.signOut();
    if (error) throw new Error(error.message);
  }

  async getCurrentUser(): Promise<AuthUser | null> {
    const client = getSupabaseClient();
    const { data: sessionData, error } = await client.auth.getSession();
    if (error || !sessionData.session?.user) {
      return null;
    }

    const profile = await fetchSelfProfileRow(sessionData.session.user.id);
    if (!profile || profile.status !== 'active') {
      await client.auth.signOut();
      return null;
    }

    return toAuthUser(profile);
  }

  async getForumMeta(): Promise<ForumMeta> {
    await requireActiveSessionUser();
    const client = getSupabaseClient();

    const [categoriesRes, postsRes, commentsRes, votesRes, membersRes, settingsRes] = await Promise.all([
      client.from('categories').select('id, slug, name, description, sort_order, created_at').order('sort_order').order('name'),
      client
        .from('posts')
        .select('id, title, category_id, created_at, category:categories!posts_category_id_fkey(name, slug)')
        .eq('status', 'published')
        .is('deleted_at', null),
      client.from('comments').select('id, post_id, created_at').is('deleted_at', null),
      client.from('votes').select('post_id, vote_type').eq('target_type', 'post'),
      client.from('profiles').select('id', { count: 'exact', head: true }).eq('status', 'active'),
      client.from('forum_settings').select('key, value'),
    ]);

    if (categoriesRes.error) throw new Error(categoriesRes.error.message);
    if (postsRes.error) throw new Error(postsRes.error.message);
    if (commentsRes.error) throw new Error(commentsRes.error.message);
    if (votesRes.error) throw new Error(votesRes.error.message);
    if (membersRes.error) throw new Error(membersRes.error.message);
    if (settingsRes.error) throw new Error(settingsRes.error.message);

    const publishedPosts = postsRes.data || [];
    const activePostIds = new Set(publishedPosts.map((p) => p.id));

    const postCountByCat = new Map<string, number>();
    for (const p of publishedPosts) {
      postCountByCat.set(p.category_id, (postCountByCat.get(p.category_id) || 0) + 1);
    }

    const categories: Category[] = (categoriesRes.data || []).map((c) => ({
      ...c,
      post_count: postCountByCat.get(c.id) || 0,
    }));

    const scoreByPost = new Map<string, number>();
    for (const v of votesRes.data || []) {
      if (v.post_id && activePostIds.has(v.post_id)) {
        scoreByPost.set(v.post_id, (scoreByPost.get(v.post_id) || 0) + v.vote_type);
      }
    }

    const commentCountByPost = new Map<string, number>();
    const latestCommentByPost = new Map<string, string>();
    let totalActiveComments = 0;

    for (const cm of commentsRes.data || []) {
      if (!activePostIds.has(cm.post_id)) continue;
      totalActiveComments += 1;
      commentCountByPost.set(cm.post_id, (commentCountByPost.get(cm.post_id) || 0) + 1);
      const prev = latestCommentByPost.get(cm.post_id);
      if (!prev || cm.created_at > prev) {
        latestCommentByPost.set(cm.post_id, cm.created_at);
      }
    }

    const sidebarMapped = publishedPosts.map((p) => {
      const cat = unwrapOne(p.category as { name: string; slug: string } | Array<{ name: string; slug: string }> | null);
      return {
        id: p.id,
        title: p.title,
        category_name: cat?.name || 'General',
        category_slug: cat?.slug || 'general',
        score: scoreByPost.get(p.id) || 0,
        comment_count: commentCountByPost.get(p.id) || 0,
        created_at: p.created_at,
        last_activity_at: latestCommentByPost.get(p.id) || p.created_at,
      };
    });

    const popularPosts = [...sidebarMapped]
      .sort((a, b) => b.score - a.score || b.comment_count - a.comment_count || b.created_at.localeCompare(a.created_at))
      .slice(0, 4)
      .map(({ created_at: _c, last_activity_at: _l, ...rest }) => rest);

    const recentPosts = [...sidebarMapped]
      .sort((a, b) => b.last_activity_at.localeCompare(a.last_activity_at))
      .slice(0, 4)
      .map(({ created_at: _c, score: _s, ...rest }) => rest);

    const settings = Object.fromEntries((settingsRes.data || []).map((s) => [s.key, s.value]));
    const totalMembers = membersRes.count ?? 0;

    return {
      categories,
      stats: {
        totalMembers,
        activeAccounts: totalMembers,
        totalPosts: publishedPosts.length,
        totalComments: totalActiveComments,
        communityCreatedAt: settings.community_created_at || new Date().toISOString(),
        communityNotice: settings.community_notice || '',
      },
      popularPosts,
      recentPosts,
    };
  }

  async getPosts(params: PostQueryParams = {}): Promise<Post[]> {
    const user = await requireActiveSessionUser();
    const client = getSupabaseClient();

    let query = client.from('posts').select(POST_SELECT).is('deleted_at', null);

    if (params.filter === 'drafts') {
      query = query.eq('status', 'draft').eq('author_id', user.id);
    } else if (params.filter === 'mine') {
      query = query.eq('status', 'published').eq('author_id', user.id);
    } else if (params.filter === 'saved') {
      const { data: savedRows, error: savedErr } = await client
        .from('bookmarks')
        .select('post_id')
        .eq('user_id', user.id);
      if (savedErr) throw new Error(savedErr.message);

      const savedIds = (savedRows || []).map((b) => b.post_id);
      if (savedIds.length === 0) return [];
      query = query.eq('status', 'published').in('id', savedIds);
    } else {
      query = query.eq('status', 'published');
    }

    if (params.category && params.category !== 'all') {
      const { data: catRow, error: catErr } = await client
        .from('categories')
        .select('id')
        .eq('slug', params.category)
        .maybeSingle();
      if (catErr) throw new Error(catErr.message);
      if (!catRow) return [];
      query = query.eq('category_id', catRow.id);
    }

    const { data, error } = await query.order('is_pinned', { ascending: false }).order('created_at', { ascending: false });
    if (error) throw new Error(error.message);

    let posts = await hydratePosts((data || []) as unknown as RawPostRow[], user.id);

    const searchQ = params.q?.trim().toLowerCase();
    if (searchQ) {
      posts = posts.filter(
        (p) =>
          p.title.toLowerCase().includes(searchQ) ||
          p.content.toLowerCase().includes(searchQ) ||
          p.tags.some((t) => t.toLowerCase().includes(searchQ))
      );
    }

    const sort = params.sort || 'latest';
    if (sort === 'popular') {
      posts.sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return b.score - a.score || b.commentCount - a.commentCount || b.createdAt.localeCompare(a.createdAt);
      });
    } else if (sort === 'discussed') {
      posts.sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return b.commentCount - a.commentCount || b.createdAt.localeCompare(a.createdAt);
      });
    } else {
      posts.sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return b.createdAt.localeCompare(a.createdAt);
      });
    }

    return posts;
  }

  async getPost(postId: string): Promise<Post> {
    const user = await requireActiveSessionUser();
    const client = getSupabaseClient();

    const { data, error } = await client
      .from('posts')
      .select(POST_SELECT)
      .eq('id', postId)
      .is('deleted_at', null)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) throw new Error('Discussion not found.');

    const [post] = await hydratePosts([data as unknown as RawPostRow], user.id);
    return post;
  }

  async createPost(input: PostInput): Promise<Post> {
    const user = await requireActiveSessionUser();
    const client = getSupabaseClient();

    const title = input.title.trim();
    const content = input.content.trim();
    const cleanJson = input.contentJson ? sanitizeRichTextDoc(input.contentJson) : null;
    const contentFormat: RichTextContentFormat = cleanJson
      ? 'rich_json'
      : input.contentFormat || 'markdown';
    const tags = Array.isArray(input.tags) ? input.tags.slice(0, 5) : [];

    const { data, error } = await client
      .from('posts')
      .insert({
        author_id: user.id,
        category_id: input.categoryId,
        title,
        content,
        content_format: contentFormat,
        content_json: cleanJson,
        tags,
        image_url: input.imageUrl?.trim() || null,
        link_url: input.linkUrl?.trim() || null,
        status: input.isDraft ? 'draft' : 'published',
      })
      .select(POST_SELECT)
      .single();

    if (error || !data) throw new Error(error?.message || 'Could not create discussion.');

    const mediaIds = Array.isArray(input.mediaAttachmentIds)
      ? input.mediaAttachmentIds.filter((id) => typeof id === 'string' && id.trim())
      : [];
    if (mediaIds.length > 0) {
      await client
        .from('media_attachments')
        .update({ post_id: data.id })
        .in('id', mediaIds)
        .eq('uploader_id', user.id);
    }

    const [post] = await hydratePosts([data as unknown as RawPostRow], user.id);
    return post;
  }

  async updatePost(postId: string, input: PostInput): Promise<Post> {
    const user = await requireActiveSessionUser();
    const client = getSupabaseClient();

    const cleanJson = input.contentJson ? sanitizeRichTextDoc(input.contentJson) : null;
    const contentFormat: RichTextContentFormat = cleanJson
      ? 'rich_json'
      : input.contentFormat || 'markdown';

    const { data, error } = await client
      .from('posts')
      .update({
        category_id: input.categoryId,
        title: input.title.trim(),
        content: input.content.trim(),
        content_format: contentFormat,
        content_json: cleanJson,
        tags: Array.isArray(input.tags) ? input.tags.slice(0, 5) : [],
        image_url: input.imageUrl?.trim() || null,
        link_url: input.linkUrl?.trim() || null,
        status: input.isDraft ? 'draft' : 'published',
        edited_at: new Date().toISOString(),
      })
      .eq('id', postId)
      .select(POST_SELECT)
      .single();

    if (error || !data) throw new Error(error?.message || 'Could not update discussion.');

    if (Array.isArray(input.mediaAttachmentIds)) {
      const keepIds = input.mediaAttachmentIds.filter((id) => typeof id === 'string' && id.trim());
      if (keepIds.length > 0) {
        await client
          .from('media_attachments')
          .update({ post_id: postId })
          .in('id', keepIds)
          .eq('uploader_id', user.id);
      }

      const { data: existingMedia } = await client
        .from('media_attachments')
        .select('id')
        .eq('post_id', postId)
        .eq('uploader_id', user.id);
      const removedIds = (existingMedia || [])
        .map((m) => m.id)
        .filter((mid) => !keepIds.includes(mid));
      if (removedIds.length > 0) {
        await client
          .from('media_attachments')
          .update({ post_id: null })
          .in('id', removedIds);
      }
    }

    const [post] = await hydratePosts([data as unknown as RawPostRow], user.id);
    return post;
  }

  async deletePost(postId: string): Promise<void> {
    await requireActiveSessionUser();
    const client = getSupabaseClient();

    const { error } = await client.rpc('soft_delete_post', { target_post_id: postId });
    if (error) throw new Error(error.message);
  }

  async votePost(postId: string, voteType: VoteValue) {
    const user = await requireActiveSessionUser();
    const client = getSupabaseClient();

    if (voteType === 0) {
      const { error } = await client
        .from('votes')
        .delete()
        .eq('user_id', user.id)
        .eq('post_id', postId);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await client.from('votes').upsert(
        {
          user_id: user.id,
          target_type: 'post',
          post_id: postId,
          comment_id: null,
          vote_type: voteType,
        },
        { onConflict: 'user_id,post_id' }
      );
      if (error) throw new Error(error.message);
    }

    const { data: votes, error: countErr } = await client
      .from('votes')
      .select('user_id, vote_type')
      .eq('post_id', postId);
    if (countErr) throw new Error(countErr.message);

    let upvotes = 0;
    let downvotes = 0;
    let score = 0;
    let userVote: VoteValue = 0;
    for (const v of votes || []) {
      if (v.vote_type === 1) upvotes += 1;
      if (v.vote_type === -1) downvotes += 1;
      score += v.vote_type;
      if (v.user_id === user.id) userVote = (v.vote_type === 1 ? 1 : -1) as VoteValue;
    }

    return { score, upvotes, downvotes, userVote };
  }

  async toggleBookmark(postId: string): Promise<{ isBookmarked: boolean }> {
    const user = await requireActiveSessionUser();
    const client = getSupabaseClient();

    const { data: existing, error: selErr } = await client
      .from('bookmarks')
      .select('id')
      .eq('user_id', user.id)
      .eq('post_id', postId)
      .maybeSingle();

    if (selErr) throw new Error(selErr.message);

    if (existing) {
      const { error } = await client.from('bookmarks').delete().eq('id', existing.id);
      if (error) throw new Error(error.message);
      return { isBookmarked: false };
    }

    const { error } = await client.from('bookmarks').insert({
      user_id: user.id,
      post_id: postId,
    });
    if (error) throw new Error(error.message);
    return { isBookmarked: true };
  }

  async reportPost(postId: string, reason: string): Promise<void> {
    const user = await requireActiveSessionUser();
    const client = getSupabaseClient();

    const { error } = await client.from('reports').insert({
      reporter_id: user.id,
      target_type: 'post',
      post_id: postId,
      comment_id: null,
      reason: reason.trim(),
    });
    if (error) throw new Error(error.message);
  }

  async syncMediaSession(): Promise<void> {
    await authorizedApiFetch('/api/media/session', { method: 'POST' }).catch(() => undefined);
  }

  async clearMediaSession(): Promise<void> {
    await fetch('/api/media/session', {
      method: 'DELETE',
      credentials: 'include',
    }).catch(() => undefined);
  }

  async uploadImage(dataUrl: string): Promise<{ url: string }> {
    await requireActiveSessionUser();
    const response = await edgeFunctionFetch('media-drive', '?action=upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl }),
    });

    const payload = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
    if (!response.ok || !payload.url) {
      throw new Error(payload.error || 'Could not upload image to Google Drive.');
    }
    return { url: payload.url };
  }

  async uploadMedia(file: File, onProgress?: (percent: number) => void): Promise<MediaAttachment> {
    await requireActiveSessionUser();
    const mimeType = file.type || 'application/octet-stream';
    const initRes = await edgeFunctionFetch('media-drive', '?action=init-upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: file.name,
        mimeType,
        fileSize: file.size,
      }),
    });

    const initData = (await initRes.json().catch(() => ({}))) as { uploadUrl?: string; error?: string };
    if (!initRes.ok || !initData.uploadUrl) {
      throw new Error(initData.error || 'Failed to initiate upload.');
    }

    const driveFileId = await new Promise<string>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', initData.uploadUrl!);
      xhr.setRequestHeader('Content-Type', mimeType);

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && onProgress) {
          onProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const parsed = JSON.parse(xhr.responseText) as { id?: string };
            if (parsed.id) {
              resolve(parsed.id);
              return;
            }
          } catch {
            // fallback error below
          }
          reject(new Error('Upload finished without a Drive file ID.'));
        } else {
          reject(new Error(`Google Drive rejected upload (status ${xhr.status}).`));
        }
      };

      xhr.onerror = () => reject(new Error('Network error while uploading to Google Drive.'));
      xhr.send(file);
    });

    const completeRes = await edgeFunctionFetch('media-drive', '?action=complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        driveFileId,
        fileName: file.name,
        mimeType,
      }),
    });

    const completeData = (await completeRes.json().catch(() => ({}))) as {
      media?: MediaAttachment;
      error?: string;
    };
    if (!completeRes.ok || !completeData.media) {
      throw new Error(completeData.error || 'Could not finalize uploaded media.');
    }

    if (onProgress) onProgress(100);
    return completeData.media;
  }

  async deleteMedia(mediaId: string): Promise<void> {
    await requireActiveSessionUser();
    const res = await edgeFunctionFetch('media-drive', `?id=${encodeURIComponent(mediaId)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(body.error || 'Could not delete media attachment.');
    }
  }

  async getComments(postId: string): Promise<CommentItem[]> {
    const user = await requireActiveSessionUser();
    const client = getSupabaseClient();

    const { data, error } = await client
      .from('comments')
      .select(COMMENT_SELECT)
      .eq('post_id', postId)
      .order('created_at', { ascending: true });

    if (error) throw new Error(error.message);
    return hydrateComments((data || []) as unknown as RawCommentRow[], user.id);
  }

  async createComment(
    postId: string,
    content: string,
    parentCommentId: string | null = null
  ): Promise<CommentItem> {
    const user = await requireActiveSessionUser();
    const client = getSupabaseClient();

    const { data: postRow, error: postErr } = await client
      .from('posts')
      .select('id, author_id, title, is_locked, status, deleted_at')
      .eq('id', postId)
      .maybeSingle();

    if (postErr) throw new Error(postErr.message);
    if (!postRow || postRow.deleted_at || postRow.status !== 'published') {
      throw new Error('Post not found.');
    }
    if (postRow.is_locked) {
      throw new Error('This discussion is locked and no longer accepts new replies.');
    }

    let parentAuthorId: string | null = null;
    if (parentCommentId) {
      const { data: allComments, error: cErr } = await client
        .from('comments')
        .select('id, parent_comment_id, author_id')
        .eq('post_id', postId);
      if (cErr) throw new Error(cErr.message);

      const commentMap = new Map((allComments || []).map((c) => [c.id, c]));
      const parent = commentMap.get(parentCommentId);
      if (!parent) throw new Error('Parent comment not found in this discussion.');

      let depth = 0;
      let cursor: string | null = parentCommentId;
      while (cursor && depth < 10) {
        depth += 1;
        cursor = commentMap.get(cursor)?.parent_comment_id ?? null;
      }
      if (depth >= 3) {
        throw new Error('Replies are limited to 3 nesting levels.');
      }
      parentAuthorId = parent.author_id;
    }

    const { data: inserted, error: insErr } = await client
      .from('comments')
      .insert({
        post_id: postId,
        author_id: user.id,
        parent_comment_id: parentCommentId,
        content: content.trim(),
      })
      .select(COMMENT_SELECT)
      .single();

    if (insErr || !inserted) throw new Error(insErr?.message || 'Could not post reply.');

    if (parentCommentId && parentAuthorId && parentAuthorId !== user.id) {
      await client.from('notifications').insert({
        recipient_id: parentAuthorId,
        actor_id: user.id,
        type: 'reply_comment',
        reference_id: postId,
        message: `${user.display_name} replied to your comment on "${postRow.title}"`,
      });
    } else if (!parentCommentId && postRow.author_id !== user.id) {
      await client.from('notifications').insert({
        recipient_id: postRow.author_id,
        actor_id: user.id,
        type: 'reply_post',
        reference_id: postId,
        message: `${user.display_name} commented on "${postRow.title}"`,
      });
    }

    const [comment] = await hydrateComments([inserted as unknown as RawCommentRow], user.id);
    return comment;
  }

  async updateComment(commentId: string, content: string): Promise<CommentItem> {
    const user = await requireActiveSessionUser();
    const client = getSupabaseClient();

    const { data, error } = await client
      .from('comments')
      .update({
        content: content.trim(),
        edited_at: new Date().toISOString(),
      })
      .eq('id', commentId)
      .select(COMMENT_SELECT)
      .single();

    if (error || !data) throw new Error(error?.message || 'Could not update comment.');

    const [comment] = await hydrateComments([data as unknown as RawCommentRow], user.id);
    return comment;
  }

  async deleteComment(commentId: string): Promise<{ softDeleted: boolean; comment?: CommentItem }> {
    const user = await requireActiveSessionUser();
    const client = getSupabaseClient();

    const { data: children, error: childErr } = await client
      .from('comments')
      .select('id')
      .eq('parent_comment_id', commentId)
      .limit(1);

    if (childErr) throw new Error(childErr.message);

    const hasChildren = (children?.length ?? 0) > 0;

    if (!hasChildren && user.role === 'admin') {
      const { error: delErr } = await client.from('comments').delete().eq('id', commentId);
      if (delErr) throw new Error(delErr.message);
      return { softDeleted: false };
    }

    const { data: updated, error: updErr } = await client
      .from('comments')
      .update({
        deleted_at: new Date().toISOString(),
        content: '[Comment removed]',
      })
      .eq('id', commentId)
      .select(COMMENT_SELECT)
      .single();

    if (updErr || !updated) throw new Error(updErr?.message || 'Could not delete comment.');

    if (hasChildren) {
      const [comment] = await hydrateComments([updated as unknown as RawCommentRow], user.id);
      return { softDeleted: true, comment };
    }

    return { softDeleted: false };
  }

  async voteComment(commentId: string, voteType: VoteValue) {
    const user = await requireActiveSessionUser();
    const client = getSupabaseClient();

    if (voteType === 0) {
      const { error } = await client
        .from('votes')
        .delete()
        .eq('user_id', user.id)
        .eq('comment_id', commentId);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await client.from('votes').upsert(
        {
          user_id: user.id,
          target_type: 'comment',
          post_id: null,
          comment_id: commentId,
          vote_type: voteType,
        },
        { onConflict: 'user_id,comment_id' }
      );
      if (error) throw new Error(error.message);
    }

    const { data: votes, error: countErr } = await client
      .from('votes')
      .select('user_id, vote_type')
      .eq('comment_id', commentId);
    if (countErr) throw new Error(countErr.message);

    let upvotes = 0;
    let downvotes = 0;
    let score = 0;
    let userVote: VoteValue = 0;
    for (const v of votes || []) {
      if (v.vote_type === 1) upvotes += 1;
      if (v.vote_type === -1) downvotes += 1;
      score += v.vote_type;
      if (v.user_id === user.id) userVote = (v.vote_type === 1 ? 1 : -1) as VoteValue;
    }

    return { score, upvotes, downvotes, userVote };
  }

  async reportComment(commentId: string, reason: string): Promise<void> {
    const user = await requireActiveSessionUser();
    const client = getSupabaseClient();

    const { error } = await client.from('reports').insert({
      reporter_id: user.id,
      target_type: 'comment',
      post_id: null,
      comment_id: commentId,
      reason: reason.trim(),
    });
    if (error) throw new Error(error.message);
  }

  async getProfile(username: string): Promise<PublicProfileData> {
    const viewer = await requireActiveSessionUser();
    const client = getSupabaseClient();

    const { data: profile, error: profErr } = await client
      .from('profiles')
      .select('id, username, display_name, avatar_url, avatar_color, bio, role, status, created_at')
      .ilike('username', username.trim())
      .maybeSingle();

    if (profErr) throw new Error(profErr.message);
    if (!profile) throw new Error('User profile not found.');

    const [postsRes, commentsRes] = await Promise.all([
      client
        .from('posts')
        .select(POST_SELECT)
        .eq('author_id', profile.id)
        .eq('status', 'published')
        .is('deleted_at', null)
        .order('created_at', { ascending: false }),
      client
        .from('comments')
        .select('id, post_id, content, created_at, post:posts!comments_post_id_fkey(title, status, deleted_at)')
        .eq('author_id', profile.id)
        .is('deleted_at', null)
        .order('created_at', { ascending: false }),
    ]);

    if (postsRes.error) throw new Error(postsRes.error.message);
    if (commentsRes.error) throw new Error(commentsRes.error.message);

    const allAuthorPosts = await hydratePosts((postsRes.data || []) as unknown as RawPostRow[], viewer.id);
    const allAuthorComments = (commentsRes.data || []).filter((c) => {
      const post = unwrapOne(
        c.post as unknown as { title: string; status: string; deleted_at: string | null } | null
      );
      return post && post.status === 'published' && !post.deleted_at;
    });

    const authorPostIds = allAuthorPosts.map((p) => p.id);
    const authorCommentIds = allAuthorComments.map((c) => c.id);

    let karmaScore = allAuthorPosts.reduce((sum, p) => sum + p.score, 0);
    if (authorCommentIds.length > 0) {
      const { data: commentVotes, error: cvErr } = await client
        .from('votes')
        .select('vote_type')
        .in('comment_id', authorCommentIds);
      if (cvErr) throw new Error(cvErr.message);
      karmaScore += (commentVotes || []).reduce((sum, v) => sum + v.vote_type, 0);
    } else if (authorPostIds.length === 0) {
      karmaScore = 0;
    }

    return {
      profile: {
        id: profile.id,
        username: profile.username,
        displayName: profile.display_name,
        avatarUrl: profile.avatar_url,
        avatarColor: profile.avatar_color,
        bio: profile.bio,
        role: profile.role,
        isDemo: false,
        createdAt: profile.created_at,
        totalPosts: allAuthorPosts.length,
        totalComments: allAuthorComments.length,
        karmaScore,
      },
      recentPosts: allAuthorPosts.slice(0, 10),
      recentComments: allAuthorComments.slice(0, 10).map((c) => {
        const post = unwrapOne(c.post as unknown as { title: string } | null);
        return {
          id: c.id,
          postId: c.post_id,
          postTitle: post?.title || 'Discussion',
          content: c.content,
          createdAt: c.created_at,
        };
      }),
    };
  }

  async updateMyProfile(input: { displayName: string; bio: string; avatarColor: string }): Promise<AuthUser> {
    const user = await requireActiveSessionUser();
    const client = getSupabaseClient();

    const displayName = input.displayName.trim();
    const bio = input.bio.trim();
    const avatarColor = input.avatarColor.trim();

    if (displayName.length < 2 || displayName.length > 50) {
      throw new Error('Display name must be between 2 and 50 characters.');
    }
    if (bio.length > 300) {
      throw new Error('Bio must be 300 characters or fewer.');
    }
    if (!/^#[0-9A-Fa-f]{6}$/.test(avatarColor)) {
      throw new Error('Avatar color must be a valid hex color.');
    }

    const { data, error } = await client
      .from('profiles')
      .update({
        display_name: displayName,
        bio,
        avatar_color: avatarColor,
      })
      .eq('id', user.id)
      .select('id, username, display_name, avatar_url, avatar_color, bio, role, status, created_at')
      .single();

    if (error || !data) throw new Error(error?.message || 'Could not update profile.');
    return toAuthUser(data as RawProfileRow);
  }

  async getNotifications(): Promise<{ notifications: NotificationItem[]; unreadCount: number }> {
    const user = await requireActiveSessionUser();
    const client = getSupabaseClient();

    const { data, error } = await client
      .from('notifications')
      .select(`
        id, type, reference_id, message, is_read, created_at,
        actor:profiles!notifications_actor_id_fkey(username, display_name, avatar_url, avatar_color)
      `)
      .eq('recipient_id', user.id)
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) throw new Error(error.message);

    const notifications: NotificationItem[] = (data || []).map((n) => {
      const actor = unwrapOne(
        n.actor as unknown as {
          username: string;
          display_name: string;
          avatar_url: string | null;
          avatar_color: string;
        } | null
      );
      return {
        id: n.id,
        type: n.type,
        referenceId: n.reference_id,
        message: n.message,
        isRead: n.is_read,
        createdAt: n.created_at,
        actorUsername: actor?.username || null,
        actorDisplayName: actor?.display_name || null,
        actorAvatarUrl: actor?.avatar_url || null,
        actorAvatarColor: actor?.avatar_color || null,
      };
    });

    const unreadCount = notifications.filter((n) => !n.isRead).length;
    return { notifications, unreadCount };
  }

  async markNotificationRead(id: string): Promise<void> {
    const user = await requireActiveSessionUser();
    const client = getSupabaseClient();

    const { error } = await client
      .from('notifications')
      .update({ is_read: true })
      .eq('id', id)
      .eq('recipient_id', user.id);
    if (error) throw new Error(error.message);
  }

  async markAllNotificationsRead(): Promise<void> {
    const user = await requireActiveSessionUser();
    const client = getSupabaseClient();

    const { error } = await client
      .from('notifications')
      .update({ is_read: true })
      .eq('recipient_id', user.id)
      .eq('is_read', false);
    if (error) throw new Error(error.message);
  }

  async getAdminOverview(): Promise<AdminOverview> {
    const user = await requireActiveSessionUser();
    if (user.role !== 'admin') throw new Error('Administrator access required.');
    const client = getSupabaseClient();

    const [membersRes, postsRes, commentsRes, categoriesRes, reportsRes, noticeRes] = await Promise.all([
      client.from('profiles').select('id', { count: 'exact', head: true }).eq('status', 'active'),
      client
        .from('posts')
        .select(POST_SELECT)
        .eq('status', 'published')
        .is('deleted_at', null)
        .order('is_pinned', { ascending: false })
        .order('created_at', { ascending: false }),
      client.from('comments').select('id', { count: 'exact', head: true }).is('deleted_at', null),
      client.from('categories').select('id, slug, name, description, sort_order, created_at').order('sort_order').order('name'),
      client
        .from('reports')
        .select(`
          id, target_type, post_id, comment_id, reason, status, created_at,
          reporter:profiles!reports_reporter_id_fkey(username, display_name),
          post:posts!reports_post_id_fkey(title),
          comment:comments!reports_comment_id_fkey(content, post_id)
        `)
        .order('created_at', { ascending: false }),
      client.from('forum_settings').select('value').eq('key', 'community_notice').maybeSingle(),
    ]);

    if (membersRes.error) throw new Error(membersRes.error.message);
    if (postsRes.error) throw new Error(postsRes.error.message);
    if (commentsRes.error) throw new Error(commentsRes.error.message);
    if (categoriesRes.error) throw new Error(categoriesRes.error.message);
    if (reportsRes.error) throw new Error(reportsRes.error.message);
    if (noticeRes.error) throw new Error(noticeRes.error.message);

    const posts = await hydratePosts((postsRes.data || []) as unknown as RawPostRow[], user.id);

    const countByCat = new Map<string, number>();
    for (const p of posts) {
      countByCat.set(p.category.id, (countByCat.get(p.category.id) || 0) + 1);
    }

    const categories: Category[] = (categoriesRes.data || []).map((c) => ({
      ...c,
      post_count: countByCat.get(c.id) || 0,
    }));

    const reports: ReportItem[] = (reportsRes.data || [])
      .map((r) => {
        const reporter = unwrapOne(
          r.reporter as unknown as { username: string; display_name: string } | null
        );
        const post = unwrapOne(r.post as unknown as { title: string } | null);
        const comment = unwrapOne(r.comment as unknown as { content: string; post_id: string } | null);
        const isPost = r.target_type === 'post';

        return {
          id: r.id,
          targetType: r.target_type,
          targetId: (isPost ? r.post_id : r.comment_id) || r.id,
          reason: r.reason,
          status: r.status,
          createdAt: r.created_at,
          reporterUsername: reporter?.username || 'deleted',
          reporterDisplayName: reporter?.display_name || 'Deleted Member',
          targetPreview: isPost ? (post?.title ?? null) : (comment?.content ?? null),
          postId: isPost ? r.post_id : (comment?.post_id ?? null),
        };
      })
      .sort((a, b) => {
        if (a.status === 'open' && b.status !== 'open') return -1;
        if (a.status !== 'open' && b.status === 'open') return 1;
        return b.createdAt.localeCompare(a.createdAt);
      });

    return {
      counts: {
        totalMembers: membersRes.count ?? 0,
        totalPosts: posts.length,
        totalComments: commentsRes.count ?? 0,
        totalReports: reports.length,
        openReports: reports.filter((r) => r.status === 'open').length,
      },
      posts,
      categories,
      reports,
      communityNotice: noticeRes.data?.value || '',
    };
  }

  async togglePinPost(postId: string, isPinned?: boolean): Promise<{ isPinned: boolean }> {
    const user = await requireActiveSessionUser();
    if (user.role !== 'admin') throw new Error('Administrator access required.');
    const client = getSupabaseClient();

    let nextPinned = isPinned;
    if (typeof nextPinned !== 'boolean') {
      const { data: current, error: getErr } = await client
        .from('posts')
        .select('is_pinned')
        .eq('id', postId)
        .single();
      if (getErr) throw new Error(getErr.message);
      nextPinned = !current.is_pinned;
    }

    const { error } = await client.from('posts').update({ is_pinned: nextPinned }).eq('id', postId);
    if (error) throw new Error(error.message);
    return { isPinned: nextPinned };
  }

  async toggleLockPost(postId: string, isLocked?: boolean): Promise<{ isLocked: boolean }> {
    const user = await requireActiveSessionUser();
    if (user.role !== 'admin') throw new Error('Administrator access required.');
    const client = getSupabaseClient();

    let nextLocked = isLocked;
    if (typeof nextLocked !== 'boolean') {
      const { data: current, error: getErr } = await client
        .from('posts')
        .select('is_locked')
        .eq('id', postId)
        .single();
      if (getErr) throw new Error(getErr.message);
      nextLocked = !current.is_locked;
    }

    const { error } = await client.from('posts').update({ is_locked: nextLocked }).eq('id', postId);
    if (error) throw new Error(error.message);
    return { isLocked: nextLocked };
  }

  async createCategory(name: string, description: string): Promise<Category> {
    const user = await requireActiveSessionUser();
    if (user.role !== 'admin') throw new Error('Administrator access required.');
    const client = getSupabaseClient();

    const trimmedName = name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 40) {
      throw new Error('Category name must be between 2 and 40 characters.');
    }

    const slug = getSlugFromName(trimmedName);
    if (!slug) throw new Error('Invalid category name.');

    const { data: maxRow } = await client
      .from('categories')
      .select('sort_order')
      .order('sort_order', { ascending: false })
      .limit(1)
      .maybeSingle();

    const { data, error } = await client
      .from('categories')
      .insert({
        slug,
        name: trimmedName,
        description: description.trim(),
        sort_order: (maxRow?.sort_order ?? 0) + 1,
      })
      .select('id, slug, name, description, sort_order, created_at')
      .single();

    if (error || !data) throw new Error(error?.message || 'Could not create category.');
    return { ...data, post_count: 0 };
  }

  async updateCategory(id: string, name: string, description: string): Promise<Category> {
    const user = await requireActiveSessionUser();
    if (user.role !== 'admin') throw new Error('Administrator access required.');
    const client = getSupabaseClient();

    const trimmedName = name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 40) {
      throw new Error('Category name must be between 2 and 40 characters.');
    }

    const slug = getSlugFromName(trimmedName);
    const { data, error } = await client
      .from('categories')
      .update({
        slug,
        name: trimmedName,
        description: description.trim(),
      })
      .eq('id', id)
      .select('id, slug, name, description, sort_order, created_at')
      .single();

    if (error || !data) throw new Error(error?.message || 'Could not update category.');
    return data;
  }

  async deleteCategory(id: string): Promise<void> {
    const user = await requireActiveSessionUser();
    if (user.role !== 'admin') throw new Error('Administrator access required.');
    const client = getSupabaseClient();

    const { count, error: cntErr } = await client
      .from('posts')
      .select('id', { count: 'exact', head: true })
      .eq('category_id', id);
    if (cntErr) throw new Error(cntErr.message);
    if ((count ?? 0) > 0) {
      throw new Error('Move or delete discussions in this category before deleting it.');
    }

    const { error } = await client.from('categories').delete().eq('id', id);
    if (error) throw new Error(error.message);
  }

  async updateReportStatus(id: string, status: 'open' | 'resolved' | 'dismissed'): Promise<void> {
    const user = await requireActiveSessionUser();
    if (user.role !== 'admin') throw new Error('Administrator access required.');
    const client = getSupabaseClient();

    const { error } = await client
      .from('reports')
      .update({
        status,
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', id);
    if (error) throw new Error(error.message);
  }

  async updateCommunityNotice(notice: string): Promise<string> {
    const user = await requireActiveSessionUser();
    if (user.role !== 'admin') throw new Error('Administrator access required.');
    const client = getSupabaseClient();

    const trimmed = notice.trim();
    if (trimmed.length > 500) {
      throw new Error('Community notice must be 500 characters or fewer.');
    }

    const { error } = await client
      .from('forum_settings')
      .upsert({ key: 'community_notice', value: trimmed }, { onConflict: 'key' });
    if (error) throw new Error(error.message);
    return trimmed;
  }

  async publishAnnouncement(title: string, content: string): Promise<{ postId: string }> {
    const user = await requireActiveSessionUser();
    if (user.role !== 'admin') throw new Error('Administrator access required.');
    const client = getSupabaseClient();

    const trimmedTitle = title.trim();
    const trimmedContent = content.trim();
    if (trimmedTitle.length < 3 || trimmedTitle.length > 180) {
      throw new Error('Announcement title must be between 3 and 180 characters.');
    }
    if (trimmedContent.length < 5 || trimmedContent.length > 10000) {
      throw new Error('Announcement content must be between 5 and 10,000 characters.');
    }

    const { data: cats, error: catErr } = await client
      .from('categories')
      .select('id, slug')
      .order('sort_order');
    if (catErr) throw new Error(catErr.message);

    const annCat = (cats || []).find((c) => c.slug === 'announcements') || (cats || [])[0];
    if (!annCat) throw new Error('No categories exist.');

    const { data: created, error: postErr } = await client
      .from('posts')
      .insert({
        author_id: user.id,
        category_id: annCat.id,
        title: trimmedTitle,
        content: trimmedContent,
        content_format: 'markdown',
        tags: ['announcement'],
        is_pinned: true,
        status: 'published',
      })
      .select('id')
      .single();

    if (postErr || !created) throw new Error(postErr?.message || 'Could not publish announcement.');

    const { data: members } = await client
      .from('profiles')
      .select('id')
      .eq('status', 'active')
      .neq('id', user.id);

    if (members && members.length > 0) {
      await client.from('notifications').insert(
        members.map((m) => ({
          recipient_id: m.id,
          actor_id: user.id,
          type: 'announcement',
          reference_id: created.id,
          message: `Announcement: ${trimmedTitle}`,
        }))
      );
    }

    return { postId: created.id };
  }

  async getAdminMembers(): Promise<AdminMemberItem[]> {
    const res = await this.queryAdminMembers({ page: 1, pageSize: 50 });
    return res.members;
  }

  async queryAdminMembers(params: AdminMemberListParams = {}): Promise<AdminMemberListResponse> {
    const user = await requireActiveSessionUser();
    if (user.role !== 'admin') throw new Error('Administrator access required.');

    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.sort) query.set('sort', params.sort);
    if (params.status) query.set('status', params.status);
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));

    const queryStr = query.toString();
    const res = await edgeFunctionFetch('admin-members', queryStr ? `?${queryStr}` : '');
    const payload = (await res.json().catch(() => ({}))) as Partial<AdminMemberListResponse> & {
      error?: string;
    };
    if (!res.ok || !payload.members || !payload.stats || !payload.pagination) {
      throw new Error(payload.error || 'Could not load members.');
    }
    return {
      members: payload.members,
      stats: payload.stats,
      pagination: payload.pagination,
    };
  }

  async checkUsernameAvailable(
    username: string
  ): Promise<{ available: boolean; normalized: string; message: string }> {
    const user = await requireActiveSessionUser();
    if (user.role !== 'admin') throw new Error('Administrator access required.');

    const normalized = username.trim().toLowerCase();
    const res = await edgeFunctionFetch(
      'admin-members',
      `?checkUsername=${encodeURIComponent(normalized)}`
    );
    const payload = (await res.json().catch(() => ({}))) as {
      available?: boolean;
      normalized?: string;
      message?: string;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(payload.error || 'Could not check username availability.');
    }
    return {
      available: Boolean(payload.available),
      normalized: payload.normalized || normalized,
      message: payload.message || (payload.available ? 'Username available.' : 'Username unavailable.'),
    };
  }

  async checkEmailAvailable(email: string): Promise<{ available: boolean; message: string }> {
    const user = await requireActiveSessionUser();
    if (user.role !== 'admin') throw new Error('Administrator access required.');

    const normalized = email.trim().toLowerCase();
    const res = await edgeFunctionFetch(
      'admin-members',
      `?checkEmail=${encodeURIComponent(normalized)}`
    );
    const payload = (await res.json().catch(() => ({}))) as {
      available?: boolean;
      message?: string;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(payload.error || 'Could not verify email availability.');
    }
    return {
      available: Boolean(payload.available),
      message: payload.message || (payload.available ? 'Email available.' : 'Email unavailable.'),
    };
  }

  async createMemberAccount(input: {
    email: string;
    password: string;
    username: string;
    displayName: string;
    requirePasswordChange?: boolean;
    avatarDataUrl?: string;
  }): Promise<AdminMemberItem> {
    const user = await requireActiveSessionUser();
    if (user.role !== 'admin') throw new Error('Administrator access required.');

    const res = await edgeFunctionFetch('admin-members', '', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      member?: AdminMemberItem;
      error?: string;
    };
    if (!res.ok || !payload.member) {
      throw new Error(payload.error || 'Could not create member account.');
    }
    return payload.member;
  }

  async updateMemberAccess(
    userId: string,
    updates: { displayName?: string; status?: 'active' | 'suspended'; role?: 'admin' | 'member' }
  ): Promise<AdminMemberItem> {
    const user = await requireActiveSessionUser();
    if (user.role !== 'admin') throw new Error('Administrator access required.');

    const res = await edgeFunctionFetch('admin-members', '', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, action: 'update_profile', ...updates }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      member?: AdminMemberItem;
      error?: string;
    };
    if (!res.ok || !payload.member) {
      throw new Error(payload.error || 'Could not update member account.');
    }
    return payload.member;
  }

  async resetMemberPassword(
    userId: string,
    newPassword: string,
    requirePasswordChange = true
  ): Promise<AdminMemberItem> {
    const user = await requireActiveSessionUser();
    if (user.role !== 'admin') throw new Error('Administrator access required.');

    const res = await edgeFunctionFetch('admin-members', '', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId,
        action: 'reset_password',
        newPassword,
        requirePasswordChange,
      }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      member?: AdminMemberItem;
      error?: string;
    };
    if (!res.ok || !payload.member) {
      throw new Error(payload.error || 'Could not reset member password.');
    }
    return payload.member;
  }

  async updateMemberAvatarByAdmin(userId: string, avatarDataUrl: string): Promise<AdminMemberItem> {
    const user = await requireActiveSessionUser();
    if (user.role !== 'admin') throw new Error('Administrator access required.');

    const res = await edgeFunctionFetch('admin-members', '', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, action: 'update_avatar', avatarDataUrl }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      member?: AdminMemberItem;
      error?: string;
    };
    if (!res.ok || !payload.member) {
      throw new Error(payload.error || 'Could not update member avatar.');
    }
    return payload.member;
  }

  async removeMemberAvatarByAdmin(userId: string): Promise<AdminMemberItem> {
    const user = await requireActiveSessionUser();
    if (user.role !== 'admin') throw new Error('Administrator access required.');

    const res = await edgeFunctionFetch('admin-members', '', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, action: 'remove_avatar' }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      member?: AdminMemberItem;
      error?: string;
    };
    if (!res.ok || !payload.member) {
      throw new Error(payload.error || 'Could not remove member avatar.');
    }
    return payload.member;
  }

  async startAdminMemberDeletion(
    targetUserId: string,
    confirmUsername: string
  ): Promise<{ job: DeletionJob; targetUsername: string }> {
    const user = await requireActiveSessionUser();
    if (user.role !== 'admin') throw new Error('Administrator access required.');

    const res = await edgeFunctionFetch('admin-members', '', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_start', targetUserId, confirmUsername }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      job?: DeletionJob;
      targetUsername?: string;
      error?: string;
    };
    if (!res.ok || !payload.job || !payload.targetUsername) {
      throw new Error(payload.error || 'Could not start member deletion.');
    }
    return { job: payload.job, targetUsername: payload.targetUsername };
  }

  async advanceAdminMemberDeletion(jobId: string, targetUserId: string): Promise<DeletionJob> {
    const user = await requireActiveSessionUser();
    if (user.role !== 'admin') throw new Error('Administrator access required.');

    const res = await edgeFunctionFetch('admin-members', '', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_advance', jobId, targetUserId }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      job?: DeletionJob;
      error?: string;
    };
    if (!res.ok || !payload.job) {
      throw new Error(payload.error || 'Could not advance member deletion.');
    }
    return payload.job;
  }

  async startAccountDeletion(
    password: string,
    confirmUsername: string
  ): Promise<{ job: DeletionJob; jobToken: string }> {
    await requireActiveSessionUser();
    const res = await edgeFunctionFetch('account-actions', '?action=delete-start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password, confirmUsername }),
    });

    const payload = (await res.json().catch(() => ({}))) as {
      job?: DeletionJob;
      jobToken?: string;
      error?: string;
    };
    if (!res.ok || !payload.job || !payload.jobToken) {
      throw new Error(payload.error || 'Could not initiate account deletion.');
    }
    return { job: payload.job, jobToken: payload.jobToken };
  }

  async advanceAccountDeletion(jobId: string, jobToken: string): Promise<DeletionJob> {
    const res = await edgeFunctionFetch('account-actions', '?action=delete-advance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId, jobToken }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      job?: DeletionJob;
      error?: string;
    };
    if (!res.ok || !payload.job) {
      throw new Error(payload.error || 'Could not advance account deletion.');
    }
    if (payload.job.status === 'completed') {
      await this.clearMediaSession().catch(() => undefined);
    }
    return payload.job;
  }

  async getAccountDeletionStatus(jobId: string, jobToken: string): Promise<DeletionJob> {
    const { url, anonKey } = getSupabaseConfig();
    const token = await getValidAccessToken().catch(() => null);
    const headers: Record<string, string> = {
      apikey: anonKey,
      'X-Deletion-Job-Token': jobToken,
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(
      `${url}/functions/v1/account-actions?action=delete-status&jobId=${encodeURIComponent(jobId)}`,
      { headers }
    );
    const payload = (await res.json().catch(() => ({}))) as {
      job?: DeletionJob;
      error?: string;
    };
    if (!res.ok || !payload.job) {
      throw new Error(payload.error || 'Could not retrieve deletion status.');
    }
    return payload.job;
  }

  async changeOwnPassword(currentPassword: string, newPassword: string): Promise<void> {
    await requireActiveSessionUser();
    const res = await edgeFunctionFetch('account-actions', '?action=password-changed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const payload = (await res.json().catch(() => ({}))) as { email?: string; error?: string };
    if (!res.ok || !payload.email) {
      throw new Error(payload.error || 'Could not update password.');
    }

    const client = getSupabaseClient();
    await client.auth.signInWithPassword({
      email: payload.email,
      password: newPassword,
    });
  }

  async uploadAvatar(dataUrl: string): Promise<{ avatarUrl: string; avatarPath: string }> {
    await requireActiveSessionUser();
    const res = await edgeFunctionFetch('account-actions', '?action=avatar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      avatarUrl?: string;
      avatarPath?: string;
      error?: string;
    };
    if (!res.ok || !payload.avatarUrl || !payload.avatarPath) {
      throw new Error(payload.error || 'Could not upload profile picture.');
    }
    return { avatarUrl: payload.avatarUrl, avatarPath: payload.avatarPath };
  }

  async removeAvatar(): Promise<void> {
    await requireActiveSessionUser();
    const res = await edgeFunctionFetch('account-actions', '?action=avatar', {
      method: 'DELETE',
    });
    const payload = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      throw new Error(payload.error || 'Could not remove profile picture.');
    }
  }
}
