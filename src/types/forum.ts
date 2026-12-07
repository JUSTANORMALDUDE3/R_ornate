export type UserRole = 'admin' | 'member';
export type AccountStatus = 'active' | 'suspended';
export type VoteValue = -1 | 0 | 1;
export type FeedSort = 'latest' | 'popular' | 'discussed';
export type RichTextContentFormat = 'plain' | 'markdown' | 'rich_json';

export interface RichTextMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface RichTextNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: RichTextNode[];
  marks?: RichTextMark[];
  text?: string;
}

export interface RichTextDoc {
  type: 'doc';
  content?: RichTextNode[];
}

export interface AuthUser {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  avatar_color: string;
  bio: string;
  role: UserRole;
  status: AccountStatus;
  must_change_password?: boolean;
  created_at: string;
}

export interface AuthorSummary {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  avatarColor: string;
  role: UserRole;
  isDemo: boolean;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  description: string;
  sort_order: number;
  created_at: string;
  post_count?: number;
}

export interface MediaAttachment {
  id: string;
  url: string;
  mediaKind: 'image' | 'video';
  fileName: string;
  mimeType: string;
  fileSize: number;
}

export interface Post {
  id: string;
  title: string;
  content: string;
  contentFormat?: RichTextContentFormat;
  contentJson?: RichTextDoc | null;
  tags: string[];
  imageUrl: string | null;
  linkUrl: string | null;
  media?: MediaAttachment[];
  isPinned: boolean;
  isLocked: boolean;
  isDraft: boolean;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  author: AuthorSummary;
  category: {
    id: string;
    name: string;
    slug: string;
  };
  upvotes: number;
  downvotes: number;
  score: number;
  userVote: VoteValue;
  commentCount: number;
  isBookmarked: boolean;
}

export interface CommentItem {
  id: string;
  postId: string;
  parentCommentId: string | null;
  content: string;
  isDeleted: boolean;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  author: AuthorSummary;
  upvotes: number;
  downvotes: number;
  score: number;
  userVote: VoteValue;
}

export interface NotificationItem {
  id: string;
  type: 'reply_post' | 'reply_comment' | 'post_interaction' | 'announcement';
  referenceId: string | null;
  message: string;
  isRead: boolean;
  createdAt: string;
  actorUsername: string | null;
  actorDisplayName: string | null;
  actorAvatarUrl?: string | null;
  actorAvatarColor: string | null;
}

export interface ForumStats {
  totalMembers: number;
  activeAccounts: number;
  totalPosts: number;
  totalComments: number;
  communityCreatedAt: string;
  communityNotice: string;
}

export interface SidebarPostItem {
  id: string;
  title: string;
  category_name: string;
  category_slug: string;
  score?: number;
  comment_count: number;
  last_activity_at?: string;
}

export interface ForumMeta {
  categories: Category[];
  stats: ForumStats;
  popularPosts: SidebarPostItem[];
  recentPosts: SidebarPostItem[];
}

export interface PublicProfileData {
  profile: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
    avatarColor: string;
    bio: string;
    role: UserRole;
    isDemo: boolean;
    createdAt: string;
    totalPosts: number;
    totalComments: number;
    karmaScore: number;
  };
  recentPosts: Post[];
  recentComments: Array<{
    id: string;
    postId: string;
    postTitle: string;
    content: string;
    createdAt: string;
  }>;
}

export interface ReportItem {
  id: string;
  targetType: 'post' | 'comment';
  targetId: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: string;
  reporterUsername: string;
  reporterDisplayName: string;
  targetPreview: string | null;
  postId: string | null;
}

export interface AdminMemberItem {
  id: string;
  email: string | null;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  avatarColor: string;
  role: UserRole;
  status: 'active' | 'pending' | 'suspended';
  mustChangePassword?: boolean;
  createdAt: string;
  lastSignInAt: string | null;
}

export interface AdminMemberListParams {
  search?: string;
  sort?: 'newest' | 'oldest' | 'alpha';
  status?: 'all' | 'active' | 'suspended';
  page?: number;
  pageSize?: number;
}

export interface AdminMemberListResponse {
  members: AdminMemberItem[];
  stats: {
    total: number;
    active: number;
    suspended: number;
    recent7d: number;
  };
  pagination: {
    page: number;
    pageSize: number;
    totalFiltered: number;
    totalPages: number;
  };
}

export interface AdminOverview {
  counts: {
    totalMembers: number;
    totalPosts: number;
    totalComments: number;
    totalReports: number;
    openReports: number;
  };
  posts: Post[];
  categories: Category[];
  reports: ReportItem[];
  communityNotice: string;
}

export interface PostInput {
  title: string;
  content: string;
  contentFormat?: RichTextContentFormat;
  contentJson?: RichTextDoc | null;
  categoryId: string;
  tags: string[];
  imageUrl: string | null;
  linkUrl: string | null;
  mediaAttachmentIds?: string[];
  isDraft: boolean;
}

export type DeletionStageState = 'pending' | 'active' | 'completed' | 'failed';

export interface DeletionStageInfo {
  step: number;
  label: string;
  state: DeletionStageState;
}

export interface DeletionJob {
  id: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  currentStage: number;
  completedStages: number;
  totalStages: number;
  progressPercent: number;
  stageLabel: string;
  stages: DeletionStageInfo[];
  errorCode: string | null;
  errorMessage: string | null;
  completedAt: string | null;
}
