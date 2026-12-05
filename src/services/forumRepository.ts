import type {
  AdminMemberItem,
  AdminOverview,
  AuthUser,
  Category,
  CommentItem,
  FeedSort,
  ForumMeta,
  MediaAttachment,
  NotificationItem,
  Post,
  PostInput,
  PublicProfileData,
  VoteValue,
} from '../types/forum';

export interface PostQueryParams {
  sort?: FeedSort;
  category?: string;
  q?: string;
  filter?: 'all' | 'saved' | 'mine' | 'drafts';
}

/**
 * Backend-agnostic repository contract for R/ornate.
 * Local Express+SQLite implements this today; Supabase can replace it in Phase 5
 * without rewriting UI components.
 */
export interface ForumRepository {
  // Auth
  login(username: string, password: string): Promise<AuthUser>;
  logout(): Promise<void>;
  getCurrentUser(): Promise<AuthUser | null>;

  // Forum metadata
  getForumMeta(): Promise<ForumMeta>;

  // Posts
  getPosts(params?: PostQueryParams): Promise<Post[]>;
  getPost(postId: string): Promise<Post>;
  createPost(input: PostInput): Promise<Post>;
  updatePost(postId: string, input: PostInput): Promise<Post>;
  deletePost(postId: string): Promise<void>;
  votePost(postId: string, voteType: VoteValue): Promise<{ score: number; upvotes: number; downvotes: number; userVote: VoteValue }>;
  toggleBookmark(postId: string): Promise<{ isBookmarked: boolean }>;
  reportPost(postId: string, reason: string): Promise<void>;
  uploadImage(dataUrl: string): Promise<{ url: string }>;
  uploadMedia?(file: File, onProgress?: (percent: number) => void): Promise<MediaAttachment>;
  deleteMedia?(mediaId: string): Promise<void>;
  syncMediaSession?(): Promise<void>;
  clearMediaSession?(): Promise<void>;

  // Comments
  getComments(postId: string): Promise<CommentItem[]>;
  createComment(postId: string, content: string, parentCommentId?: string | null): Promise<CommentItem>;
  updateComment(commentId: string, content: string): Promise<CommentItem>;
  deleteComment(commentId: string): Promise<{ softDeleted: boolean; comment?: CommentItem }>;
  voteComment(commentId: string, voteType: VoteValue): Promise<{ score: number; upvotes: number; downvotes: number; userVote: VoteValue }>;
  reportComment(commentId: string, reason: string): Promise<void>;

  // Profiles
  getProfile(username: string): Promise<PublicProfileData>;
  updateMyProfile(input: { displayName: string; bio: string; avatarColor: string }): Promise<AuthUser>;

  // Notifications
  getNotifications(): Promise<{ notifications: NotificationItem[]; unreadCount: number }>;
  markNotificationRead(id: string): Promise<void>;
  markAllNotificationsRead(): Promise<void>;

  // Admin
  getAdminOverview(): Promise<AdminOverview>;
  getAdminMembers?(): Promise<AdminMemberItem[]>;
  createMemberAccount?(input: {
    email: string;
    password: string;
    username: string;
    displayName: string;
    role?: 'admin' | 'member';
  }): Promise<AdminMemberItem>;
  updateMemberAccess?(
    userId: string,
    updates: { status?: 'active' | 'suspended'; role?: 'admin' | 'member' }
  ): Promise<AdminMemberItem>;
  togglePinPost(postId: string, isPinned?: boolean): Promise<{ isPinned: boolean }>;
  toggleLockPost(postId: string, isLocked?: boolean): Promise<{ isLocked: boolean }>;
  createCategory(name: string, description: string): Promise<Category>;
  updateCategory(id: string, name: string, description: string): Promise<Category>;
  deleteCategory(id: string): Promise<void>;
  updateReportStatus(id: string, status: 'open' | 'resolved' | 'dismissed'): Promise<void>;
  updateCommunityNotice(notice: string): Promise<string>;
  publishAnnouncement(title: string, content: string): Promise<{ postId: string }>;
}
