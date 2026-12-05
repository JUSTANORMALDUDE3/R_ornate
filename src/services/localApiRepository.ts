import { apiRequest, ApiError } from './apiClient';
import type { ForumRepository, PostQueryParams } from './forumRepository';
import type {
  AdminOverview,
  AuthUser,
  Category,
  CommentItem,
  ForumMeta,
  NotificationItem,
  Post,
  PostInput,
  PublicProfileData,
  VoteValue,
} from '../types/forum';

class LocalApiRepository implements ForumRepository {
  async login(username: string, password: string): Promise<AuthUser> {
    const data = await apiRequest<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    return data.user;
  }

  async logout(): Promise<void> {
    await apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  }

  async getCurrentUser(): Promise<AuthUser | null> {
    try {
      const data = await apiRequest<{ user: AuthUser }>('/api/auth/me');
      return data.user;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        return null;
      }
      throw err;
    }
  }

  async getForumMeta(): Promise<ForumMeta> {
    return apiRequest<ForumMeta>('/api/forum/meta');
  }

  async getPosts(params: PostQueryParams = {}): Promise<Post[]> {
    const search = new URLSearchParams();
    if (params.sort) search.set('sort', params.sort);
    if (params.category && params.category !== 'all') search.set('category', params.category);
    if (params.q) search.set('q', params.q);
    if (params.filter && params.filter !== 'all') search.set('filter', params.filter);
    const qs = search.toString();
    const data = await apiRequest<{ posts: Post[] }>(`/api/posts${qs ? `?${qs}` : ''}`);
    return data.posts;
  }

  async getPost(postId: string): Promise<Post> {
    const data = await apiRequest<{ post: Post }>(`/api/posts/${encodeURIComponent(postId)}`);
    return data.post;
  }

  async createPost(input: PostInput): Promise<Post> {
    const data = await apiRequest<{ post: Post }>('/api/posts', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.post;
  }

  async updatePost(postId: string, input: PostInput): Promise<Post> {
    const data = await apiRequest<{ post: Post }>(`/api/posts/${encodeURIComponent(postId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    return data.post;
  }

  async deletePost(postId: string): Promise<void> {
    await apiRequest<{ ok: boolean }>(`/api/posts/${encodeURIComponent(postId)}`, {
      method: 'DELETE',
    });
  }

  async votePost(postId: string, voteType: VoteValue) {
    return apiRequest<{ score: number; upvotes: number; downvotes: number; userVote: VoteValue }>(
      `/api/posts/${encodeURIComponent(postId)}/vote`,
      {
        method: 'POST',
        body: JSON.stringify({ voteType }),
      }
    );
  }

  async toggleBookmark(postId: string) {
    return apiRequest<{ isBookmarked: boolean }>(
      `/api/posts/${encodeURIComponent(postId)}/bookmark`,
      { method: 'POST' }
    );
  }

  async reportPost(postId: string, reason: string): Promise<void> {
    await apiRequest<{ ok: boolean }>(`/api/posts/${encodeURIComponent(postId)}/report`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  async uploadImage(dataUrl: string): Promise<{ url: string }> {
    return apiRequest<{ url: string }>('/api/uploads/image', {
      method: 'POST',
      body: JSON.stringify({ dataUrl }),
    });
  }

  async getComments(postId: string): Promise<CommentItem[]> {
    const data = await apiRequest<{ comments: CommentItem[] }>(
      `/api/posts/${encodeURIComponent(postId)}/comments`
    );
    return data.comments;
  }

  async createComment(
    postId: string,
    content: string,
    parentCommentId: string | null = null
  ): Promise<CommentItem> {
    const data = await apiRequest<{ comment: CommentItem }>(
      `/api/posts/${encodeURIComponent(postId)}/comments`,
      {
        method: 'POST',
        body: JSON.stringify({ content, parentCommentId }),
      }
    );
    return data.comment;
  }

  async updateComment(commentId: string, content: string): Promise<CommentItem> {
    const data = await apiRequest<{ comment: CommentItem }>(
      `/api/comments/${encodeURIComponent(commentId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ content }),
      }
    );
    return data.comment;
  }

  async deleteComment(commentId: string) {
    return apiRequest<{ softDeleted: boolean; comment?: CommentItem }>(
      `/api/comments/${encodeURIComponent(commentId)}`,
      { method: 'DELETE' }
    );
  }

  async voteComment(commentId: string, voteType: VoteValue) {
    return apiRequest<{ score: number; upvotes: number; downvotes: number; userVote: VoteValue }>(
      `/api/comments/${encodeURIComponent(commentId)}/vote`,
      {
        method: 'POST',
        body: JSON.stringify({ voteType }),
      }
    );
  }

  async reportComment(commentId: string, reason: string): Promise<void> {
    await apiRequest<{ ok: boolean }>(`/api/comments/${encodeURIComponent(commentId)}/report`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  async getProfile(username: string): Promise<PublicProfileData> {
    return apiRequest<PublicProfileData>(`/api/profiles/${encodeURIComponent(username)}`);
  }

  async updateMyProfile(input: { displayName: string; bio: string; avatarColor: string }): Promise<AuthUser> {
    const data = await apiRequest<{ user: AuthUser }>('/api/profiles/me', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    return data.user;
  }

  async getNotifications() {
    return apiRequest<{ notifications: NotificationItem[]; unreadCount: number }>('/api/notifications');
  }

  async markNotificationRead(id: string): Promise<void> {
    await apiRequest<{ ok: boolean }>(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: 'POST',
    });
  }

  async markAllNotificationsRead(): Promise<void> {
    await apiRequest<{ ok: boolean }>('/api/notifications/read-all', { method: 'POST' });
  }

  async getAdminOverview(): Promise<AdminOverview> {
    return apiRequest<AdminOverview>('/api/admin/overview');
  }

  async togglePinPost(postId: string, isPinned?: boolean) {
    return apiRequest<{ isPinned: boolean }>(`/api/admin/posts/${encodeURIComponent(postId)}/pin`, {
      method: 'PATCH',
      body: JSON.stringify({ isPinned }),
    });
  }

  async toggleLockPost(postId: string, isLocked?: boolean) {
    return apiRequest<{ isLocked: boolean }>(`/api/admin/posts/${encodeURIComponent(postId)}/lock`, {
      method: 'PATCH',
      body: JSON.stringify({ isLocked }),
    });
  }

  async createCategory(name: string, description: string): Promise<Category> {
    const data = await apiRequest<{ category: Category }>('/api/admin/categories', {
      method: 'POST',
      body: JSON.stringify({ name, description }),
    });
    return data.category;
  }

  async updateCategory(id: string, name: string, description: string): Promise<Category> {
    const data = await apiRequest<{ category: Category }>(
      `/api/admin/categories/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ name, description }),
      }
    );
    return data.category;
  }

  async deleteCategory(id: string): Promise<void> {
    await apiRequest<{ ok: boolean }>(`/api/admin/categories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }

  async updateReportStatus(id: string, status: 'open' | 'resolved' | 'dismissed'): Promise<void> {
    await apiRequest<{ ok: boolean }>(`/api/admin/reports/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }

  async updateCommunityNotice(notice: string): Promise<string> {
    const data = await apiRequest<{ communityNotice: string }>('/api/admin/notice', {
      method: 'PUT',
      body: JSON.stringify({ notice }),
    });
    return data.communityNotice;
  }

  async publishAnnouncement(title: string, content: string): Promise<{ postId: string }> {
    return apiRequest<{ postId: string }>('/api/admin/announcements', {
      method: 'POST',
      body: JSON.stringify({ title, content }),
    });
  }
}

export const localApiRepository = new LocalApiRepository();
export const forumRepository: ForumRepository = localApiRepository;
