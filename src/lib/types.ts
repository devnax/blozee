import type { BlogCategory, PostTemplateType, PostType, PostVisibility } from './constants';

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  displayName: string;
  photoUrl: string;
  bannerUrl: string;
  bio: string;
  skills?: string[];
  websiteUrl: string;
  twitterUrl: string;
  githubUrl: string;
  linkedinUrl: string;
  authProvider: 'email' | 'google';
  emailVerified: boolean;
  mfaEnabled: boolean;
  pushNotificationsEnabled: boolean;
  isAdmin?: boolean;
  isSuspended?: boolean;
  followersCount?: number;
  followingCount?: number;
  createdAt: string;
}

export interface AuthorPublicProfile {
  id: number;
  username: string;
  displayName: string;
  photoUrl: string;
  bannerUrl: string;
  bio: string;
  skills?: string[];
  websiteUrl: string;
  twitterUrl: string;
  githubUrl: string;
  linkedinUrl: string;
  emailVerified: boolean;
  followersCount: number;
  followingCount: number;
  postsCount: number;
  followedByMe: boolean;
  followsViewerBack?: boolean;
  createdAt?: string;
  totalViews?: number;
  totalLikes?: number;
  totalComments?: number;
}

export interface CarouselSlide {
  imageUrl: string;
  title?: string;
  caption?: string;
}

export interface GalleryPhoto {
  imageUrl: string;
  caption?: string;
}

export type PostMediaLayout =
  | 'grid'
  | 'featured'
  | 'columns'
  | 'stack'
  | 'carousel';

export interface PostMediaItem {
  url: string;
  kind: 'image' | 'video';
  name?: string;
  caption?: string;
}

export interface PostAudioItem {
  url: string;
  title?: string;
  name?: string;
}

export interface PostDocumentItem {
  url: string;
  name: string;
  mimeType?: string;
  sizeBytes?: number;
}

export type PostChartType = 'bar' | 'line' | 'pie' | 'doughnut';

export interface PostChartData {
  chartType: PostChartType;
  title?: string;
  labels: string[];
  values: number[];
}

export interface PostQuizQuestion {
  question: string;
  options: string[];
  mode?: 'single' | 'multiple';
  correctIndices: number[];
}

export interface PostQuizData {
  title?: string;
  mode: 'single' | 'multiple';
  questions: PostQuizQuestion[];
}

export interface PostQaItem {
  question: string;
  answer: string;
}

export interface PostComparisonItem {
  imageUrl: string;
  label?: string;
}

export interface ProductItem {
  imageUrl: string;
  title: string;
  price: string;
  originalPrice?: string;
  description?: string;
  productUrl?: string;
}

export interface JobPostData {
  jobTitle: string;
  subtitle?: string;
  company?: string;
  location?: string;
  jobType?: string;
  workMode?: string;
  salaryRange?: string;
  experienceLevel?: string;
  applyUrl?: string;
  applyEmail?: string;
  deadline?: string;
  descriptionMarkdown: string;
}

export interface PostTemplateData {
  // Legacy template fields
  slides?: CarouselSlide[];
  images?: GalleryPhoto[];
  pollQuestion?: string;
  pollOptions?: string[];
  quoteText?: string;
  quoteAuthor?: string;
  // Enhanced post template attachments
  media?: PostMediaItem[];
  mediaLayout?: PostMediaLayout;
  audio?: PostAudioItem | null;
  audios?: PostAudioItem[];
  documents?: PostDocumentItem[];
  chart?: PostChartData | null;
  quiz?: PostQuizData | null;
  qaItems?: PostQaItem[];
  comparison?: PostComparisonItem[];
  // Product template
  products?: ProductItem[];
  // Jobs template
  job?: JobPostData | null;
  // Course overview embedded template
  courseOverview?: {
    bodyText?: string;
    templateType?: PostTemplateType;
    templateData?: PostTemplateData;
  } | null;
}

export interface CourseTopicItem {
  id?: number;
  title: string;
  contentHtml: string;
  templateType: PostTemplateType;
  templateData: PostTemplateData;
  position: number;
}

export interface CourseLessonItem {
  id?: number;
  title: string;
  description: string;
  position: number;
  topics: CourseTopicItem[];
}

export type UserActivityType =
  | 'search'
  | 'view_post'
  | 'like_post'
  | 'comment_post'
  | 'visit_profile';

export interface UserActivityItem {
  id: number;
  type: UserActivityType;
  queryText: string;
  targetType: string;
  targetId: number | null;
  targetSlug: string;
  targetTitle: string;
  targetUrl: string;
  createdAt: string;
}

export interface UserJobApplicationItem {
  id: number;
  postId: number;
  fullName: string;
  email: string;
  portfolioUrl: string;
  resumeUrl: string;
  coverNote: string;
  status: string;
  createdAt: string;
  post: BlogPost;
}

export interface PollVoteSummary {
  counts: number[];
  totalVotes: number;
  myVoteIndex: number | null;
}

export interface EmbeddedOriginalPost {
  id: number;
  slug: string;
  authorId: number;
  authorUsername: string;
  authorName: string;
  authorPhoto: string;
  title: string;
  subtitle: string;
  contentHtml?: string;
  excerpt: string;
  coverImage: string;
  category: BlogCategory;
  tags: string[];
  type?: PostType;
  templateType: PostTemplateType;
  templateData: PostTemplateData;
  courseLessons?: CourseLessonItem[];
  pollResults?: PollVoteSummary | null;
  publishedAt: string;
}

export interface TrendingWriter {
  id: number;
  username: string;
  displayName: string;
  photoUrl: string;
  bio: string;
  skills: string[];
  emailVerified: boolean;
  followersCount: number;
  postsCount: number;
  totalViews: number;
  followedByMe: boolean;
}

export interface UserPublicProfileBundle {
  profile: AuthorPublicProfile;
  posts: BlogPost[];
  reposts: BlogPost[];
  followers: FollowConnectionUser[];
  following: FollowConnectionUser[];
}

export interface FollowConnectionUser {
  id: number;
  username: string;
  displayName: string;
  photoUrl: string;
  bio: string;
  emailVerified: boolean;
  followersCount: number;
  followingCount: number;
  postsCount: number;
  followedByMe: boolean;
  followsViewerBack: boolean;
  followedAt: string;
  latestPostSlug: string | null;
  latestPostTitle: string | null;
}

export interface BlogPost {
  id: number;
  slug: string;
  authorId: number;
  authorUsername?: string;
  authorName: string;
  authorPhoto: string;
  authorBio?: string;
  authorFollowersCount?: number;
  authorFollowedByMe?: boolean;
  title: string;
  subtitle: string;
  contentType?: 'text' | 'markdown';
  content?: string;
  contentHtml: string;
  excerpt: string;
  coverImage: string;
  category: BlogCategory;
  tags: string[];
  status: 'draft' | 'published';
  visibility?: PostVisibility;
  allowedUserIds?: number[];
  scheduledAt?: string | null;
  mentions?: string[];
  type?: PostType;
  templateType?: PostTemplateType;
  templateData?: PostTemplateData;
  courseLessons?: CourseLessonItem[];
  pollResults?: PollVoteSummary | null;
  repostOfId?: number | null;
  repostedPost?: EmbeddedOriginalPost | null;
  viewsCount: number;
  likesCount: number;
  commentsCount: number;
  repostsCount: number;
  likedByMe?: boolean;
  savedByMe?: boolean;
  repostedByMe?: boolean;
  jobAppliedByMe?: boolean;
  enrolledByMe?: boolean;
  enrollmentsCount?: number;
  repostedAt?: string;
  publishedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface PostComment {
  id: number;
  postId: number;
  parentId: number | null;
  authorId: number;
  authorUsername?: string;
  authorName: string;
  authorPhoto: string;
  authorFollowersCount?: number;
  body: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'gif' | '';
  createdAt: string;
  updatedAt: string;
}

export interface DailyStatPoint {
  dateKey: string;
  views: number;
  likes: number;
  comments: number;
}

export interface CategoryBreakdown {
  category: string;
  posts: number;
  views: number;
  likes: number;
  comments: number;
}

export interface AnalyticsSummary {
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  publishedCount: number;
  draftCount: number;
  engagementRate: number;
  dailySeries: DailyStatPoint[];
  categoryBreakdown: CategoryBreakdown[];
  posts: BlogPost[];
}

export interface UserNotification {
  id: number;
  recipientId: number;
  actorId: number;
  actorUsername?: string;
  actorName: string;
  actorPhoto: string;
  type: 'like' | 'comment' | 'follow' | 'repost';
  postId: number | null;
  postSlug?: string;
  postTitle: string;
  postType?: PostType;
  excerpt: string;
  read: boolean;
  createdAt: string;
}

export interface SignupAlertSettings {
  signupEmailAlertEnabled: boolean;
  signupAlertRecipient: string;
  updatedAt: string;
}

export interface SignupAlertLogItem {
  id: number;
  newUserId: number;
  newUserEmail: string;
  newUserName: string;
  authProvider: string;
  recipientEmail: string;
  deliveryStatus: 'sent' | 'disabled' | 'not_configured' | 'failed';
  deliveryChannel: string;
  errorMessage: string;
  createdAt: string;
}

export interface AdminUserRow {
  id: number;
  username: string;
  email: string;
  displayName: string;
  photoUrl: string;
  bio: string;
  authProvider: 'email' | 'google';
  emailVerified: boolean;
  mfaEnabled: boolean;
  pushNotificationsEnabled: boolean;
  isAdmin: boolean;
  isSuspended: boolean;
  postsCount: number;
  publishedCount: number;
  totalViews: number;
  totalLikes: number;
  followersCount: number;
  followingCount: number;
  commentsCount: number;
  createdAt: string;
}

export interface AdminPostRow {
  id: number;
  slug: string;
  title: string;
  category: BlogCategory;
  status: 'draft' | 'published';
  authorId: number;
  authorName: string;
  authorEmail: string;
  viewsCount: number;
  likesCount: number;
  commentsCount: number;
  publishedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminCommentRow {
  id: number;
  postId: number;
  parentId: number | null;
  postSlug: string;
  postTitle: string;
  authorId: number;
  authorName: string;
  authorEmail: string;
  authorPhoto: string;
  body: string;
  createdAt: string;
}

export interface AdminReportRow {
  id: number;
  reporterId: number;
  reporterName: string;
  reporterEmail: string;
  targetType: 'post' | 'comment';
  postId: number | null;
  postSlug: string;
  postTitle: string;
  postStatus: 'draft' | 'published' | null;
  commentId: number | null;
  commentBody: string;
  targetAuthorName: string;
  reason: string;
  details: string;
  status: 'open' | 'resolved' | 'dismissed';
  adminNote: string;
  resolvedByName: string;
  resolvedAt: string | null;
  createdAt: string;
}

export interface AdminActivityItem {
  id: number;
  type: 'like' | 'comment' | 'follow' | 'repost';
  actorName: string;
  actorEmail: string;
  recipientName: string;
  postId: number | null;
  postSlug: string;
  postTitle: string;
  excerpt: string;
  createdAt: string;
}

export interface AdminPlatformKpis {
  totalUsers: number;
  verifiedUsers: number;
  mfaUsers: number;
  suspendedUsers: number;
  totalPosts: number;
  publishedPosts: number;
  draftPosts: number;
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  totalFollows: number;
  totalSaves: number;
  totalNotifications: number;
  openReports: number;
  totalReports: number;
  engagementRate: number;
}

export interface AdminDashboardBundle {
  kpis: AdminPlatformKpis;
  dailySeries: DailyStatPoint[];
  categoryBreakdown: CategoryBreakdown[];
  users: AdminUserRow[];
  posts: AdminPostRow[];
  comments: AdminCommentRow[];
  reports: AdminReportRow[];
  recentActivity: AdminActivityItem[];
  signupAlertSettings: SignupAlertSettings;
  signupAlertLogs: SignupAlertLogItem[];
}
