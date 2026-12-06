import type {
  AdminMemberItem,
  AdminMemberListParams,
  AdminMemberListResponse,
  AdminOverview,
  AuthUser,
  Category,
  CommentItem,
  DeletionJob,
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

  // Avatar & Password Security
  uploadAvatar?(dataUrl: string): Promise<{ avatarUrl: string; avatarPath: string }>;
  removeAvatar?(): Promise<void>;
  changeOwnPassword?(currentPassword: string, newPassword: string): Promise<void>;

  // Account Deletion
  startAccountDeletion?(password: string, confirmUsername: string): Promise<{ job: DeletionJob; jobToken: string }>;
  advanceAccountDeletion?(jobId: string, jobToken: string): Promise<DeletionJob>;
  getAccountDeletionStatus?(jobId: string, jobToken: string): Promise<DeletionJob>;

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

  // Admin User Management
  getAdminOverview(): Promise<AdminOverview>;
  getAdminMembers?(): Promise<AdminMemberItem[]>;
  queryAdminMembers?(params?: AdminMemberListParams): Promise<AdminMemberListResponse>;
  checkUsernameAvailable?(username: string): Promise<{ available: boolean; normalized: string; message: string }>;
  checkEmailAvailable?(email: string): Promise<{ available: boolean; message: string }>;
  createMemberAccount?(input: {
    email: string;
    password: string;
    username: string;
    displayName: string;
    requirePasswordChange?: boolean;
    avatarDataUrl?: string;
  }): Promise<AdminMemberItem>;
  updateMemberAccess?(
    userId: string,
    updates: { displayName?: string; status?: 'active' | 'suspended'; role?: 'admin' | 'member' }
  ): Promise<AdminMemberItem>;
  resetMemberPassword?(
    userId: string,
    newPassword: string,
    requirePasswordChange?: boolean
  ): Promise<AdminMemberItem>;
  updateMemberAvatarByAdmin?(userId: string, avatarDataUrl: string): Promise<AdminMemberItem>;
  removeMemberAvatarByAdmin?(userId: string): Promise<AdminMemberItem>;
  startAdminMemberDeletion?(
    targetUserId: string,
    confirmUsername: string
  ): Promise<{ job: DeletionJob; targetUsername: string }>;
  advanceAdminMemberDeletion?(jobId: string, targetUserId: string): Promise<DeletionJob>;
  togglePinPost(postId: string, isPinned?: boolean): Promise<{ isPinned: boolean }>;
  toggleLockPost(postId: string, isLocked?: boolean): Promise<{ isLocked: boolean }>;
  createCategory(name: string, description: string): Promise<Category>;
  updateCategory(id: string, name: string, description: string): Promise<Category>;
  deleteCategory(id: string): Promise<void>;
  updateReportStatus(id: string, status: 'open' | 'resolved' | 'dismissed'): Promise<void>;
  updateCommunityNotice(notice: string): Promise<string>;
  publishAnnouncement(title: string, content: string): Promise<{ postId: string }>;
}
