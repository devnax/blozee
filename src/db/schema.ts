import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { PostTemplateType, PostType, PostVisibility } from '@/lib/constants';
import type { PostTemplateData } from '@/lib/types';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().default(''),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  displayName: text('display_name').notNull(),
  photoUrl: text('photo_url').notNull().default(''),
  bannerUrl: text('banner_url').notNull().default(''),
  bio: text('bio').notNull().default(''),
  skills: jsonb('skills').$type<string[]>().notNull().default([]),
  websiteUrl: text('website_url').notNull().default(''),
  twitterUrl: text('twitter_url').notNull().default(''),
  githubUrl: text('github_url').notNull().default(''),
  linkedinUrl: text('linkedin_url').notNull().default(''),
  authProvider: text('auth_provider').notNull().default('email'),
  emailVerified: boolean('email_verified').notNull().default(false),
  mfaEnabled: boolean('mfa_enabled').notNull().default(false),
  totpSecret: text('totp_secret').notNull().default(''),
  pushNotificationsEnabled: boolean('push_notifications_enabled').notNull().default(true),
  isSuspended: boolean('is_suspended').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const authTokens = pgTable('auth_tokens', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  type: text('type').notNull(), // 'email_verify' | 'password_reset'
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userSkills = pgTable(
  'user_skills',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    skill: text('skill').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_skills_user_skill_idx').on(table.userId, table.skill),
    index('user_skills_skill_idx').on(table.skill),
  ]
);

export const userMetas = pgTable(
  'user_metas',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    metaKey: text('meta_key').notNull(),
    metaValue: text('meta_value').notNull().default(''),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_metas_user_key_idx').on(table.userId, table.metaKey)]
);

export const posts = pgTable('posts', {
  id: serial('id').primaryKey(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  slug: text('slug').notNull().default(''),
  content: text('content').notNull().default(''),
  status: text('status').notNull().default('published'), // 'draft' | 'published'
  visibility: text('visibility').$type<PostVisibility>().notNull().default('public'),
  scheduledAt: timestamp('scheduled_at'),
  type: text('type').$type<PostType>().notNull().default('feed'),
  templateType: text('template_type').$type<PostTemplateType>().notNull().default('text'),
  publishedAt: timestamp('published_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const postCounts = pgTable('post_counts', {
  postId: integer('post_id')
    .primaryKey()
    .references(() => posts.id, { onDelete: 'cascade' }),
  viewsCount: integer('views_count').notNull().default(0),
  likesCount: integer('likes_count').notNull().default(0),
  commentsCount: integer('comments_count').notNull().default(0),
  repostsCount: integer('reposts_count').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const postAllowedUsers = pgTable(
  'post_allowed_users',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('post_allowed_users_post_user_idx').on(table.postId, table.userId),
    index('post_allowed_users_user_idx').on(table.userId),
  ]
);

export const postLikes = pgTable(
  'post_likes',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('post_likes_post_user_idx').on(table.postId, table.userId)]
);

export const savedPosts = pgTable(
  'saved_posts',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('saved_posts_post_user_idx').on(table.postId, table.userId)]
);

export const postReposts = pgTable(
  'post_reposts',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    repostPostId: integer('repost_post_id').references(() => posts.id, {
      onDelete: 'cascade',
    }),
    comment: text('comment').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('post_reposts_post_user_idx').on(table.postId, table.userId),
    index('post_reposts_repost_post_idx').on(table.repostPostId),
  ]
);

export const courseEnrollments = pgTable(
  'course_enrollments',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('course_enrollments_post_user_idx').on(table.postId, table.userId),
  ]
);

export const postPollVotes = pgTable(
  'post_poll_votes',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    optionIndex: integer('option_index').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('post_poll_votes_post_user_idx').on(table.postId, table.userId)]
);

export const userFollows = pgTable(
  'user_follows',
  {
    id: serial('id').primaryKey(),
    followerId: integer('follower_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    followingId: integer('following_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_follows_pair_idx').on(table.followerId, table.followingId),
  ]
);

export const postComments = pgTable('post_comments', {
  id: serial('id').primaryKey(),
  postId: integer('post_id')
    .references(() => posts.id, { onDelete: 'cascade' })
    .notNull(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  parentId: integer('parent_id'),
  body: text('body').notNull().default(''),
  mediaUrl: text('media_url').notNull().default(''),
  mediaType: text('media_type').notNull().default(''), // '' | 'image' | 'gif'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const dailyPostStats = pgTable(
  'daily_post_stats',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    dateKey: text('date_key').notNull(),
    views: integer('views').notNull().default(0),
    likes: integer('likes').notNull().default(0),
    comments: integer('comments').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('daily_stats_post_date_idx').on(table.postId, table.dateKey)]
);

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  recipientId: integer('recipient_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  actorId: integer('actor_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull(), // 'like' | 'comment' | 'follow'
  postId: integer('post_id').references(() => posts.id, { onDelete: 'cascade' }),
  excerpt: text('excerpt').notNull().default(''),
  read: boolean('read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const adminSettings = pgTable('admin_settings', {
  id: integer('id').primaryKey(),
  signupEmailAlertEnabled: boolean('signup_email_alert_enabled').notNull().default(true),
  signupAlertRecipient: text('signup_alert_recipient')
    .notNull()
    .default('devnaxrul@gmail.com'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const signupAlertLogs = pgTable('signup_alert_logs', {
  id: serial('id').primaryKey(),
  newUserId: integer('new_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  newUserEmail: text('new_user_email').notNull(),
  newUserName: text('new_user_name').notNull(),
  authProvider: text('auth_provider').notNull().default('email'),
  recipientEmail: text('recipient_email').notNull(),
  deliveryStatus: text('delivery_status').notNull(), // 'sent' | 'disabled' | 'not_configured' | 'failed'
  deliveryChannel: text('delivery_channel').notNull().default('none'),
  errorMessage: text('error_message').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const contentReports = pgTable('content_reports', {
  id: serial('id').primaryKey(),
  reporterId: integer('reporter_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  targetType: text('target_type').notNull(), // 'post' | 'comment'
  postId: integer('post_id').references(() => posts.id, { onDelete: 'cascade' }),
  commentId: integer('comment_id').references(() => postComments.id, {
    onDelete: 'cascade',
  }),
  reason: text('reason').notNull(),
  details: text('details').notNull().default(''),
  status: text('status').notNull().default('open'), // 'open' | 'resolved' | 'dismissed'
  adminNote: text('admin_note').notNull().default(''),
  resolvedById: integer('resolved_by_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  resolvedAt: timestamp('resolved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userActivities = pgTable('user_activities', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull(), // 'search' | 'view_post' | 'like_post' | 'comment_post' | 'visit_profile'
  queryText: text('query_text').notNull().default(''),
  targetType: text('target_type').notNull().default(''),
  targetId: integer('target_id'),
  targetSlug: text('target_slug').notNull().default(''),
  targetTitle: text('target_title').notNull().default(''),
  targetUrl: text('target_url').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const courseLessons = pgTable('course_lessons', {
  id: serial('id').primaryKey(),
  postId: integer('post_id')
    .references(() => posts.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const courseTopics = pgTable('course_topics', {
  id: serial('id').primaryKey(),
  lessonId: integer('lesson_id')
    .references(() => courseLessons.id, { onDelete: 'cascade' })
    .notNull(),
  topicPostId: integer('topic_post_id').references(() => posts.id, {
    onDelete: 'cascade',
  }),
  title: text('title').notNull(),
  contentHtml: text('content_html').notNull().default(''),
  templateType: text('template_type').$type<PostTemplateType>().notNull().default('post'),
  templateData: jsonb('template_data').$type<PostTemplateData>().notNull().default({}),
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const postMedias = pgTable(
  'post_medias',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    mediaType: text('media_type').notNull(), // 'photo' | 'video' | 'audio' | 'document'
    url: text('url').notNull(),
    name: text('name').notNull().default(''),
    caption: text('caption').notNull().default(''),
    layout: text('layout').notNull().default('grid'),
    mimeType: text('mime_type').notNull().default(''),
    sizeBytes: integer('size_bytes'),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('post_medias_post_idx').on(table.postId)]
);

export const postTags = pgTable(
  'post_tags',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    tag: text('tag').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('post_tags_post_tag_idx').on(table.postId, table.tag),
    index('post_tags_tag_idx').on(table.tag),
  ]
);

export const postMentions = pgTable(
  'post_mentions',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    username: text('username').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('post_mentions_post_user_idx').on(table.postId, table.username),
    index('post_mentions_username_idx').on(table.username),
  ]
);

export const jobApplications = pgTable(
  'job_applications',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    applicantId: integer('applicant_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    portfolioUrl: text('portfolio_url').notNull().default(''),
    resumeUrl: text('resume_url').notNull().default(''),
    coverNote: text('cover_note').notNull().default(''),
    status: text('status').notNull().default('submitted'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('job_applications_post_email_idx').on(table.postId, table.email),
    index('job_applications_post_idx').on(table.postId, table.createdAt),
  ]
);

export const postMetas = pgTable(
  'post_metas',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    metaKey: text('meta_key').notNull(),
    metaValue: text('meta_value').notNull().default(''),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('post_metas_post_key_idx').on(table.postId, table.metaKey)]
);

export const postPolls = pgTable(
  'post_polls',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    question: text('question').notNull().default(''),
    options: jsonb('options').$type<string[]>().notNull().default([]),
    allowMultiple: boolean('allow_multiple').notNull().default(false),
    endsAt: timestamp('ends_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('post_polls_post_idx').on(table.postId)]
);

export const postCharts = pgTable(
  'post_charts',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    chartType: text('chart_type').notNull().default('bar'),
    title: text('title').notNull().default(''),
    labels: jsonb('labels').$type<string[]>().notNull().default([]),
    values: jsonb('values').$type<number[]>().notNull().default([]),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('post_charts_post_idx').on(table.postId)]
);

export const postQuizes = pgTable(
  'post_quizes',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull().default(''),
    mode: text('mode').notNull().default('single'), // 'single' | 'multiple'
    questions: jsonb('questions')
      .$type<Array<{ question: string; options: string[]; correctIndices: number[] }>>()
      .notNull()
      .default([]),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('post_quizes_post_idx').on(table.postId)]
);

export const postQas = pgTable(
  'post_qas',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    question: text('question').notNull(),
    answer: text('answer').notNull(),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('post_qas_post_idx').on(table.postId)]
);

export const postCompares = pgTable(
  'post_compares',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    label: text('label').notNull().default(''),
    imageUrl: text('image_url').notNull(),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('post_compares_post_idx').on(table.postId)]
);

export const postViews = pgTable(
  'post_views',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    viewerHash: text('viewer_hash').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('post_views_post_idx').on(table.postId)]
);

export const usersRelations = relations(users, ({ many }) => ({
  posts: many(posts),
  likes: many(postLikes),
  saved: many(savedPosts),
  reposts: many(postReposts),
  comments: many(postComments),
  notifications: many(notifications),
  activities: many(userActivities),
}));

export const postsRelations = relations(posts, ({ one, many }) => ({
  author: one(users, {
    fields: [posts.authorId],
    references: [users.id],
  }),
  counts: one(postCounts, {
    fields: [posts.id],
    references: [postCounts.postId],
  }),
  allowedUsers: many(postAllowedUsers),
  likes: many(postLikes),
  savedBy: many(savedPosts),
  repostedBy: many(postReposts),
  comments: many(postComments),
  dailyStats: many(dailyPostStats),
  courseLessons: many(courseLessons),
  courseEnrollments: many(courseEnrollments),
}));

export const courseLessonsRelations = relations(courseLessons, ({ one, many }) => ({
  post: one(posts, {
    fields: [courseLessons.postId],
    references: [posts.id],
  }),
  topics: many(courseTopics),
}));

export const courseTopicsRelations = relations(courseTopics, ({ one }) => ({
  lesson: one(courseLessons, {
    fields: [courseTopics.lessonId],
    references: [courseLessons.id],
  }),
}));

export const userActivitiesRelations = relations(userActivities, ({ one }) => ({
  user: one(users, {
    fields: [userActivities.userId],
    references: [users.id],
  }),
}));

export const postCommentsRelations = relations(postComments, ({ one }) => ({
  post: one(posts, {
    fields: [postComments.postId],
    references: [posts.id],
  }),
  author: one(users, {
    fields: [postComments.authorId],
    references: [users.id],
  }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  recipient: one(users, {
    fields: [notifications.recipientId],
    references: [users.id],
  }),
  actor: one(users, {
    fields: [notifications.actorId],
    references: [users.id],
  }),
  post: one(posts, {
    fields: [notifications.postId],
    references: [posts.id],
  }),
}));
